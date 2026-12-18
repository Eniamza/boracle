'use client';

import React, { useMemo } from 'react';
import { REGULAR_TIMINGS, getRoutineTimings } from '@/constants/routineTimings';
import {
  DAY_ORDER,
  computeDailySpans,
  facultyCodes,
  formatMinutes,
  meetingsOf,
  seatInfo,
  slotToMinutes,
} from '@/lib/automate-routine/model';

// One colour per course, linking its blocks to its row in the list. Red is left out:
// it always means a full section.
const COURSE_COLORS = [
  { block: 'bg-violet-200 text-violet-950 dark:bg-violet-500/30 dark:text-violet-100', dot: 'bg-violet-400' },
  { block: 'bg-emerald-200 text-emerald-950 dark:bg-emerald-500/30 dark:text-emerald-100', dot: 'bg-emerald-400' },
  { block: 'bg-amber-200 text-amber-950 dark:bg-amber-500/30 dark:text-amber-100', dot: 'bg-amber-400' },
  { block: 'bg-sky-200 text-sky-950 dark:bg-sky-500/30 dark:text-sky-100', dot: 'bg-sky-400' },
  { block: 'bg-pink-200 text-pink-950 dark:bg-pink-500/30 dark:text-pink-100', dot: 'bg-pink-400' },
  { block: 'bg-lime-200 text-lime-950 dark:bg-lime-500/30 dark:text-lime-100', dot: 'bg-lime-400' },
];
const FULL_COLOR = {
  block: 'bg-red-200 text-red-950 dark:bg-red-500/35 dark:text-red-100 ring-1 ring-inset ring-red-500',
  dot: 'bg-red-500',
};

const SLOTS = REGULAR_TIMINGS.map(slotToMinutes);

// Text shrinks with its block (cqw = 1% of the block's width), so a six-day week on a
// small phone never clips a code.
const fitText = (text, maxPx) => ({ fontSize: `min(${maxPx}px, ${(100 / (Math.max(text.length, 1) * 0.86)).toFixed(1)}cqw)` });

const numberOf = (courseCode) => String(courseCode).replace(/^[A-Za-z]+/, '');

/** Meetings → blocks on the slot rows; blocks that share a row on a day sit side by side. */
const layoutBlocks = (courses) => {
  const blocks = [];
  courses.forEach((course, courseIndex) => {
    meetingsOf(course).forEach(({ day, start, end, kind }) => {
      const rows = SLOTS.flatMap(([slotStart, slotEnd], i) => (start < slotEnd && end > slotStart ? [i] : []));
      if (!rows.length) return;
      blocks.push({ day, kind, courseIndex, first: rows[0], last: rows[rows.length - 1], lane: 0, lanes: 1 });
    });
  });
  blocks.forEach((block, i) => {
    const clashes = blocks.filter((o) => o.day === block.day && o.first <= block.last && o.last >= block.first);
    block.lanes = clashes.length;
    block.lane = clashes.filter((o) => blocks.indexOf(o) < i).length;
  });
  return blocks;
};

/**
 * A routine on a phone: the shape of the week as coloured blocks (only days and time
 * slots in use), then one row of details per course instead of repeating them per cell.
 */
