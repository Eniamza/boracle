'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, MousePointer2, Pause, Play, RotateCcw, Save, Search, Wand2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useIsMobile } from '@/hooks/use-mobile';

/**
 * First-visit walkthrough: a small mock of the tool that plays itself, with a cursor,
 * clicks and a camera. Each scene is a list of beats; the mock is drawn purely from the
 * state the beats have set so far, so any scene can be paused, replayed or jumped to.
 *
 * beat: { hold: ms, move?: target, click?: bool, zoom?: [target, scale] | null, set?: state }
 * Targets are the data-t attributes in the mock.
 */

const CANVAS = { width: 480, height: 300 };
const COURSES = [
  { code: 'CSE110', name: 'Programming Language I' },
  { code: 'MAT110', name: 'Differential Calculus' },
  { code: 'PHY111', name: 'Principles of Physics I' },
];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TIMES = ['8:00', '9:30', '11:00', '12:30', '2:00', '3:30', '5:00'];

const typing = (text) => [...text].map((_, i) => ({ hold: 110, set: { typed: text.slice(0, i + 1) } }));

const SCENES = [
  {
    title: 'Add your courses',
    text: 'Search by course code or title and pick the ones you want to take.',
    start: { courses: 0 },
    beats: [
      { hold: 900 },
      { hold: 800, move: 'query', zoom: ['query', 1.5] },
      { hold: 350, click: true, set: { focus: true } },
      ...typing('CSE110'),
      { hold: 800, move: 'match' },
      { hold: 900, click: true, set: { courses: 1, typed: '', focus: false } },
      { hold: 700, zoom: null, set: { courses: 2 } },
      { hold: 1800, set: { courses: 3 } },
    ],
  },
  {
    title: 'Choose faculty and sections',
    text: 'Open a course to pick faculty or sections. Leave it alone to allow any of them.',
    start: { courses: 3 },
    beats: [
      { hold: 600 },
      { hold: 800, move: 'course-0' },
      { hold: 900, click: true, zoom: ['panel', 1.45], set: { panel: true } },
      { hold: 800, move: 'faculty-ABC' },
      { hold: 1000, click: true, set: { faculty: true } },
      { hold: 800, move: 'section-02' },
      { hold: 1200, click: true, set: { section: true } },
      { hold: 1900, zoom: null, set: { panel: false } },
    ],
  },
  {
    title: 'Block what you want to avoid',
    text: 'Rule out days, class times and faculty that don’t suit you.',
    start: { courses: 3, faculty: true, section: true },
    beats: [
      { hold: 600 },
      { hold: 900, move: 'day-Fri', zoom: ['rules', 1.6] },
      { hold: 800, click: true, set: { friday: true } },
      { hold: 800, move: 'time-8:00' },
      { hold: 1500, click: true, set: { early: true } },
      { hold: 1300, zoom: null },
    ],
  },
  {
    title: 'Generate your routines',
    text: 'One click finds routines with no clashes and ranks them for you.',
    start: { courses: 3, faculty: true, section: true, friday: true, early: true },
    beats: [
      { hold: 500 },
      { hold: 900, move: 'generate', zoom: ['generate', 1.5] },
      { hold: 900, click: true, set: { loading: true } },
      { hold: 1500, zoom: null, set: { loading: false, results: true } },
      { hold: 2400, zoom: ['week', 1.35] },
      { hold: 900, zoom: null },
    ],
  },
  {
    title: 'Compare and save',
    text: 'Sort the results. Routines with full sections stay hidden unless you turn that off.',
    start: { results: true },
    beats: [
      { hold: 700 },
      { hold: 900, move: 'sort-short', zoom: ['sort-short', 1.4] },
      { hold: 1700, click: true, set: { sorted: true } },
      { hold: 900, move: 'hide-full' },
      { hold: 1900, click: true, zoom: null, set: { showFull: true } },
      { hold: 1200, click: true, set: { showFull: false } },
      { hold: 900, move: 'save', zoom: ['save', 1.5] },
      { hold: 1300, click: true, set: { saved: true } },
      { hold: 1200, zoom: null },
    ],
  },
];

