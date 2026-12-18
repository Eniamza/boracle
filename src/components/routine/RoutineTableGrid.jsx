'use client';
import React, { useState, useRef, useMemo } from 'react';
import { X, User } from 'lucide-react';
import CourseHoverTooltip from '@/components/ui/CourseHoverTooltip';
import { getRoutineTimings, REGULAR_TIMINGS } from '@/constants/routineTimings';
import { useIsMobile } from '@/hooks/use-mobile';
import MobileRoutineView from '@/components/routine/MobileRoutineView';
import { computeDailySpans, formatMinutes } from '@/lib/automate-routine/model';

// Trash cursor shown once a course has been hovered long enough to be removable
const TRASH_CURSOR = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 24 24' fill='none' stroke-linecap='round' stroke-linejoin='round'%3E%3Cg stroke='%23ffffff' stroke-width='4.5'%3E%3Cpath d='M3 6h18'/%3E%3Cpath d='M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2'/%3E%3Cpath d='M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6'/%3E%3Cpath d='M10 11v6'/%3E%3Cpath d='M14 11v6'/%3E%3C/g%3E%3Cg stroke='%23dc2626' stroke-width='2.25'%3E%3Cpath d='M3 6h18'/%3E%3Cpath d='M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2'/%3E%3Cpath d='M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6'/%3E%3Cpath d='M10 11v6'/%3E%3Cpath d='M14 11v6'/%3E%3C/g%3E%3C/svg%3E\") 14 14, pointer";

// How long a course has to be hovered before it turns into a remove target
const HOVER_REMOVE_DELAY = 200;

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Relative column widths for the compact grid, which always fits its container.
// Days without classes give up width to the days that have them.
const COMPACT_TIME_WEIGHT = 1;
const COMPACT_EMPTY_DAY_WEIGHT = 0.65;