const PhoneWeekView = ({ courses = [], showSeats = false }) => {
  const { blocks, days, firstRow, lastRow, spans } = useMemo(() => {
    const laid = layoutBlocks(courses);
    const used = new Set(laid.map((block) => block.day));
    return {
      blocks: laid,
      days: DAY_ORDER.filter((day) => used.has(day)),
      firstRow: Math.min(...laid.map((block) => block.first)),
      lastRow: Math.max(...laid.map((block) => block.last)),
      spans: computeDailySpans(courses),
    };
  }, [courses]);

  const details = courses.map((course, i) => {
    const seats = seatInfo(course);
    const number = numberOf(course.courseCode);
    // CSE110 and MAT110 would both read "110", so those also show their prefix.
    const ambiguous = !number || courses.some((o) => o.courseCode !== course.courseCode && numberOf(o.courseCode) === number);
    const isFull = showSeats && seats.knownFull;
    return {
      course,
      seats,
      isFull,
      prefix: ambiguous && number ? course.courseCode.slice(0, -number.length) : null,
      label: number || course.courseCode,
      faculty: facultyCodes(course),
      color: isFull ? FULL_COLOR : COURSE_COLORS[i % COURSE_COLORS.length],
      rooms: [
        course.roomName || course.roomNumber,
        course.labSchedules?.length ? `Lab ${course.labRoomName || course.labRoomNumber || 'TBA'}` : null,
      ].filter(Boolean).join(' · '),
    };
  });

  const timings = getRoutineTimings();

  return (
    <div>
      {blocks.length > 0 && (
        <div
          className="grid gap-[3px]"
          style={{
            gridTemplateColumns: `30px repeat(${days.length}, minmax(0, 1fr))`,
            gridTemplateRows: `auto repeat(${lastRow - firstRow + 1}, 44px)`,
          }}
        >
          {days.map((day, i) => (
            <div key={day} className="pb-1 text-center leading-tight" style={{ gridArea: `1 / ${i + 2}` }}>
              <div className="text-xs font-medium text-gray-700 dark:text-gray-300">{day[0] + day.slice(1, 3).toLowerCase()}</div>
              <div className="text-[10px] tabular-nums text-[#6F3E1B] dark:text-[#D48B55]">{formatMinutes(spans[day])}</div>
            </div>
          ))}

          {timings.slice(firstRow, lastRow + 1).map((slot, i) => (
            <React.Fragment key={slot}>
              <div className="pt-0.5 text-[11px] leading-none tabular-nums text-gray-500 dark:text-gray-400" style={{ gridArea: `${i + 2} / 1` }}>
                {slot.split(' ')[0].replace(/^0/, '')}
              </div>
              {days.map((day, d) => (
                <div key={day} className="rounded-md bg-gray-100 dark:bg-gray-800/50" style={{ gridArea: `${i + 2} / ${d + 2}` }} />
              ))}
            </React.Fragment>
          ))}

          {blocks.map((block) => {
            const { prefix, label, faculty, color, isFull } = details[block.courseIndex];
            const codeText = `${label}${block.kind === 'lab' ? 'L' : ''}`;
            const facultyText = `${faculty[0]}${faculty.length > 1 ? ` +${faculty.length - 1}` : ''}`;
            const column = days.indexOf(block.day) + 2;
            return (
              <div
                key={`${block.courseIndex}-${block.day}-${block.kind}-${block.first}`}
                className={`min-w-0 overflow-hidden rounded-md flex flex-col items-center justify-center text-center leading-tight ${color.block}`}
                style={{
                  containerType: 'inline-size',
                  gridArea: `${block.first - firstRow + 2} / ${column} / ${block.last - firstRow + 3} / ${column + 1}`,
                  width: `${100 / block.lanes}%`,
                  marginLeft: `${(block.lane * 100) / block.lanes}%`,
                }}
                title={`${courses[block.courseIndex].courseCode}${block.kind === 'lab' ? ' lab' : ''} · ${faculty.join(', ')}${isFull ? ' · full' : ''}`}
              >
                {prefix && (
                  <span className="max-w-full truncate font-semibold leading-none opacity-80" style={fitText(prefix, 9)}>{prefix}</span>
                )}
                <span className="max-w-full truncate font-bold leading-tight" style={fitText(codeText, 13)}>{codeText}</span>
                <span className="max-w-full truncate font-medium leading-tight opacity-80" style={fitText(facultyText, 10)}>{facultyText}</span>
              </div>
            );
          })}
        </div>
      )}

      <ul className="mt-3 divide-y divide-gray-200 dark:divide-gray-700/70">
        {details.map(({ course, seats, isFull, color, rooms, faculty }) => (
          <li key={course.sectionId} className="flex items-center gap-2.5 py-2">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-[3px] ${color.dot}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="text-sm text-gray-700 dark:text-gray-300">
                <span className="font-semibold text-gray-900 dark:text-white">{course.courseCode}</span> · Sec {course.sectionName}
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400">
                {/* The blocks only have room for the first of several faculty */}
                {[faculty.length > 1 ? faculty.join(', ') : null, rooms || 'Room TBA'].filter(Boolean).join(' · ')}
              </div>
            </div>
            {showSeats && seats.seatsLeft !== null && (
              <span className={`shrink-0 text-right text-xs tabular-nums ${isFull ? 'font-bold text-red-600 dark:text-red-400' : 'text-gray-600 dark:text-gray-400'}`}>
                {isFull && 'Full · '}{seats.consumed}/{seats.capacity}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

export default PhoneWeekView;