// [label, faculty, day, row, rows spanned, colour]
const WEEK = {
  fewest: [
    ['110', 'ABC', 0, 0, 1, 0], ['110', 'ABC', 2, 0, 1, 0], ['110L', 'ABC', 4, 0, 2, 0],
    ['MAT', 'DEF', 0, 1, 1, 1], ['MAT', 'DEF', 2, 1, 1, 1],
    ['PHY', 'GHI', 0, 2, 1, 2], ['PHY', 'GHI', 2, 2, 1, 2],
  ],
  shortest: [
    ['110', 'ABC', 0, 0, 1, 0], ['110', 'ABC', 2, 0, 1, 0], ['110L', 'ABC', 4, 0, 2, 0],
    ['MAT', 'DEF', 1, 1, 1, 1], ['MAT', 'DEF', 3, 1, 1, 1],
    ['PHY', 'GHI', 0, 1, 1, 2], ['PHY', 'GHI', 2, 1, 1, 2],
  ],
};
const COLORS = [
  'bg-violet-200 text-violet-950 dark:bg-violet-500/30 dark:text-violet-100',
  'bg-emerald-200 text-emerald-950 dark:bg-emerald-500/30 dark:text-emerald-100',
  'bg-amber-200 text-amber-950 dark:bg-amber-500/30 dark:text-amber-100',
];
const FULL = 'bg-red-200 text-red-950 ring-1 ring-inset ring-red-500 dark:bg-red-500/35 dark:text-red-100';

const BOX = 'rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900';
const CHIP = 'rounded-md border flex items-center justify-center font-medium transition-colors duration-300';
const CHIP_OFF = 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300';
const CHIP_ON = 'bg-blue-600 border-blue-600 text-white';
const CHIP_AVOID = 'bg-red-50 dark:bg-red-950/50 border-red-400 dark:border-red-700 text-red-700 dark:text-red-300 line-through';

const SECTIONS = [
  { no: '01', faculty: 'ABC', time: 'Mon, Wed 9:30', left: '4 left' },
  { no: '02', faculty: 'ABC', time: 'Sun, Tue 9:30', left: '12 left' },
  { no: '03', faculty: 'DEF', time: 'Sat, Thu 2:00', left: 'Full' },
];