const RoutineTableGrid = ({
  selectedCourses = [],
  onRemoveCourse = null,
  displayToast = null,
  showRemoveButtons = true,
  className = "",
  forceDesktop = false,
  mobileAction,
  // Fits any width without scrolling: sizes follow the grid's own container, not the viewport.
  compact = false,
  // Room numbers are dropped in compact grids unless asked for.
  showRooms = !compact,
  hoverRemove = false,
  previewCourses = [],
  showDailySpan = false,
  // Opt-in: booked/capacity in each cell's corner, and full sections drawn red.
  showSeats = false,
}) => {
  const routineRef = useRef(null);
  const [hoveredCourse, setHoveredCourse] = useState(null);
  const [hoveredCourseTitle, setHoveredCourseTitle] = useState(null);
  const [tooltipPosition, setTooltipPosition] = useState({ x: 0, y: 0, showLeft: false });
  const [pendingRemoveId, setPendingRemoveId] = useState(null);
  const hoverRemoveTimeoutRef = useRef(null);
  const isMobile = useIsMobile();

  const canHoverRemove = hoverRemove && !!onRemoveCourse;

  // Ghost sections drawn on top of the routine — where a course *would* land if
  // it were added. Anything already selected wins over its preview copy.
  const gridCourses = useMemo(() => {
    if (!previewCourses.length) return selectedCourses;
    const selectedIds = new Set(selectedCourses.map(c => c.sectionId));
    const ghosts = previewCourses
      .filter(c => c && !selectedIds.has(c.sectionId))
      .map(c => ({ ...c, isPreview: true }));
    return ghosts.length ? [...selectedCourses, ...ghosts] : selectedCourses;
  }, [selectedCourses, previewCourses]);

  const startHoverRemove = (course) => {
    clearTimeout(hoverRemoveTimeoutRef.current);
    hoverRemoveTimeoutRef.current = setTimeout(() => {
      setPendingRemoveId(course.sectionId);
    }, HOVER_REMOVE_DELAY);
  };

  const cancelHoverRemove = () => {
    clearTimeout(hoverRemoveTimeoutRef.current);
    hoverRemoveTimeoutRef.current = null;
    setPendingRemoveId(null);
  };

  React.useEffect(() => () => clearTimeout(hoverRemoveTimeoutRef.current), []);

  // Clear hovered course if it gets removed from selectedCourses
  React.useEffect(() => {
    if (hoveredCourse && !selectedCourses.find(c => c.sectionId === hoveredCourse.sectionId)) {
      setHoveredCourse(null);
      setHoveredCourseTitle(null);
    }
  }, [selectedCourses, hoveredCourse]);

  const timeSlots = getRoutineTimings();

  const days = DAYS;

  const dailySpans = useMemo(
    () => (showDailySpan ? computeDailySpans(selectedCourses) : {}),
    [showDailySpan, selectedCourses]
  );

  const compactColumns = useMemo(() => {
    if (!compact) return null;
    const busy = new Set();
    gridCourses.forEach((course) => {
      [...(course.sectionSchedule?.classSchedules || []), ...(course.labSchedules || [])]
        .forEach((schedule) => busy.add(schedule.day));
    });
    const weights = [
      COMPACT_TIME_WEIGHT,
      ...DAYS.map((day) => (busy.has(day.toUpperCase()) ? 1 : COMPACT_EMPTY_DAY_WEIGHT)),
    ];
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    return weights.map((weight) => `${(weight / total) * 100}%`);
  }, [compact, gridCourses]);

  // Parse time to minutes for comparison
  const timeToMinutes = (timeStr) => {
    const [time, period] = timeStr.split(' ');
    const [hours, minutes] = time.split(':').map(Number);
    let totalMinutes = hours * 60 + minutes;
    if (period === 'PM' && hours !== 12) totalMinutes += 12 * 60;
    if (period === 'AM' && hours === 12) totalMinutes -= 12 * 60;
    return totalMinutes;
  };

  // Format time from 24h to 12h
  const formatTime = (time) => {
    if (!time) return '';
    const [hours, minutes] = time.split(':');
    const hour = parseInt(hours);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const displayHour = hour % 12 || 12;
    return `${displayHour}:${minutes} ${ampm}`;
  };

  // Get courses for a specific time slot and day
  const getCoursesForSlot = (day, timeSlot) => {
    const [slotStart, slotEnd] = timeSlot.split('-');
    const slotStartMin = timeToMinutes(slotStart);
    const slotEndMin = timeToMinutes(slotEnd);

    return gridCourses.filter(course => {
      // Check class schedules
      const classMatch = course.sectionSchedule?.classSchedules?.some(schedule => {
        if (schedule.day !== day.toUpperCase()) return false;
        const scheduleStart = timeToMinutes(formatTime(schedule.startTime));
        const scheduleEnd = timeToMinutes(formatTime(schedule.endTime));
        // Check if the course time overlaps with the slot time
        return scheduleStart < slotEndMin && scheduleEnd > slotStartMin;
      });

      // Check lab schedules
      const labMatch = course.labSchedules?.some(schedule => {
        if (schedule.day !== day.toUpperCase()) return false;
        const scheduleStart = timeToMinutes(formatTime(schedule.startTime));
        const scheduleEnd = timeToMinutes(formatTime(schedule.endTime));
        // Check if the course time overlaps with the slot time
        return scheduleStart < slotEndMin && scheduleEnd > slotStartMin;
      });

      return classMatch || labMatch;
    });
  };

  // Check for time conflicts
  const hasConflict = (day, timeSlot) => {
    const courses = getCoursesForSlot(day, timeSlot);
    return courses.length > 1;
  };


  // Prevents flashing desktop view on mobile while measuring
  if (isMobile === undefined) {
    return null;
  }

  // Mobile: render day-view card layout
  if (isMobile && !forceDesktop) {
    return (
      <div className={`routine-cells w-full ${className}`}>
        <MobileRoutineView
          selectedCourses={selectedCourses}
          onRemoveCourse={onRemoveCourse}
          showRemoveButtons={showRemoveButtons}
          mobileAction={mobileAction}
        />
        {selectedCourses.length === 0 && (
          <div className="text-center py-12 text-gray-500 bg-white dark:bg-gray-900 rounded-lg">
            No courses selected. Add courses from the list to see them in your routine.
          </div>
        )}
      </div>
    );
  }

  // `routine-cells` lets a theme re-key the Lab (purple) and Conflict (red)
  // scales independently of the accent — see the .routine-cells block in globals.css.
  return (
    <div className={`routine-cells w-full ${className}`}>
      <div ref={routineRef} className={`bg-gray-50 dark:bg-gray-900 ${compact ? 'p-1 sm:p-2' : 'p-4'}`}>
        <div className={compact ? '@container' : undefined}>
        <table className={`w-full border-collapse ${compact ? 'table-fixed' : 'border border-gray-300 dark:border-gray-700'}`}>
          {compactColumns && (
            <colgroup>
              {compactColumns.map((width, i) => <col key={i} style={{ width }} />)}
            </colgroup>
          )}
          <thead>
            {showDailySpan && (
              <tr className="border-b border-gray-200 dark:border-gray-700/80 bg-[#6F3E1B]/5 dark:bg-[#D48B55]/10 text-[#6F3E1B] dark:text-[#D48B55]">
                <th
                  className={`border-r border-gray-300 dark:border-gray-700 ${
                    compact ? 'py-1' : 'py-2 px-4 text-xs w-44'
                  }`}
                  aria-label="Daily Span"
                />
                {days.map((day) => {
                  const span = dailySpans[day.toUpperCase()] || 0;
                  return (
                    <th
                      key={day}
                      className={`text-center font-semibold border-r border-gray-300 dark:border-gray-700 last:border-r-0 ${
                        compact ? 'py-1 px-0.5 text-[9px] @md:text-[10px] @2xl:text-[11px] leading-tight' : 'py-2 px-3 text-xs'
                      }`}
                    >
                      {span > 0 ? (
                        <span className={`inline-block py-0.5 rounded bg-[#6F3E1B]/10 dark:bg-[#D48B55]/15 tabular-nums ${compact ? 'px-0.5 @2xl:px-1.5' : 'px-1.5'}`}>
                          {formatMinutes(span)}
                        </span>
                      ) : (
                        <span className="text-gray-400 dark:text-gray-500 font-normal">&mdash;</span>
                      )}
                    </th>
                  );
                })}
              </tr>
            )}
            <tr className="border-b border-gray-300 dark:border-gray-700">
              <th className={`text-left font-medium text-gray-600 dark:text-gray-400 border-r border-gray-300 dark:border-gray-700 ${compact ? 'py-1.5 px-0.5 @2xl:px-2 text-[9px] @md:text-[11px] @2xl:text-xs' : 'py-4 px-4 text-base w-44'}`}>{compact ? 'Time' : 'Time/Day'}</th>
              {days.map(day => (
                <th key={day} className={`text-center font-medium text-gray-600 dark:text-gray-400 border-r border-gray-300 dark:border-gray-700 last:border-r-0 ${compact ? 'py-1.5 px-0 @md:px-0.5 text-[9px] tracking-tighter @md:tracking-normal @md:text-[11px] @2xl:text-xs' : 'py-4 px-3 text-base'}`}>
                  {compact ? (
                    <>
                      <span className="@3xl:hidden">{day.slice(0, 3)}</span>
                      <span className="hidden @3xl:inline">{day}</span>
                    </>
                  ) : day}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {timeSlots.map((timeSlot, index) => {
              const matchSlot = REGULAR_TIMINGS[index];
              return (
                <tr key={timeSlot} className={`border-b border-gray-300 dark:border-gray-700 ${compact ? 'last:border-b-0' : ''}`}>
                  <td className={`font-medium text-gray-600 dark:text-gray-400 whitespace-nowrap border-r border-gray-300 dark:border-gray-700 ${compact ? 'py-1.5 px-0.5 @2xl:px-2 text-[9px] @md:text-[10px] @2xl:text-[11px] leading-tight tabular-nums' : 'py-4 px-4 text-base'}`}>
                    {compact ? timeSlot.split('-').map((time) => {
                      const [clock, period] = time.trim().split(' ');
                      return (
                        <div key={time}>
                          {clock}<span className="hidden @md:inline"> {period}</span>
                        </div>
                      );
                    }) : timeSlot}
                  </td>
                  {days.map(day => {
                    const courses = getCoursesForSlot(day, matchSlot);
                    const conflict = hasConflict(day, matchSlot);

                    return (
                      <td key={`${day}-${timeSlot}`} className={`border-r border-gray-300 dark:border-gray-700 last:border-r-0 relative ${compact ? 'p-px @md:p-0.5 @2xl:p-1' : 'p-2'}`}>
                        {courses.length > 0 && (
                          <div className={`${compact ? 'min-h-[38px]' : 'min-h-[80px]'} ${conflict ? 'space-y-1' : ''}`}>
                            {courses.map(course => {
                              const isLab = course.labSchedules?.some(s => {
                                if (s.day !== day.toUpperCase()) return false;
                                const scheduleStart = timeToMinutes(formatTime(s.startTime));
                                const scheduleEnd = timeToMinutes(formatTime(s.endTime));
                                const slotStartMin = timeToMinutes(matchSlot.split('-')[0]);
                                const slotEndMin = timeToMinutes(matchSlot.split('-')[1]);
                                // Check if the lab time overlaps with the slot time
                                return scheduleStart < slotEndMin && scheduleEnd > slotStartMin;
                              });

                              const isPreview = !!course.isPreview;
                              const isPendingRemove = canHoverRemove && !isPreview && pendingRemoveId === course.sectionId;
                              const consumed = Number(course.consumedSeat);
                              const capacity = Number(course.capacity);
                              const hasSeats = showSeats && course.consumedSeat != null && course.capacity != null
                                && Number.isFinite(consumed) && Number.isFinite(capacity);
                              const isFull = hasSeats && consumed >= capacity;
                              const seatTitle = isFull ? 'Section is full' : `${capacity - consumed} seats left`;

                              return (
                                <div
                                  key={`${course.sectionId}${isPreview ? '-preview' : ''}`}
                                  style={isPendingRemove ? { cursor: TRASH_CURSOR } : undefined}
                                  onClick={isPendingRemove ? () => {
                                    cancelHoverRemove();
                                    onRemoveCourse(course);
                                  } : undefined}
                                  className={`${compact ? 'p-0.5 @md:p-1 @2xl:p-1.5' : 'p-2.5'} rounded-r-lg rounded-l-[4px] ${canHoverRemove ? '' : 'transition-all duration-200'} ${isPreview
                                    ? conflict
                                      ? 'bg-red-50/70 dark:bg-red-900/25 border-l-4 border-dashed border-red-500 text-red-900 dark:text-red-100 ring-1 ring-red-400/60 opacity-90'
                                      : 'bg-emerald-50/80 dark:bg-emerald-900/30 border-l-4 border-dashed border-emerald-500 text-emerald-900 dark:text-emerald-100 ring-1 ring-emerald-400/50 opacity-90'
                                    : isPendingRemove
                                    ? 'cell-glow-conflict bg-red-100 dark:bg-red-900/60 border-l-4 border-red-600 text-red-900 dark:text-red-50 ring-1 ring-red-500 shadow-[0_2px_10px_-3px_rgba(239,68,68,0.4)]'
                                    : conflict || isFull
                                      ? 'cell-glow-conflict bg-red-50/90 dark:bg-red-900/30 border-l-4 border-red-500 text-red-900 dark:text-red-100 shadow-[0_2px_10px_-3px_rgba(239,68,68,0.2)] hover:shadow-[0_4px_12px_-2px_rgba(239,68,68,0.3)]'
                                      : isLab
                                        ? 'cell-glow-lab bg-purple-50/90 dark:bg-purple-900/30 border-l-4 border-purple-500 text-purple-900 dark:text-purple-100 shadow-[0_2px_10px_-3px_rgba(168,85,247,0.2)] hover:shadow-[0_4px_12px_-2px_rgba(168,85,247,0.3)]'
                                        : 'routine-class cell-glow-class bg-blue-50/90 dark:bg-blue-900/30 border-l-4 border-blue-500 text-blue-900 dark:text-blue-100 shadow-[0_2px_10px_-3px_rgba(59,130,246,0.2)] hover:shadow-[0_4px_12px_-2px_rgba(59,130,246,0.3)]'
                                    } group relative flex flex-col justify-center ${compact ? 'min-h-[36px]' : 'min-h-[76px]'}`}
                                  onMouseEnter={(e) => {
                                    if (canHoverRemove && !isPreview) startHoverRemove(course);
                                    setHoveredCourse(course);
                                    setHoveredCourseTitle(`${course.courseCode}${isLab ? 'L' : ''}`);
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    const viewportWidth = window.innerWidth;
                                    const tooltipWidth = 384; // w-96 = 384px

                                    // Position tooltip on left if it would go outside viewport
                                    const shouldShowLeft = rect.right + tooltipWidth + 10 > viewportWidth;

                                    setTooltipPosition({
                                      x: shouldShowLeft ? rect.left - tooltipWidth - 10 : rect.right + 10,
                                      y: rect.top,
                                      showLeft: shouldShowLeft
                                    });
                                  }}
                                  onMouseLeave={() => {
                                    if (canHoverRemove && !isPreview) cancelHoverRemove();
                                    setHoveredCourse(null);
                                    setHoveredCourseTitle(null);
                                  }}
                                >
                                  <div className={`font-bold tracking-tight leading-tight flex items-center ${compact ? 'flex-wrap text-[9px] @md:text-[10px] @2xl:text-xs gap-x-1 gap-y-0.5' : 'text-sm gap-1.5'}`}>
                                    {compact ? (
                                      // <wbr> lets "CSE490BL" break after the letters when the column is too narrow
                                      <span className="min-w-0">
                                        {course.courseCode.match(/^[A-Za-z]*/)[0]}<wbr />{course.courseCode.replace(/^[A-Za-z]*/, '')}{isLab && 'L'}
                                      </span>
                                    ) : (
                                      <>{course.courseCode}{isLab && 'L'}</>
                                    )}
                                    <span className={`uppercase font-black rounded-sm bg-black/10 dark:bg-white/20 text-gray-900 dark:text-gray-100 shadow-sm ${compact ? 'max-w-full truncate text-[8px] @md:text-[9px] @2xl:text-[10px] px-0.5 @2xl:px-1' : 'text-xs px-1.5 py-0.5'}`}>{course.sectionName}</span>
                                  </div>

                                  {showRooms && (
                                  <div className={`font-bold flex flex-col gap-0.5 ${compact ? 'mt-0.5 text-[8px] @md:text-[10px] break-words' : 'text-xs mt-1.5'}`}>
                                    <div className="flex items-start gap-1">
                                      <svg className={`w-3 h-3 shrink-0 mt-0.5 ${compact ? 'hidden @2xl:block' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                      </svg>
                                      <div className="flex flex-col min-w-0">
                                        {(isLab ? course.labRoomName || course.labRoomNumber || 'TBA' : course.roomName || course.roomNumber || 'TBA').split(';').map((part, i) => (
                                          <div key={i} className="leading-tight">{part.trim()}</div>
                                        ))}
                                      </div>
                                    </div>
                                  </div>
                                  )}

                                  {compact && (course.faculties || hasSeats) && (
                                    // Seats share the faculty line, or wrap below it when they don't both fit
                                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1 font-medium leading-tight text-[8px] @md:text-[9px] @2xl:text-[10px]">
                                      {course.faculties && (
                                        <span className="opacity-70 min-w-0 max-w-full hidden @md:flex items-center gap-1">
                                          <User className="w-3 h-3 shrink-0 hidden @2xl:block" />
                                          <span className="truncate">{course.faculties}</span>
                                        </span>
                                      )}
                                      {hasSeats && (
                                        <span
                                          className={`ml-auto tabular-nums ${isFull ? 'font-bold text-red-700 dark:text-red-300' : 'opacity-70'}`}
                                          title={seatTitle}
                                        >
                                          {consumed}/{capacity}
                                        </span>
                                      )}
                                    </div>
                                  )}

                                  {!compact && course.faculties && (
                                    <div className={`opacity-70 mt-0.5 flex items-center gap-1 font-medium text-[11px] ${showSeats ? 'pr-9' : ''}`}>
                                      <svg className="w-3 h-3 opacity-70 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                                      </svg>
                                      <span className="truncate">{course.faculties}</span>
                                    </div>
                                  )}

                                  {!compact && hasSeats && (
                                    <span
                                      className={`absolute bottom-1 right-1.5 tabular-nums leading-none text-[10px] ${isFull ? 'font-bold text-red-700 dark:text-red-300' : 'font-medium opacity-70'}`}
                                      title={seatTitle}
                                    >
                                      {consumed}/{capacity}
                                    </span>
                                  )}

                                  {showRemoveButtons && onRemoveCourse && !isPreview && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onRemoveCourse(course);
                                      }}
                                      className="export-hide absolute top-1.5 right-1.5 p-1 bg-white/70 dark:bg-black/40 text-red-500 hover:bg-red-500 hover:text-white rounded-md opacity-60 group-hover:opacity-100 transition-all shadow-sm"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}

          </tbody>
        </table>
        </div>

        {/* Single global tooltip */}
        <CourseHoverTooltip course={hoveredCourse} position={tooltipPosition} courseTitle={hoveredCourseTitle} />

        {/* Color Legend - inside the export area so it's included in PNG */}
        {!compact && gridCourses.length > 0 && (
          <div className="mt-4 flex gap-4 text-sm">
            <div className="flex items-center gap-2">
              <div className="routine-class w-4 h-4 bg-blue-100 dark:bg-blue-900/50 border border-blue-400 dark:border-blue-600 rounded"></div>
              <span className="text-gray-600 dark:text-gray-400">Class</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 bg-purple-100 dark:bg-purple-900/50 border border-purple-400 dark:border-purple-600 rounded"></div>
              <span className="text-gray-600 dark:text-gray-400">Lab</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 bg-red-100 dark:bg-red-900/50 border border-red-400 dark:border-red-600 rounded"></div>
              <span className="text-gray-600 dark:text-gray-400">Conflict</span>
            </div>
          </div>
        )}

        {!compact && (
          <div className="mt-4 text-center text-sm text-gray-500">
            Made with ❤️ from https://boracle.app
          </div>
        )}
      </div>

      {
        gridCourses.length === 0 && (
          <div className="text-center py-12 text-gray-500">
            No courses selected. Add courses from the list to see them in your routine.
          </div>
        )
      }
    </div >
  );
};

export default RoutineTableGrid;
