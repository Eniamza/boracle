'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, ChevronRight, Loader2, Search, Wand2 } from 'lucide-react';
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { getAdjustedTime } from '@/constants/routineTimings';
import { DAY_ORDER, facultyCodes, meetingsOf, seatInfo } from '@/lib/automate-routine/model';

/**
 * Phone versions of the Automate Routine inputs: one row per course that opens a bottom
 * sheet, tap-to-avoid days and times, and a Generate button that stays in reach.
 * Desktop uses TargetCourseCard and ConstraintPanel with the same state.
 */

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500';
const CARD = 'bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg';
const TILE = `h-11 min-w-0 rounded-lg border text-sm font-medium flex items-center justify-center transition-colors ${FOCUS}`;
const TILE_OFF = 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300';
const TILE_AVOID = 'bg-red-50 dark:bg-red-950/50 border-red-400 dark:border-red-700 text-red-700 dark:text-red-300 line-through';
const TILE_ON = 'bg-blue-600 border-blue-600 text-white';
const LABEL = 'text-sm font-medium text-gray-600 dark:text-gray-400';

const shortDay = (day) => day[0] + day.slice(1, 3).toLowerCase();
const toggled = (list, value) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

const startLabel = (minutes) => {
  const hour = Math.floor(minutes / 60);
  const clock = `${String(hour % 12 || 12).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
  return getAdjustedTime(clock).split(' ')[0].replace(/^0/, '');
};

/** 'Mon, Wed 11:00 · Lab Tue 8:00' */
const scheduleText = (row) => {
  const groups = new Map();
  meetingsOf(row)
    .sort((a, b) => DAY_ORDER.indexOf(a.day) - DAY_ORDER.indexOf(b.day))
    .forEach(({ day, start, kind }) => {
      const key = `${kind}|${start}`;
      if (!groups.has(key)) groups.set(key, { kind, start, days: [] });
      groups.get(key).days.push(shortDay(day));
    });
  return (
    [...groups.values()]
      .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'class' ? -1 : 1))
      .map(({ kind, start, days }) => `${kind === 'lab' ? 'Lab ' : ''}${days.join(', ')} ${startLabel(start)}`)
      .join(' · ') || 'No class times'
  );
};

const PickerSheet = ({ open, onOpenChange, title, subtitle, action, doneLabel = 'Done', children }) => (
  <Drawer open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
    <DrawerContent
      aria-describedby={undefined}
      className="z-[61] max-h-[85dvh] bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700"
    >
      <div className="flex items-start justify-between gap-3 px-4 pt-2 pb-3">
        <div className="min-w-0">
          <DrawerTitle className="text-lg leading-tight text-gray-900 dark:text-white">{title}</DrawerTitle>
          {subtitle && <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
      <div className="border-t border-gray-200 dark:border-gray-700 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <DrawerClose className={`w-full h-12 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium transition-colors ${FOCUS}`}>
          {doneLabel}
        </DrawerClose>
      </div>
    </DrawerContent>
  </Drawer>
);

/** Section and faculty picks for one course, ignoring any the catalog no longer has. */
const readPicks = (item, rows) => {
  const codes = [...new Set(rows.flatMap(facultyCodes))].sort();
  return {
    codes,
    faculties: (item?.faculties || []).filter((f) => codes.includes(f)),
    pinned: rows.filter((row) => (item?.sections || []).includes(row.sectionId)),
  };
};

const CourseSheet = ({ open, onOpenChange, item, rows, title, candidateCount, conflictMessage, onPatch, onRemove }) => {
  const { codes, faculties, pinned } = readPicks(item, rows);
  const pinnedIds = pinned.map((row) => row.sectionId);
  const taughtBy = (row, list) => !list.length || facultyCodes(row).some((f) => list.includes(f));
  // A pin outside the chosen faculty (made on desktop) stays listed so it can be unticked.
  const listed = rows.filter((row) => taughtBy(row, faculties) || pinnedIds.includes(row.sectionId));

  const toggleFaculty = (code) => {
    const next = toggled(faculties, code);
    // Drop pins the new faculty choice rules out; keeping them would empty the course.
    onPatch({
      faculties: next,
      sections: pinned.filter((row) => taughtBy(row, next)).map((row) => row.sectionId),
    });
  };

  const credit = rows[0]?.courseCredit;

  return (
    <PickerSheet
      open={open}
      onOpenChange={onOpenChange}
      title={item.courseCode}
      subtitle={[title, credit != null ? `${credit} cr` : null].filter(Boolean).join(' · ')}
      doneLabel={pinned.length || faculties.length ? `Done · ${plural(candidateCount, 'section')}` : 'Done · any section'}
      action={
        <button
          type="button"
          onClick={onRemove}
          className={`shrink-0 -mr-2 h-11 px-2 rounded-lg text-sm font-medium text-red-600 dark:text-red-400 ${FOCUS}`}
        >
          Remove
        </button>
      }
    >
      {conflictMessage && (
        <p className="mb-3 flex gap-2 text-sm text-amber-700 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {conflictMessage}
        </p>
      )}

      {codes.length > 1 && (
        <div className="mb-4">
          <div className={LABEL}>Faculty</div>
          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {codes.map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={faculties.includes(code)}
                onClick={() => toggleFaculty(code)}
                className={`${TILE} ${faculties.includes(code) ? TILE_ON : TILE_OFF}`}
              >
                <span className="truncate px-1">{code}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex min-h-8 items-center justify-between">
        <div className={LABEL}>
          {listed.length < rows.length ? `${listed.length} of ${plural(rows.length, 'section')}` : plural(rows.length, 'section')}
        </div>
        {(pinned.length > 0 || faculties.length > 0) && (
          <button
            type="button"
            onClick={() => onPatch({ sections: [], faculties: [] })}
            className={`-mr-2 h-8 px-2 rounded-lg text-sm font-medium text-blue-600 dark:text-blue-400 ${FOCUS}`}
          >
            Use any section
          </button>
        )}
      </div>
      <div className="divide-y divide-gray-200 dark:divide-gray-800">
        {listed.map((row) => {
          const on = pinnedIds.includes(row.sectionId);
          const { seatsLeft } = seatInfo(row);
          return (
            <button
              key={row.sectionId}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => onPatch({ sections: toggled(pinnedIds, row.sectionId) })}
              className={`flex w-full min-h-14 items-center gap-3 py-2 text-left ${FOCUS}`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                  on ? 'bg-blue-600 border-blue-600' : 'border-gray-400 dark:border-gray-600'
                }`}
              >
                {on && <Check className="h-3.5 w-3.5 text-white" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-gray-700 dark:text-gray-300">
                  <span className="font-semibold text-gray-900 dark:text-white">{row.sectionName}</span> · {facultyCodes(row).join(', ')}
                </span>
                <span className="block text-xs text-gray-500 dark:text-gray-400">{scheduleText(row)}</span>
              </span>
              {seatsLeft !== null && (
                <span
                  className={`shrink-0 text-xs tabular-nums ${
                    seatsLeft === 0
                      ? 'font-semibold text-red-600 dark:text-red-400'
                      : seatsLeft <= 3
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-gray-500 dark:text-gray-400'
                  }`}
                >
                  {seatsLeft === 0 ? 'Full' : `${seatsLeft} left`}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </PickerSheet>
  );
};

const PickerRow = ({ onClick, children, value }) => (
  <button type="button" onClick={onClick} className={`flex w-full min-h-14 items-center gap-3 px-4 py-2 text-left ${FOCUS}`}>
    {children}
    {value && <span className="min-w-0 truncate text-sm text-gray-500 dark:text-gray-400">{value}</span>}
    <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" />
  </button>
);

/** The chosen courses as one card of rows; each opens its section and faculty sheet. */
export const PhoneCourseList = ({ items, rowsByCode, titleByCode, pools, getConflictMessage, onPatchItem, onRemove }) => {
  const [openCode, setOpenCode] = useState(null);
  const [open, setOpen] = useState(false);
  const active = items.find((item) => item.courseCode === openCode);
  const countOf = (code) => pools.find((pool) => pool.courseCode === code)?.sections.length ?? 0;
  const credits = items.reduce((sum, { courseCode }) => sum + (Number(rowsByCode.get(courseCode)?.[0]?.courseCredit) || 0), 0);

  return (
    <div>
      <div className={`${LABEL} mb-2`}>
        {plural(items.length, 'course')} · {credits} credits
      </div>
      <div className={`${CARD} divide-y divide-gray-200 dark:divide-gray-800`}>
        {items.map((item) => {
          const { faculties, pinned } = readPicks(item, rowsByCode.get(item.courseCode) || []);
          const picks = [
            faculties.join(', '),
            pinned.length ? `Sec ${pinned.map((row) => row.sectionName).join(', ')}` : '',
          ].filter(Boolean).join(' · ');
          const empty = countOf(item.courseCode) === 0;
          return (
            <PickerRow
              key={item.courseCode}
              onClick={() => {
                setOpenCode(item.courseCode);
                setOpen(true);
              }}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-gray-500 dark:text-gray-400">
                  <span className="font-semibold text-gray-900 dark:text-white">{item.courseCode}</span> {titleByCode.get(item.courseCode)}
                </span>
                {empty ? (
                  <span className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> No sections left, tap to fix
                  </span>
                ) : (
                  <span className={`block truncate text-xs ${picks ? 'text-blue-700 dark:text-blue-300' : 'text-gray-500 dark:text-gray-400'}`}>
                    {picks || 'Any section'}
                  </span>
                )}
              </span>
            </PickerRow>
          );
        })}
      </div>

      {active && (
        <CourseSheet
          open={open}
          onOpenChange={setOpen}
          item={active}
          rows={rowsByCode.get(active.courseCode) || []}
          title={titleByCode.get(active.courseCode)}
          candidateCount={countOf(active.courseCode)}
          conflictMessage={getConflictMessage(active)}
          onPatch={(patch) => onPatchItem(active.courseCode, patch)}
          onRemove={() => {
            setOpen(false);
            onRemove(active.courseCode);
          }}
        />
      )}
    </div>
  );
};

const DayCount = ({ label, value, onChange }) => (
  <div className="mt-2 first:mt-0 pb-3">
    <div className={LABEL}>{label}</div>
    <div className="mt-2 grid grid-cols-6 gap-1.5">
      {[1, 2, 3, 4, 5, 6].map((count) => (
        <button
          key={count}
          type="button"
          aria-pressed={count === value}
          aria-label={`${label} ${plural(count, 'day')}`}
          onClick={() => onChange(count)}
          className={`${TILE} ${count === value ? TILE_ON : TILE_OFF}`}
        >
          {count}
        </button>
      ))}
    </div>
  </div>
);

/** Days, times, faculty and day-count rules. */
export const PhoneRules = ({ constraints, onChange, slotLabels, facultyOptions, preferredFacultyMap }) => {
  const [sheet, setSheet] = useState(null);
  const [term, setTerm] = useState('');
  const { avoidDays = [], avoidSlots = [], avoidFaculty = [], minDays, maxDays } = constraints;
  const avoidCount = avoidDays.length + avoidSlots.length + avoidFaculty.length;

  const faculty = useMemo(() => {
    const query = term.trim().toUpperCase();
    return facultyOptions.filter((code) => !preferredFacultyMap[code] && code.includes(query));
  }, [facultyOptions, preferredFacultyMap, term]);

  return (
    <div>
      <div className="mb-2 flex min-h-8 items-center justify-between">
        <div className={LABEL}>Tap to avoid</div>
        {avoidCount > 0 && (
          <button
            type="button"
            onClick={() => onChange({ avoidDays: [], avoidSlots: [], avoidFaculty: [] })}
            className={`-mr-2 h-8 px-2 rounded-lg text-sm font-medium text-red-600 dark:text-red-400 ${FOCUS}`}
          >
            Clear {avoidCount}
          </button>
        )}
      </div>

      <div className={`${CARD} divide-y divide-gray-200 dark:divide-gray-800`}>
        <div className="space-y-2 p-3">
          <div role="group" aria-label="Days to avoid" className="grid grid-cols-7 gap-1">
            {DAY_ORDER.map((day) => (
              <button
                key={day}
                type="button"
                aria-pressed={avoidDays.includes(day)}
                aria-label={`Avoid ${day[0]}${day.slice(1).toLowerCase()}`}
                onClick={() => onChange({ avoidDays: toggled(avoidDays, day) })}
                className={`${TILE} text-xs ${avoidDays.includes(day) ? TILE_AVOID : TILE_OFF}`}
              >
                {shortDay(day)}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Class times to avoid" className="grid grid-cols-4 gap-1">
            {slotLabels.map((slot) => (
              <button
                key={slot}
                type="button"
                aria-pressed={avoidSlots.includes(slot)}
                aria-label={`Avoid ${slot}`}
                onClick={() => onChange({ avoidSlots: toggled(avoidSlots, slot) })}
                className={`${TILE} text-xs ${avoidSlots.includes(slot) ? TILE_AVOID : TILE_OFF}`}
              >
                {slot.split('-')[0].replace(/^0/, '')}
              </button>
            ))}
          </div>
        </div>
        {facultyOptions.length > 0 && (
          <PickerRow onClick={() => setSheet('faculty')} value={avoidFaculty.join(', ') || 'None'}>
            <span className="flex-1 shrink-0 text-sm text-gray-900 dark:text-white">Faculty to avoid</span>
          </PickerRow>
        )}
        <PickerRow onClick={() => setSheet('days')} value={minDays === maxDays ? `${minDays}` : `${minDays} to ${maxDays}`}>
          <span className="flex-1 shrink-0 text-sm text-gray-900 dark:text-white">Days on campus</span>
        </PickerRow>
      </div>

      <PickerSheet
        open={sheet === 'faculty'}
        onOpenChange={(open) => {
          setSheet(open ? 'faculty' : null);
          setTerm('');
        }}
        title="Faculty to avoid"
        subtitle="Their sections are left out of your routines."
        doneLabel={avoidFaculty.length ? `Done · avoiding ${avoidFaculty.length}` : 'Done'}
      >
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Search initials"
            aria-label="Search faculty to avoid"
            className="h-11 w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 pl-9 pr-3 text-base text-gray-900 dark:text-gray-100 placeholder-gray-500 focus:outline-none focus:border-blue-500"
          />
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {faculty.map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={avoidFaculty.includes(code)}
              onClick={() => onChange({ avoidFaculty: toggled(avoidFaculty, code) })}
              className={`${TILE} ${avoidFaculty.includes(code) ? TILE_AVOID : TILE_OFF}`}
            >
              <span className="truncate px-1">{code}</span>
            </button>
          ))}
        </div>
        {!faculty.length && <p className="py-4 text-center text-sm text-gray-500 dark:text-gray-400">No faculty found.</p>}
      </PickerSheet>

      <PickerSheet open={sheet === 'days'} onOpenChange={(open) => setSheet(open ? 'days' : null)} title="Days on campus">
        <DayCount label="At least" value={minDays} onChange={(min) => onChange({ minDays: min, maxDays: Math.max(min, maxDays) })} />
        <DayCount label="At most" value={maxDays} onChange={(max) => onChange({ maxDays: max, minDays: Math.min(max, minDays) })} />
      </PickerSheet>
    </div>
  );
};

/** Generate button pinned to the bottom of the screen. */
export const PhoneGenerateBar = ({ onGenerate, generating, hasRun, disabledReason }) => (
  <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
    {disabledReason && <p className="mb-2 text-center text-xs text-amber-700 dark:text-amber-300">{disabledReason}</p>}
    <button
      type="button"
      onClick={onGenerate}
      disabled={!!disabledReason || generating}
      className={`flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 font-medium text-white transition-colors disabled:opacity-50 disabled:pointer-events-none ${FOCUS}`}
    >
      {generating ? <Loader2 className="h-5 w-5 animate-spin" /> : <Wand2 className="h-5 w-5" />}
      {generating ? 'Checking combinations…' : hasRun ? 'Regenerate routines' : 'Generate routines'}
    </button>
  </div>
);