const SetupMock = ({ s }) => (
  <>
    <div
      className={`${BOX} absolute left-3 top-3 w-[456px] h-9 px-3 flex items-center gap-2 text-[13px] ${s.focus ? 'border-blue-500 dark:border-blue-400' : ''}`}
    >
      <Search className="w-4 h-4 text-gray-400" />
      <span className={s.typed ? 'text-gray-900 dark:text-white' : 'text-gray-500'}>{s.typed || 'Add a course'}</span>
      {s.focus && <span className="-ml-1.5 h-4 w-px animate-pulse bg-blue-500" />}
      {/* Fixed spot to aim at, so typing doesn’t move the target */}
      <span data-t="query" className="absolute left-9 h-4 w-20" />
    </div>

    <div className="absolute left-3 top-[60px] w-[222px] space-y-2">
      {COURSES.slice(0, s.courses).map((course, i) => {
        const picked = i === 0 && s.section;
        return (
          <div key={course.code} data-t={`course-${i}`} className={`${BOX} h-12 px-3 flex items-center animate-in fade-in slide-in-from-top-2 duration-300`}>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[12px] text-gray-500 dark:text-gray-400">
                <b className="font-semibold text-gray-900 dark:text-white">{course.code}</b> {course.name}
              </div>
              <div className={`text-[11px] ${picked ? 'text-blue-700 dark:text-blue-300' : 'text-gray-500 dark:text-gray-400'}`}>
                {picked ? 'ABC · Sec 02' : 'Any section'}
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-gray-400" />
          </div>
        );
      })}
      {!s.courses && (
        <div className="h-24 rounded-md border-2 border-dashed border-gray-300 dark:border-gray-700 flex items-center justify-center text-[12px] text-gray-500">
          No courses yet
        </div>
      )}
    </div>

    <div data-t="rules" className={`${BOX} absolute left-[246px] top-[60px] w-[222px] p-2.5 text-[10px]`}>
      <div className="mb-1.5 text-[11px] font-medium text-gray-600 dark:text-gray-400">Avoid days and times</div>
      <div className="grid grid-cols-7 gap-1">
        {DAYS.map((day) => (
          <div key={day} data-t={`day-${day}`} className={`${CHIP} h-7 ${day === 'Fri' && s.friday ? CHIP_AVOID : CHIP_OFF}`}>{day}</div>
        ))}
      </div>
      <div className="mt-1.5 grid grid-cols-4 gap-1">
        {TIMES.map((time) => (
          <div key={time} data-t={`time-${time}`} className={`${CHIP} h-7 ${time === '8:00' && s.early ? CHIP_AVOID : CHIP_OFF}`}>{time}</div>
        ))}
      </div>
      <div className="mt-2 flex justify-between border-t border-gray-200 dark:border-gray-700 pt-2 text-[11px] text-gray-700 dark:text-gray-300">
        <span>Faculty to avoid</span>
        <span className="text-gray-500">None</span>
      </div>
    </div>

    <div data-t="generate" className="absolute left-[246px] top-[236px] w-[222px] h-10 rounded-md bg-blue-600 text-white text-[13px] font-medium flex items-center justify-center gap-2">
      <Wand2 className={`w-4 h-4 ${s.loading ? 'animate-pulse' : ''}`} />
      {s.loading ? 'Checking combinations…' : 'Generate routines'}
    </div>

    {s.focus && s.typed && (
      <div className={`${BOX} absolute left-3 top-[52px] w-[456px] h-10 px-3 flex items-center gap-3 text-[12px] shadow-xl`}>
        <b className="font-semibold text-gray-900 dark:text-white">{COURSES[0].code}</b>
        <span data-t="match" className="text-gray-500 dark:text-gray-400">{COURSES[0].name}</span>
      </div>
    )}

    {s.panel && (
      <div data-t="panel" className={`${BOX} absolute left-3 top-[112px] w-[240px] p-3 shadow-2xl animate-in fade-in duration-200`}>
        <div className="text-[11px] text-gray-500 dark:text-gray-400">Faculty</div>
        <div className="mt-1 grid grid-cols-4 gap-1 text-[11px]">
          {['ABC', 'DEF', 'XYZ', 'TBA'].map((faculty) => (
            <div key={faculty} data-t={`faculty-${faculty}`} className={`${CHIP} h-7 ${faculty === 'ABC' && s.faculty ? CHIP_ON : CHIP_OFF}`}>{faculty}</div>
          ))}
        </div>
        <div className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">Sections</div>
        {SECTIONS.filter(({ faculty }) => !s.faculty || faculty === 'ABC').map(({ no, faculty, time, left }) => {
          const picked = no === '02' && s.section;
          return (
            <div key={no} className="flex items-center gap-2 h-7 text-[11px] text-gray-700 dark:text-gray-300">
              <span data-t={`section-${no}`} className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${picked ? 'bg-blue-600 border-blue-600' : 'border-gray-400 dark:border-gray-600'}`}>
                {picked && <Check className="w-2.5 h-2.5 text-white" />}
              </span>
              <span className="flex-1"><b className="font-semibold text-gray-900 dark:text-white">{no}</b> · {faculty} · {time}</span>
              <span className={left === 'Full' ? 'text-red-600 dark:text-red-400' : 'text-gray-500'}>{left}</span>
            </div>
          );
        })}
      </div>
    )}
  </>
);

const ResultsMock = ({ s }) => {
  const layout = s.sorted ? 'shortest' : 'fewest';
  return (
    <div className="absolute inset-3 text-[11px]">
      <div className="flex items-center gap-1.5 h-6">
        <span className="text-gray-500 dark:text-gray-400">Sort by:</span>
        <span className={`${CHIP} h-6 px-2 ${s.sorted ? CHIP_OFF : CHIP_ON}`}>Fewest days</span>
        <span data-t="sort-short" className={`${CHIP} h-6 px-2 ${s.sorted ? CHIP_ON : CHIP_OFF}`}>Shortest day</span>
        <span className="ml-auto flex items-center gap-1.5 text-gray-700 dark:text-gray-300">
          <span data-t="hide-full" className={`relative w-7 h-4 rounded-full transition-colors ${s.showFull ? 'bg-gray-400 dark:bg-gray-600' : 'bg-blue-600'}`}>
            <span className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-white transition-transform ${s.showFull ? '' : 'translate-x-3'}`} />
          </span>
          Hide full sections
        </span>
      </div>

      <div className={`${BOX} mt-2 p-2.5`}>
        <div className="flex gap-2 text-[12px]">
          <b className="font-semibold text-gray-900 dark:text-white">#1</b>
          <span className="text-blue-700 dark:text-blue-300 font-medium">{s.sorted ? 5 : 3} days on campus</span>
          <span className="ml-auto text-emerald-600 dark:text-emerald-400">{s.showFull ? 16 : 28} seats left</span>
        </div>
        <div data-t="week" className="mt-1.5 grid gap-[3px]" style={{ gridTemplateColumns: '34px repeat(5, 1fr)', gridTemplateRows: '16px repeat(4, 36px)' }}>
          {DAYS.slice(0, 5).map((day, d) => (
            <div key={day} className="text-center text-gray-600 dark:text-gray-400" style={{ gridArea: `1 / ${d + 2}` }}>{day}</div>
          ))}
          {TIMES.slice(1, 5).map((time, r) => (
            <React.Fragment key={time}>
              <div className="text-[10px] text-gray-500" style={{ gridArea: `${r + 2} / 1` }}>{time}</div>
              {DAYS.slice(0, 5).map((day, d) => (
                <div key={day} className="rounded bg-gray-100 dark:bg-gray-800/50" style={{ gridArea: `${r + 2} / ${d + 2}` }} />
              ))}
            </React.Fragment>
          ))}
          {WEEK[layout].map(([label, faculty, day, row, span, color], i) => {
            const full = s.showFull && color === 0;
            return (
              <div
                key={`${layout}-${i}`}
                className={`rounded flex flex-col items-center justify-center leading-tight animate-in fade-in zoom-in-50 fill-mode-backwards duration-300 ${full ? FULL : COLORS[color]}`}
                style={{ gridArea: `${row + 2} / ${day + 2} / span ${span} / auto`, animationDelay: `${i * 70}ms` }}
              >
                <b className="font-bold">{label}</b>
                <span className="text-[9px] opacity-80">{full ? 'Full' : faculty}</span>
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex gap-1.5">
          <span className={`${CHIP} ${CHIP_OFF} h-7 px-3`}>Preview</span>
          <span data-t="save" className={`h-7 px-3 rounded-md text-white font-medium flex items-center gap-1 transition-colors ${s.saved ? 'bg-emerald-600' : 'bg-blue-600'}`}>
            {s.saved ? <Check className="w-3 h-3" /> : <Save className="w-3 h-3" />}
            {s.saved ? 'Routine saved' : 'Save routine'}
          </span>
        </div>
      </div>
    </div>
  );
};

/** Centre of a target in canvas pixels. Offsets ignore the camera's transform. */
const centreOf = (canvas, target) => {
  const el = canvas?.querySelector(`[data-t="${target}"]`);
  if (!el) return null;
  let x = el.offsetWidth / 2;
  let y = el.offsetHeight / 2;
  for (let node = el; node && node !== canvas; node = node.offsetParent) {
    x += node.offsetLeft;
    y += node.offsetTop;
  }
  return { x, y };
};

const Stage = ({ scene, beat, still }) => {
  const isMobile = useIsMobile();
  const frameRef = useRef(null);
  const canvasRef = useRef(null);
  const [fit, setFit] = useState(0);
  const [cursor, setCursor] = useState({ x: 240, y: 270 });
  const [camera, setCamera] = useState({ x: 0, y: 0, scale: 1 });

  const played = useMemo(() => SCENES[scene].beats.slice(0, beat + 1), [scene, beat]);
  const state = useMemo(() => Object.assign({}, SCENES[scene].start, ...played.map((b) => b.set)), [scene, played]);
  const latest = (key) => played.filter((b) => b[key] !== undefined).at(-1)?.[key];
  const pointer = latest('move');
  const zoom = latest('zoom');
  const clicking = !still && !!played.at(-1)?.click;

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const measure = () => setFit(frame.clientWidth / CANVAS.width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const at = pointer && centreOf(canvasRef.current, pointer);
    if (at) setCursor(at);
    const [target, scale] = zoom || [null, 1];
    const focus = target && centreOf(canvasRef.current, target);
    // Centre the target, but never pan past the edge of the mock.
    const pan = (centre, size) => Math.min(0, Math.max(size - size * scale, size / 2 - centre * scale));
    setCamera(focus ? { x: pan(focus.x, CANVAS.width), y: pan(focus.y, CANVAS.height), scale } : { x: 0, y: 0, scale: 1 });
  }, [scene, beat, pointer, zoom]);

  return (
    <div
      ref={frameRef}
      aria-hidden="true"
      className="relative w-full overflow-hidden rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-100 dark:bg-gray-950 select-none pointer-events-none"
      style={{ aspectRatio: `${CANVAS.width} / ${CANVAS.height}` }}
    >
      <div className="absolute left-0 top-0 origin-top-left" style={{ ...CANVAS, transform: `scale(${fit})` }}>
        <div
          ref={canvasRef}
          className="relative h-full w-full origin-top-left transition-transform duration-700 ease-in-out motion-reduce:transition-none"
          style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})` }}
        >
          {state.results ? <ResultsMock s={state} /> : <SetupMock s={state} />}
          {!still && (
            <div
              className="absolute left-0 top-0 z-10 transition-transform duration-500 ease-in-out"
              style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }}
            >
              {clicking && (
                <span key={`${scene}-${beat}`} className="tutorial-click absolute -left-4 -top-4 h-8 w-8 rounded-full border-2 border-blue-500 bg-blue-500/30" />
              )}
              {isMobile ? (
                <span className={`absolute -left-2.5 -top-2.5 h-5 w-5 rounded-full border-2 border-white bg-blue-500/70 shadow-lg transition-transform duration-150 ${clicking ? 'scale-75' : ''}`} />
              ) : (
                <MousePointer2 className={`absolute -left-0.5 -top-0.5 h-5 w-5 origin-top-left fill-white text-gray-900 drop-shadow-md transition-transform duration-150 ${clicking ? 'scale-75' : ''}`} />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const lastBeat = (scene) => SCENES[scene].beats.length - 1;

const Player = ({ onFinish }) => {
  // With reduced motion each scene is shown as its finished picture instead of playing.
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [{ scene, beat }, setPosition] = useState({ scene: 0, beat: still ? lastBeat(0) : 0 });
  const [playing, setPlaying] = useState(!still);

  const isLastScene = scene === SCENES.length - 1;
  const ended = isLastScene && beat === lastBeat(scene);

  const goTo = (index) => {
    setPosition({ scene: index, beat: still ? lastBeat(index) : 0 });
    if (!still) setPlaying(true);
  };

  useEffect(() => {
    if (!playing || ended) return undefined;
    const timer = setTimeout(() => {
      setPosition(beat < lastBeat(scene) ? { scene, beat: beat + 1 } : { scene: scene + 1, beat: 0 });
    }, SCENES[scene].beats[beat].hold);
    return () => clearTimeout(timer);
  }, [playing, ended, scene, beat]);

  const controlLabel = ended ? 'Replay' : playing ? 'Pause' : 'Play';
  const ControlIcon = ended ? RotateCcw : playing ? Pause : Play;

  return (
    <>
      <Stage scene={scene} beat={beat} still={still} />

      <div className="flex gap-1.5">
        {SCENES.map(({ title }, i) => (
          <button
            key={title}
            type="button"
            onClick={() => goTo(i)}
            aria-label={`Step ${i + 1}: ${title}`}
            aria-current={i === scene ? 'step' : undefined}
            className="flex-1 rounded py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            <span className="block h-1 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800">
              <span
                className={`block h-full origin-left rounded-full bg-blue-600 ${i === scene ? 'transition-transform duration-300' : ''}`}
                style={{ transform: `scaleX(${i < scene ? 1 : i > scene ? 0 : (beat + 1) / SCENES[i].beats.length})` }}
              />
            </span>
          </button>
        ))}
      </div>

      <div className="min-h-[5.5rem] sm:min-h-16" aria-live="polite">
        <h3 className="text-base font-semibold text-gray-900 dark:text-white">{scene + 1}. {SCENES[scene].title}</h3>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{SCENES[scene].text}</p>
      </div>

      <div className="flex items-center gap-2">
        {!still && (
          <button
            type="button"
            onClick={() => (ended ? goTo(0) : setPlaying((on) => !on))}
            aria-label={controlLabel}
            title={controlLabel}
            className="h-11 w-11 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-200 flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
          >
            <ControlIcon className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => goTo(scene - 1)}
          disabled={scene === 0}
          className="ml-auto h-11 px-4 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors disabled:invisible"
        >
          Back
        </button>
        <button
          type="button"
          onClick={() => (isLastScene ? onFinish() : goTo(scene + 1))}
          className="h-11 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white transition-colors"
        >
          {isLastScene ? 'Start building' : 'Next'}
        </button>
      </div>
    </>
  );
};

/** @param {{onClose: (outcome: 'completed' | 'skipped') => void}} props */
const AutomateRoutineTutorial = ({ onClose }) => (
  <Dialog open onOpenChange={(open) => !open && onClose('skipped')}>
    <DialogContent className="max-h-[calc(100dvh-2rem)] gap-3 overflow-y-auto p-4 sm:max-w-2xl sm:p-5 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700">
      <div className="pr-8">
        <DialogTitle className="text-lg leading-tight text-gray-900 dark:text-white">How Automate Routine works</DialogTitle>
        <DialogDescription className="sr-only">
          A five-step animated walkthrough. Use Next and Back to move between steps.
        </DialogDescription>
      </div>
      <Player onFinish={() => onClose('completed')} />
    </DialogContent>
  </Dialog>
);

export default AutomateRoutineTutorial;
