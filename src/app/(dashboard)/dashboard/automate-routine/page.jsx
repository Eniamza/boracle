'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { AlertTriangle, CirclePlay, Loader2, Search, Sparkles, Wand2 } from 'lucide-react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import RoutineView from '@/components/routine/RoutineView';
import SemesterSwitcher from '@/components/automate-routine/SemesterSwitcher';
import TargetCourseCard from '@/components/automate-routine/TargetCourseCard';
import { PhoneCourseList, PhoneGenerateBar, PhoneRules } from '@/components/automate-routine/PhonePickers';
import ConstraintPanel from '@/components/automate-routine/ConstraintPanel';
import RoutineResultCard from '@/components/automate-routine/RoutineResultCard';
import { PinnedBoard, PinnedSidebar, useCollapseLeftSidebar } from '@/components/automate-routine/PinnedRoutines';
import SignInPrompt from '@/components/shared/SignInPrompt';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useLocalStorage } from '@/hooks/use-local-storage';
import { useIsMobile } from '@/hooks/use-mobile';
import { useTutorial } from '@/hooks/use-tutorial';
import { TUTORIALS } from '@/constants/tutorials';
import { useLiveSeats } from '@/hooks/use-live-seats';
import { fetchBackupIndex, fetchCourses, normalizeSemester } from '@/lib/api/courseFetcher';
import { generateRoutines } from '@/lib/automate-routine/generate';
import { compareSections, creditsOf, describeRoutine, facultyCodes, seatInfo } from '@/lib/automate-routine/model';
import { getRoutineTimings } from '@/constants/routineTimings';
import globalInfo from '@/constants/globalInfo';
import { MAX_CREDITS } from '@/constants/routineLimits';
import { useFaculty } from '@/app/contexts/FacultyContext';

// Loaded on demand: most visits never show it.
const AutomateRoutineTutorial = dynamic(() => import('@/components/tutorials/AutomateRoutineTutorial'), { ssr: false });

const MAX_TARGETS = 6;
const RESULT_PAGE = 40;
const RESULT_LIMIT = 200;
const DEFAULT_CONSTRAINTS = {
  avoidDays: [],
  avoidSlots: [],
  avoidFaculty: [],
  minDays: 2,
  maxDays: 5,
  // Seat-based filtering only runs on live (current-semester) seats; see activeConstraints.
  hideFullSections: true,
};
const DEFAULT_INPUTS = { items: [], constraints: DEFAULT_CONSTRAINTS };

const EXHAUSTED_TEXT = {
  avoidDay: (constraint) => `every section meets a day you chose to avoid${constraint ? ` (${constraint})` : ''}`,
  avoidSlot: (constraint) => `every section falls in a slot you chose to avoid${constraint ? ` (${constraint})` : ''}`,
  avoidFaculty: (constraint) => `every section is taught by a faculty you avoid${constraint ? ` (${constraint})` : ''}`,
  full: () => 'every remaining section is already full',
  noSections: () => 'this course has no sections in the catalog',
};

const sortAccessors = {
  days: (r) => [r.days, r.spanMinutes, r.contactMinutes],
  span: (r) => [r.spanMinutes, r.days, r.contactMinutes],
  contact: (r) => [r.contactMinutes, r.spanMinutes, r.days],
  seats: (r) => [-(r.seatsLeft ?? -1), r.days, r.spanMinutes],
};

const SORT_LABELS = [
  { key: 'days', label: 'Fewest days' },
  { key: 'span', label: 'Shortest day' },
  { key: 'contact', label: 'Least class time' },
  { key: 'seats', label: 'Most seats left' },
];

/**
 * Applies a course's section and faculty picks to its catalog rows. Picks that the
 * catalog no longer has (another semester's section ids, a section that was dropped,
 * a faculty who no longer teaches it) are ignored, the same way the dropdowns hide
 * them, so they can't silently empty the course.
 */
const narrowItem = (item, base) => {
  const knownIds = new Set(base.map((row) => row.sectionId));
  const sectionPins = (item.sections || []).filter((id) => knownIds.has(id));
  const pinned = sectionPins.length ? base.filter((row) => sectionPins.includes(row.sectionId)) : base;

  const knownFaculty = new Set(base.flatMap(facultyCodes));
  const facultyPins = (item.faculties || []).filter((f) => knownFaculty.has(f));
  const byFaculty = facultyPins.length
    ? pinned.filter((row) => facultyCodes(row).some((f) => facultyPins.includes(f)))
    : pinned;

  return { pinned, facultyPins, byFaculty };
};

// Past-semester backups carry their final seat counts. Those say nothing about
// registering now, so seat features use live current-semester seats only.
const stripSeats = (rows) => rows.map(({ capacity, consumedSeat, ...row }) => row);

/** Total credits of some courses. Every section of a course carries the same credits. */
const creditsFor = (codes, rowsByCode) =>
  codes.reduce((sum, code) => sum + creditsOf(rowsByCode.get(code)?.[0] ?? {}), 0);

/** Identifies a routine by its sections, whatever order its courses were added in. */
const pinIdOf = (routine) => routine.sections.map((row) => String(row.sectionId)).sort().join('|');

const AutomateRoutinePage = () => {
  const { data: session } = useSession();
  const { getFacultyDetails } = useFaculty();
  const isMobile = useIsMobile();

  // Opens by itself on the first visit only; "How it works" replays it.
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const { isNew: isFirstVisit, log: logTutorial } = useTutorial(TUTORIALS.automateRoutine);
  useEffect(() => {
    if (!isFirstVisit) return;
    setTutorialOpen(true);
    logTutorial();
  }, [isFirstVisit, logTutorial]);

  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedSemester, setSelectedSemester] = useState('current');
  const [pastSemesters, setPastSemesters] = useState([]);
  const [inputs, setInputs] = useLocalStorage('boracle_automate_routine_inputs', DEFAULT_INPUTS);
  const [selectedCourses, setSelectedCourses] = useLocalStorage('boracle_selected_courses', []);
  const [results, setResults] = useState(null);
  const [hasRun, setHasRun] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [displayCount, setDisplayCount] = useState(RESULT_PAGE);
  const [sortBy, setSortBy] = useState('days');
  const [searchTerm, setSearchTerm] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [preview, setPreview] = useState(null);
  const [savingKey, setSavingKey] = useState(null);
  const [signInOpen, setSignInOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  // [{ id, semester, sections }], sections without seats: those are always read live.
  const [storedPins, setStoredPins] = useLocalStorage('boracle_pinned_routines', []);
  const [sidebarOpen, setSidebarOpen] = useLocalStorage('boracle_pinned_sidebar_open', true);
  const [boardOpen, setBoardOpen] = useState(false);

  const searchRef = useRef(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [pendingRegen, setPendingRegen] = useState(false);

  // Stable identities: these derive from a stored object, and re-spreading them each
  // render would invalidate every memo/callback that depends on them.
  const items = useMemo(() => inputs?.items ?? [], [inputs]);
  const constraints = useMemo(
    () => ({ ...DEFAULT_CONSTRAINTS, ...(inputs?.constraints ?? {}) }),
    [inputs]
  );

  useEffect(() => {
    requestAnimationFrame(() => setMounted(true));
  }, []);

  // ---------------------------------------------------------------- catalog

  const sortRows = (rows) => (Array.isArray(rows) ? rows.slice().sort(compareSections) : []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const apply = (rows) => {
      if (!cancelled) setCourses(sortRows(selectedSemester === 'current' ? rows : stripSeats(rows || [])));
    };

    fetchCourses(selectedSemester === 'current' ? undefined : selectedSemester, {
      onRevalidated: (fresh) => {
        if (cancelled) return;
        apply(fresh);
        toast.info('Catalog refreshed — searching again with the new sections');
        // Regenerate only once the refreshed rows have landed, otherwise the next
        // search would still read the pools built from the stale catalog.
        setPendingRegen(true);
      },
    })
      .then(apply)
      .catch((error) => {
        console.error('Automate Routine catalog error:', error);
        if (!cancelled) toast.error('Could not load the course catalog');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSemester]);

  useEffect(() => {
    let cancelled = false;
    const apply = (backups) => {
      if (!cancelled) setPastSemesters((backups || []).filter((b) => !b.isCurrent));
    };
    fetchBackupIndex({ onRevalidated: apply })
      .then(apply)
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // ---------------------------------------------------------------- derived

  // ---------------------------------------------------------------- catalog cache & derived

  const liveSeats = useLiveSeats(selectedSemester === 'current');

  // Overlays the latest seat count on a row; rows held by old results and the
  // preview pass through here too, so every seat on screen is live.
  const withLiveSeats = useCallback(
    (row) => {
      const live = liveSeats?.[String(row.sectionId)];
      return live ? { ...row, capacity: live.capacity, consumedSeat: live.consumedSeat } : row;
    },
    [liveSeats]
  );

  const seatedCourses = useMemo(
    () => (liveSeats ? courses.map(withLiveSeats) : courses),
    [courses, liveSeats, withLiveSeats]
  );

  const { rowsByCode, titleByCode, courseList } = useMemo(() => {
    const rowsMap = new Map();
    const titleMap = new Map();
    const list = [];
    seatedCourses.forEach((row) => {
      const code = row.courseCode;
      if (!code) return;
      if (!rowsMap.has(code)) {
        rowsMap.set(code, []);
        const title = row.courseName || '';
        titleMap.set(code, title);
        list.push({ code, title, count: 0 });
      }
      rowsMap.get(code).push(row);
    });
    list.forEach((entry) => {
      entry.count = rowsMap.get(entry.code)?.length || 0;
    });
    return { rowsByCode: rowsMap, titleByCode: titleMap, courseList: list };
  }, [seatedCourses]);

  const hasSeatData = useMemo(() => seatedCourses.some((row) => row.capacity != null), [seatedCourses]);
  const hideFull = hasSeatData && constraints.hideFullSections !== false;

  const pools = useMemo(
    () =>
      items.map((item) => {
        const { byFaculty } = narrowItem(item, rowsByCode.get(item.courseCode) || []);
        return { courseCode: item.courseCode, sections: byFaculty };
      }),
    [items, rowsByCode]
  );

  const facultyOptions = useMemo(() => {
    const set = new Set();
    items.forEach((item) => {
      const base = rowsByCode.get(item.courseCode) || [];
      base.forEach((row) => facultyCodes(row).forEach((f) => set.add(f)));
    });
    return [...set].sort();
  }, [items, rowsByCode]);

  const preferredFacultyMap = useMemo(() => {
    const map = {};
    items.forEach((item) => {
      (item.faculties || []).forEach((f) => {
        map[f] = item.courseCode;
      });
    });
    return map;
  }, [items]);

  const preferredFacultySet = useMemo(() => {
    const set = new Set();
    items.forEach((item) => (item.faculties || []).forEach((f) => set.add(f)));
    return set;
  }, [items]);

  const slotLabels = useMemo(() => getRoutineTimings(), []);

  // Slot strings from a previous registration period (Ramadan swaps them) would be
  // invisible here and silently inert — keep only the ones the current grid offers.
  // Also ensure faculties chosen as preferred in any course are never in avoidFaculty.
  const activeConstraints = useMemo(
    () => ({
      ...constraints,
      avoidSlots: (constraints.avoidSlots || []).filter((s) => slotLabels.includes(s)),
      avoidFaculty: (constraints.avoidFaculty || []).filter((f) => !preferredFacultySet.has(f)),
      excludeKnownFull: hideFull,
    }),
    [constraints, slotLabels, preferredFacultySet, hideFull]
  );

  // Seats move after a search, so fullness and seats-left are read live here rather
  // than from the numbers the search saw. Ranks count only the routines still shown.
  const { sortedResults, hiddenFullCount } = useMemo(() => {
    if (!results?.routines?.length) return { sortedResults: [], hiddenFullCount: 0 };
    const accessor = sortAccessors[sortBy] || sortAccessors.days;
    const live = results.routines.map((routine) => {
      const seats = routine.sections.map((row) => seatInfo(withLiveSeats(row)));
      return {
        routine,
        full: seats.some((seat) => seat.knownFull),
        keyed: {
          ...routine,
          seatsLeft: seats.some((seat) => seat.seatsLeft === null)
            ? null
            : seats.reduce((sum, seat) => sum + seat.seatsLeft, 0),
        },
      };
    });
    const shown = hideFull ? live.filter((entry) => !entry.full) : live;
    return {
      hiddenFullCount: live.length - shown.length,
      sortedResults: shown
        .map((entry, index) => ({ ...entry, index }))
        .sort((a, b) => {
          const ka = accessor(a.keyed);
          const kb = accessor(b.keyed);
          for (let i = 0; i < ka.length; i += 1) {
            if (ka[i] !== kb[i]) return ka[i] - kb[i];
          }
          return a.index - b.index;
        })
        .map(({ routine, index }) => ({ routine, rank: index + 1 })),
    };
  }, [results, sortBy, hideFull, withLiveSeats]);

  // ---------------------------------------------------------------- actions

  const patchInputs = useCallback(
    (patch) => {
      setInputs((prev) => {
        const safe = { ...DEFAULT_INPUTS, ...(prev || {}) };
        return { ...safe, ...patch };
      });
      setDirty(true);
    },
    [setInputs]
  );

  const patchConstraints = useCallback(
    (patch) => {
      let nextItems = items;
      if (patch.avoidFaculty !== undefined) {
        // Mutual exclusivity: if a faculty is avoided, remove it from any course's preferred faculty
        const avoidSet = new Set(patch.avoidFaculty);
        const hasConflict = items.some((item) => (item.faculties || []).some((f) => avoidSet.has(f)));
        if (hasConflict) {
          nextItems = items.map((item) => ({
            ...item,
            faculties: (item.faculties || []).filter((f) => !avoidSet.has(f)),
          }));
        }
      }
      patchInputs({
        items: nextItems,
        constraints: { ...constraints, ...patch },
      });
    },
    [constraints, items, patchInputs]
  );

  const patchItem = useCallback(
    (courseCode, patch) => {
      let nextAvoidFaculty = constraints.avoidFaculty || [];
      if (patch.faculties?.length) {
        // Mutual exclusivity: if a faculty is preferred in a course, remove it from avoidFaculty
        const preferredSet = new Set(patch.faculties);
        const hadAvoided = nextAvoidFaculty.some((f) => preferredSet.has(f));
        if (hadAvoided) {
          nextAvoidFaculty = nextAvoidFaculty.filter((f) => !preferredSet.has(f));
        }
      }
      patchInputs({
        items: items.map((item) => (item.courseCode === courseCode ? { ...item, ...patch } : item)),
        constraints: { ...constraints, avoidFaculty: nextAvoidFaculty },
      });
    },
    [constraints, items, patchInputs]
  );

  const addCourse = useCallback(
    (code) => {
      const courseCode = String(code).toUpperCase().trim();
      if (!courseCode) return;
      if (items.some((item) => item.courseCode === courseCode)) {
        toast.info(`${courseCode} is already in the list`);
        return;
      }
      if (items.length >= MAX_TARGETS) {
        toast.error(`Up to ${MAX_TARGETS} courses at a time — remove one first`);
        return;
      }
      if (!rowsByCode.has(courseCode)) {
        toast.error(`${courseCode} isn't in this semester's catalog`);
        return;
      }
      const credits = creditsFor([...items.map((item) => item.courseCode), courseCode], rowsByCode);
      if (credits > MAX_CREDITS) {
        toast.error(`Can't add ${courseCode}: that makes ${credits} credits, and the limit is ${MAX_CREDITS}`);
        return;
      }
      patchInputs({ items: [...items, { courseCode, sections: [], faculties: [] }] });
      setSearchTerm('');
      setSearchOpen(false);
    },
    [items, rowsByCode, patchInputs]
  );

  const removeCourse = useCallback(
    (courseCode) => patchInputs({ items: items.filter((item) => item.courseCode !== courseCode) }),
    [items, patchInputs]
  );

  const seedFromPreprereg = useCallback(() => {
    // PrePreReg may hold another semester's picks: keep only courses and sections this
    // catalog has, so a stale pin can't leave a course with nothing to schedule.
    const grouped = new Map();
    const skipped = new Set();
    selectedCourses.forEach((row) => {
      const base = rowsByCode.get(row.courseCode);
      if (!base) {
        skipped.add(row.courseCode);
        return;
      }
      if (!grouped.has(row.courseCode)) grouped.set(row.courseCode, []);
      if (base.some((r) => r.sectionId === row.sectionId)) grouped.get(row.courseCode).push(row.sectionId);
    });
    const loaded = [];
    const leftOut = [];
    grouped.forEach((sections, courseCode) => {
      const credits = creditsFor([...loaded.map(([code]) => code), courseCode], rowsByCode);
      if (loaded.length < MAX_TARGETS && credits <= MAX_CREDITS) loaded.push([courseCode, sections]);
      else leftOut.push(courseCode);
    });
    patchInputs({
      items: loaded.map(([courseCode, sections]) => ({ courseCode, sections, faculties: [] })),
    });
    toast.success(`Loaded ${loaded.length} course${loaded.length === 1 ? '' : 's'} from PrePreReg`);
    if (leftOut.length) {
      toast.info(`Left out ${leftOut.join(', ')}: the limit is ${MAX_TARGETS} courses and ${MAX_CREDITS} credits`);
    }
    if (skipped.size) toast.info(`Not in this semester's catalog: ${[...skipped].join(', ')}`);
  }, [selectedCourses, rowsByCode, patchInputs]);

  const runGenerate = useCallback(() => {
    if (!pools.length) {
      toast.error('Add at least one course first');
      return;
    }
    setGenerating(true);
    // Let the spinner paint before the search blocks the thread (it is sub-100ms).
    setTimeout(() => {
      try {
        const out = generateRoutines(pools, activeConstraints, { limit: RESULT_LIMIT });
        setResults(out);
        setHasRun(true);
        setDisplayCount(RESULT_PAGE);
        setDirty(false);
        if (!out.routines.length && !out.exhausted.length) {
          toast.info('No combination fits those constraints');
        }
      } catch (error) {
        console.error('Routine generation failed:', error);
        toast.error('Generation failed — try pinning sections on the busy courses');
      } finally {
        setGenerating(false);
      }
    }, 0);
  }, [pools, activeConstraints]);

  // Reruns a search once state changes have rendered. Callers that patch constraints
  // set this instead of calling runGenerate, which would still hold the old ones.
  useEffect(() => {
    if (!pendingRegen || loading) return;
    setPendingRegen(false);
    if (hasRun && pools.length) runGenerate();
  }, [pendingRegen, loading, hasRun, pools, runGenerate]);

  // On phones the results land below the fold, so a tapped Generate brings them into view.
  const resultsRef = useRef(null);
  const scrollToResults = useRef(false);
  useEffect(() => {
    if (!scrollToResults.current) return;
    scrollToResults.current = false;
    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [results]);

  const enrich = useCallback(
    (rows) =>
      rows.map((row) => {
        const { facultyName, facultyEmail, imgUrl } = getFacultyDetails(row.faculties);
        return { ...withLiveSeats(row), employeeName: facultyName, employeeEmail: facultyEmail, imgUrl };
      }),
    [getFacultyDetails, withLiveSeats]
  );

  const adopt = useCallback(
    (routine) => {
      setSelectedCourses(routine.sections);
      toast.success('Loaded into PrePreReg');
    },
    [setSelectedCourses]
  );


  const semesterForSave = useMemo(
    () => (selectedSemester === 'current' ? globalInfo.semester : normalizeSemester(selectedSemester)),
    [selectedSemester]
  );

  const saveRoutine = useCallback(
    async (routine, key) => {
      if (!session?.user?.email) {
        setSignInOpen(true);
        return;
      }
      setSavingKey(key);
      try {
        const sectionIds = routine.sections.map((course) => course.sectionId).sort();
        const routineStr = btoa(JSON.stringify(sectionIds));

        const checkResponse = await fetch('/api/routine', {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        });
        if (checkResponse.ok) {
          const existing = (await checkResponse.json())?.routines || [];
          if (existing.some((r) => r.routineStr === routineStr)) {
            toast.error('This exact routine is already saved!');
            return;
          }
        }

        const response = await fetch('/api/routine', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ routineStr, email: session.user.email, semester: semesterForSave }),
        });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          toast.error(data.error || 'Failed to save routine');
          return;
        }
        toast.success('Routine saved');
      } catch (error) {
        console.error('Save routine error:', error);
        toast.error('Failed to save routine');
      } finally {
        setSavingKey(null);
      }
    },
    [session, semesterForSave]
  );

  // ---------------------------------------------------------------- pinned routines

  // Desktop only: on phones nothing counts as pinned, so none of the pin UI shows.
  const canPin = mounted && isMobile === false;
  const semesterPins = useMemo(
    () => (canPin ? (storedPins || []).filter((pin) => pin.semester === semesterForSave) : []),
    [canPin, storedPins, semesterForSave]
  );
  const pinnedIds = useMemo(() => new Set(semesterPins.map((pin) => pin.id)), [semesterPins]);
  const rowById = useMemo(() => new Map(courses.map((row) => [String(row.sectionId), row])), [courses]);

  // Rows come from the loaded catalog where it has them, so a pinned routine follows
  // faculty, room and time changes made after it was pinned.
  const pins = useMemo(
    () =>
      semesterPins.map((pin) => {
        const sections = pin.sections.map((row) => rowById.get(String(row.sectionId)) || row);
        return { routine: { ...describeRoutine(sections), signature: pin.id }, courses: enrich(sections) };
      }),
    [semesterPins, rowById, enrich]
  );

  const togglePin = useCallback(
    (routine) => {
      const id = pinIdOf(routine);
      const isThisPin = (pin) => pin.id === id && pin.semester === semesterForSave;
      // The first pin reveals the sidebar; after that it stays however the user left it.
      if (!pinnedIds.size) setSidebarOpen(true);
      setStoredPins((prev) =>
        (prev || []).some(isThisPin)
          ? prev.filter((pin) => !isThisPin(pin))
          : [...(prev || []), { id, semester: semesterForSave, sections: stripSeats(routine.sections) }]
      );
    },
    [pinnedIds, semesterForSave, setSidebarOpen, setStoredPins]
  );

  // Unpinning the last one closes the board, so the next pin doesn't reopen it.
  useEffect(() => {
    if (!pins.length) setBoardOpen(false);
  }, [pins.length]);

  // Stable card callbacks: the cards are memoised and each one holds a live grid, so
  // inline arrows here would re-render every visible routine on any keystroke.
  const handlePreview = useCallback(
    (routine, rank) => {
      setPreview({ routine, title: rank ? `Routine #${rank}` : 'Routine' });
      setPreviewOpen(true);
    },
    []
  );
  const handleSave = useCallback((routine) => saveRoutine(routine, routine.signature), [saveRoutine]);

  const visibleCount = Math.min(displayCount, sortedResults.length);
  const previewCourses = useMemo(() => (preview ? enrich(preview.routine.sections) : []), [preview, enrich]);

  // Rows for the embedded grids, enriched once per visible window rather than per render.
  const visibleRows = useMemo(() => {
    const map = new Map();
    sortedResults.slice(0, visibleCount).forEach(({ routine }) => {
      map.set(routine.signature, enrich(routine.sections));
    });
    return map;
  }, [sortedResults, visibleCount, enrich]);

  const sentinelRef = useRef(null);
  const hasMore = displayCount < sortedResults.length;

  useEffect(() => {
    if (!hasMore) return undefined;
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setDisplayCount((count) => count + RESULT_PAGE);
        }
      },
      { rootMargin: '600px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore]);

  // ---------------------------------------------------------------- search box

  useEffect(() => {
    if (!searchOpen) return undefined;
    const onDocClick = (event) => {
      if (searchRef.current && !searchRef.current.contains(event.target)) setSearchOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') setSearchOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [searchOpen]);

  // Search runs against cached unique course code/title list
  const matches = useMemo(() => {
    const term = searchTerm.trim().toUpperCase();
    if (!term) return [];
    const prefix = [];
    const partial = [];
    const byTitle = [];
    courseList.forEach((entry) => {
      const code = entry.code;
      const title = entry.title.toUpperCase();
      if (code.startsWith(term)) prefix.push(entry);
      else if (code.includes(term)) partial.push(entry);
      else if (title.includes(term)) byTitle.push(entry);
    });
    const sortCode = (a, b) => (a.code < b.code ? -1 : 1);
    return [...prefix.sort(sortCode), ...partial.sort(sortCode), ...byTitle.sort(sortCode)].slice(0, 12);
  }, [searchTerm, courseList]);

  // Shown on a course card when its own section/faculty picks leave it empty. Avoid
  // days/slots/faculty and full sections are reported by the results panel instead,
  // since only the search knows which of them emptied a course.
  const getCourseConflictMessage = useCallback(
    (item) => {
      const base = rowsByCode.get(item.courseCode) || [];
      if (!base.length) return 'This course has no sections in this semester\'s catalog — remove it.';

      const { facultyPins, byFaculty } = narrowItem(item, base);
      if (!byFaculty.length && facultyPins.length) {
        return `None of the picked sections are taught by ${facultyPins.join(', ')} — pick one of their sections or clear the faculty choice.`;
      }
      return null;
    },
    [rowsByCode]
  );

  const specificFixes = useMemo(() => {
    if (!results?.exhausted?.length) return [];
    const fixes = [];
    const seen = new Set();

    results.exhausted.forEach((entry) => {
      if (entry.reason === 'avoidDay' && entry.constraint) {
        const key = `day:${entry.constraint}`;
        if (!seen.has(key)) {
          seen.add(key);
          const dayName = entry.constraint.charAt(0) + entry.constraint.slice(1).toLowerCase();
          fixes.push({
            key,
            label: `Allow ${dayName}`,
            action: () => {
              patchConstraints({
                avoidDays: (constraints.avoidDays || []).filter(
                  (d) => d.toUpperCase() !== entry.constraint.toUpperCase()
                ),
              });
              setPendingRegen(true);
            },
          });
        }
      } else if (entry.reason === 'avoidFaculty' && entry.constraint) {
        const key = `faculty:${entry.constraint}`;
        if (!seen.has(key)) {
          seen.add(key);
          fixes.push({
            key,
            label: `Allow faculty ${entry.constraint}`,
            action: () => {
              patchConstraints({
                avoidFaculty: (constraints.avoidFaculty || []).filter(
                  (f) => f.toUpperCase() !== entry.constraint.toUpperCase()
                ),
              });
              setPendingRegen(true);
            },
          });
        }
      } else if (entry.reason === 'avoidSlot' && entry.constraint) {
        const key = `slot:${entry.constraint}`;
        if (!seen.has(key)) {
          seen.add(key);
          fixes.push({
            key,
            label: `Allow slot ${entry.constraint}`,
            action: () => {
              patchConstraints({
                avoidSlots: (constraints.avoidSlots || []).filter((s) => s !== entry.constraint),
              });
              setPendingRegen(true);
            },
          });
        }
      } else if (entry.reason === 'full') {
        const key = 'full';
        if (!seen.has(key)) {
          seen.add(key);
          fixes.push({
            key,
            label: 'Allow full sections',
            action: () => {
              patchConstraints({ hideFullSections: false });
              setPendingRegen(true);
            },
          });
        }
      }
    });

    return fixes;
  }, [results?.exhausted, constraints, patchConstraints]);

  // ---------------------------------------------------------------- render

  const disabledReason = !pools.length
    ? 'Add at least one course to generate routines.'
    : pools.some((pool) => !pool.sections.length)
      ? 'One of your courses has no sections left — change its section or faculty picks.'
      : null;

  const sidebarDocked = sidebarOpen && pins.length > 0;
  useCollapseLeftSidebar(sidebarDocked);
  // With the sidebar docked, two columns only fit on wider screens.
  const twoColumns = sidebarDocked ? '2xl:grid-cols-2' : 'lg:grid-cols-2';
  const pinCardProps = { showSeats: hasSeatData, onTogglePin: togglePin, onPreview: handlePreview, onAdopt: adopt, onSave: handleSave };

  // Fresh results need no Generate button, so the bar steps aside until an input changes.
  const showGenerateBar = isMobile && items.length > 0 && (!hasRun || dirty || generating);

  return (
    <div className={`transition-[padding] duration-200 ease-linear motion-reduce:transition-none ${sidebarDocked ? 'lg:pr-[496px]' : ''}`}>
    <div className={`container mx-auto px-3 sm:px-6 pt-6 space-y-5 ${showGenerateBar ? 'pb-28' : 'pb-6'}`}>
      <div>
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Wand2 className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            Automate Routine
          </h1>
          <button
            type="button"
            onClick={() => setTutorialOpen(true)}
            aria-label="How it works"
            className="-mr-2 h-9 shrink-0 px-2 rounded-lg inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
          >
            <CirclePlay className="w-5 h-5 sm:w-4 sm:h-4" />
            <span className="hidden sm:inline">How it works</span>
          </button>
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Pick your courses, set the rules, and get conflict-free routines ranked by days on campus.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <SemesterSwitcher
          selectedSemester={selectedSemester}
          pastSemesters={pastSemesters}
          onChange={setSelectedSemester}
        />

        <div className="flex-1 relative" ref={searchRef}>
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-400 w-5 h-5 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setSearchOpen(true);
            }}
            onFocus={() => setSearchOpen(true)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              if (matches[0]) {
                addCourse(matches[0].code);
              } else if (searchTerm.trim()) {
                toast.error(`No course matches "${searchTerm.trim()}" in this semester`);
              }
            }}
            placeholder={isMobile ? 'Add a course, e.g. CSE101' : 'Add a course by code or title… e.g. CSE101 or Calculus'}
            aria-label="Search courses to add"
            className="w-full h-[50px] pl-11 pr-4 bg-white dark:bg-gray-900 border-2 border-gray-400 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 placeholder-gray-500 font-medium focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 shadow-sm transition-colors"
          />
          {searchOpen && matches.length > 0 && (
            <div className="absolute left-0 right-0 mt-1 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl z-50 overflow-hidden">
              {matches.map((match) => (
                <button
                  key={match.code}
                  type="button"
                  onClick={() => addCourse(match.code)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 md:py-2.5 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                >
                  <span className="font-medium text-gray-900 dark:text-white">{match.code}</span>
                  <span className="text-gray-500 dark:text-gray-400 truncate">{match.title}</span>
                  <span className="shrink-0 text-xs text-gray-400 dark:text-gray-500">
                    {match.count} {match.count === 1 ? 'section' : 'sections'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {mounted && selectedCourses.length > 0 && (
          <button
            type="button"
            onClick={seedFromPreprereg}
            className="h-[50px] px-4 rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-sm font-medium flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            From PrePreReg ({selectedCourses.length})
          </button>
        )}
      </div>

      {/* Left: selected courses. Right: constraints + generate (stacked below lg, single column until a course is added). */}
      <div className={`grid gap-5 items-start ${items.length > 0 ? twoColumns : ''}`}>
      <div className="space-y-3 min-w-0">
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-lg" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 border-2 border-dashed border-gray-200 dark:border-gray-800 rounded-xl p-8 text-center flex flex-col items-center justify-center">
          <div className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-2.5">
            <Search className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
            Add your courses to get started
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 max-w-sm">
            Search courses above by code or title to generate conflict-free routines.
          </p>
        </div>
      ) : isMobile ? (
        <PhoneCourseList
          items={items}
          rowsByCode={rowsByCode}
          titleByCode={titleByCode}
          pools={pools}
          getConflictMessage={getCourseConflictMessage}
          onPatchItem={patchItem}
          onRemove={removeCourse}
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const pool = pools.find((p) => p.courseCode === item.courseCode);
            return (
              <TargetCourseCard
                key={item.courseCode}
                courseCode={item.courseCode}
                courseName={titleByCode.get(item.courseCode) || ''}
                rows={rowsByCode.get(item.courseCode) || []}
                selectedIds={item.sections || []}
                facultyPrefs={item.faculties || []}
                candidateCount={pool?.sections?.length ?? 0}
                conflictMessage={getCourseConflictMessage(item)}
                onSectionsChange={(sections) => patchItem(item.courseCode, { sections })}
                onFacultiesChange={(faculties) => patchItem(item.courseCode, { faculties })}
                onRemove={() => removeCourse(item.courseCode)}
              />
            );
          })}
        </div>
      )}

      </div>

      <div className="space-y-4 min-w-0">
      {items.length > 0 && isMobile && (
        <PhoneRules
          constraints={activeConstraints}
          onChange={patchConstraints}
          slotLabels={slotLabels}
          facultyOptions={facultyOptions}
          preferredFacultyMap={preferredFacultyMap}
        />
      )}

      {items.length > 0 && !isMobile && (
        <ConstraintPanel
          constraints={activeConstraints}
          onChange={patchConstraints}
          slotLabels={slotLabels}
          facultyOptions={facultyOptions}
          preferredFacultyMap={preferredFacultyMap}
        />
      )}

      {items.length > 0 && !isMobile && (
        <div>
          <button
            type="button"
            onClick={runGenerate}
            disabled={!!disabledReason || generating}
            className="w-full sm:w-auto px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg flex items-center justify-center gap-2 font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            {generating ? <Loader2 className="w-5 h-5 animate-spin" /> : <Wand2 className="w-5 h-5" />}
            {generating ? 'Checking combinations…' : hasRun && dirty ? 'Regenerate routines' : 'Generate routines'}
          </button>
          {disabledReason && <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{disabledReason}</p>}
          {hasRun && dirty && !disabledReason && (
            <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
              You changed the inputs — these results are from the previous search.
            </p>
          )}
        </div>
      )}
      </div>
      </div>

      {/* Results */}
      {results && (
        <div ref={resultsRef} className="space-y-3 scroll-mt-20">
          {results.exhausted.length > 0 && (
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-200">
                    Nothing can be scheduled yet
                  </h3>
                </div>
                <ul className="space-y-1 text-sm text-amber-800 dark:text-amber-200 pl-6">
                  {results.exhausted.map((entry) => (
                    <li key={entry.courseCode} className="leading-snug">
                      <span className="font-semibold">{entry.courseCode}</span>
                      {` — ${EXHAUSTED_TEXT[entry.reason]?.(entry.constraint) || 'no sections left after your choices'}`}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 md:justify-end">
                {specificFixes.map((fix) => (
                  <button
                    key={fix.key}
                    type="button"
                    onClick={fix.action}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-600 hover:bg-amber-700 text-white transition-colors shadow-sm"
                  >
                    {fix.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    patchConstraints({ avoidDays: [], avoidSlots: [], avoidFaculty: [], hideFullSections: false });
                    setPendingRegen(true);
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors"
                >
                  Clear all constraints
                </button>
              </div>
            </div>
          )}

          {!results.routines.length && !results.exhausted.length && (
            <div className="bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                No conflict-free combination fits {constraints.minDays}&ndash;{constraints.maxDays} days
              </h3>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                Every possible pairing either overlaps in time or lands outside the day range.
              </p>
              <button
                type="button"
                onClick={() => {
                  patchConstraints({ maxDays: 6, minDays: 1 });
                  setPendingRegen(true);
                }}
                className="mt-3 px-3 py-1.5 rounded-lg text-xs font-medium bg-gray-200 hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-800 dark:text-gray-100 transition-colors"
              >
                Try days 1&ndash;6
              </button>
            </div>
          )}

          {!!results.routines.length && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-gray-700 dark:text-gray-300">
                  <span className="font-semibold text-gray-900 dark:text-white">
                    {results.totalFound} routine{results.totalFound === 1 ? '' : 's'}
                  </span>{' '}
                  &middot; showing {visibleCount}
                  {hiddenFullCount > 0 && (
                    <span className="text-gray-500 dark:text-gray-400"> &middot; {hiddenFullCount} hidden as full</span>
                  )}
                  {results.capped && results.cappedReason === 'budget' && (
                    <span className="text-gray-500 dark:text-gray-400">
                      {' '}
                      &middot; search stopped at {results.combosTried.toLocaleString()} combinations — pin sections
                      on busy courses to go deeper
                    </span>
                  )}
                  {results.capped && results.cappedReason === 'leaves' && (
                    <span className="text-gray-500 dark:text-gray-400"> · far more matches than we can show</span>
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400 mr-0.5">Sort by:</span>
                  {SORT_LABELS.map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      aria-pressed={sortBy === option.key}
                      onClick={() => setSortBy(option.key)}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                        sortBy === option.key
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                  {hasSeatData && (
                    <label className="ml-1.5 pl-3 border-l border-gray-300 dark:border-gray-700 flex items-center gap-2 cursor-pointer text-xs font-medium text-gray-700 dark:text-gray-300">
                      <Switch
                        checked={hideFull}
                        onCheckedChange={(hideFullSections) => {
                          patchConstraints({ hideFullSections });
                          // Also reruns the search, so full sections stop crowding out open ones.
                          setPendingRegen(true);
                        }}
                        aria-label="Hide routines with full sections"
                      />
                      Hide full sections
                    </label>
                  )}
                </div>
              </div>

              {!sortedResults.length && (
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  Every routine here has a full section — turn off &ldquo;Hide full sections&rdquo; to see them.
                </p>
              )}

              <div className={`grid gap-5 items-start ${twoColumns}`}>
                {sortedResults.slice(0, displayCount).map(({ routine, rank }) => (
                  <RoutineResultCard
                    key={routine.signature}
                    routine={routine}
                    courses={visibleRows.get(routine.signature) || routine.sections}
                    rank={sortBy === 'days' ? rank : null}
                    showSeats={hasSeatData}
                    saving={savingKey === routine.signature}
                    pinned={pinnedIds.has(pinIdOf(routine))}
                    onTogglePin={togglePin}
                    onPreview={handlePreview}
                    onAdopt={adopt}
                    onSave={handleSave}
                  />
                ))}
              </div>

              {hasMore && (
                <div ref={sentinelRef} className="py-6 flex items-center justify-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  More routines
                </div>
              )}
            </>
          )}
        </div>
      )}

      {canPin && (
        <PinnedSidebar
          pins={pins}
          open={sidebarDocked}
          onOpenChange={setSidebarOpen}
          onExpand={() => setBoardOpen(true)}
          cardProps={pinCardProps}
        />
      )}
      <PinnedBoard
        pins={pins}
        open={boardOpen && pins.length > 0}
        onOpenChange={setBoardOpen}
        onEscape={() => {
          if (previewOpen) setPreviewOpen(false);
          return previewOpen;
        }}
        savingKey={savingKey}
        cardProps={pinCardProps}
      />

      {preview && (
        <RoutineView
          title={preview.title}
          courses={previewCourses}
          isOpen={previewOpen}
          onClose={() => setPreviewOpen(false)}
          onSave={() => saveRoutine(preview.routine, preview.routine.signature)}
          isSaving={savingKey === preview.routine.signature}
          showExportButton
          fitWeek
          showDailySpan
          showSeats={hasSeatData}
        />
      )}

      {showGenerateBar && (
        <PhoneGenerateBar
          onGenerate={() => {
            scrollToResults.current = true;
            runGenerate();
          }}
          generating={generating}
          hasRun={hasRun}
          disabledReason={loading ? 'Loading the course catalog…' : disabledReason}
        />
      )}

      {tutorialOpen && (
        <AutomateRoutineTutorial
          onClose={(outcome) => {
            setTutorialOpen(false);
            logTutorial({ outcome });
          }}
        />
      )}

      <SignInPrompt
        open={signInOpen}
        onOpenChange={setSignInOpen}
        featureDescription="Save generated routines to your account."
      />
    </div>
    </div>
  );
};

export default AutomateRoutinePage;
