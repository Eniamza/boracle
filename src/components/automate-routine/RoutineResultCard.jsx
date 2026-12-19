'use client';

import React, { useMemo } from 'react';
import { Download, Eye, Pin, PinOff, Save } from 'lucide-react';
import RoutineTableGrid from '@/components/routine/RoutineTableGrid';
import PhoneWeekView from '@/components/routine/PhoneWeekView';
import { useIsMobile } from '@/hooks/use-mobile';
import MetricExplainer from '@/components/automate-routine/MetricExplainer';
import { computeDailySpans, seatInfo } from '@/lib/automate-routine/model';

export const formatMinutes = (minutes) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
};

const Metric = ({ children, tone }) => (
  <span className={`text-sm ${tone || 'text-gray-700 dark:text-gray-300'}`}>{children}</span>
);

const Dot = () => <span className="text-xs text-gray-400 dark:text-gray-500">&middot;</span>;

/**
 * One generated routine, drawn with the same grid as the rest of the app
 * (RoutineView / PrePreReg use this component too), plus the metrics that explain
 * its rank. Handlers receive this card's routine so the parent can keep stable
 * callbacks and skip re-rendering 40 live grids on every keystroke.
 *
 * variant: 'result' in the results list; 'board' in the full-screen pinned view; and
 * 'sidebar' in the pinned sidebar, which leaves out the action buttons. The last two
 * scroll, and would clip the metric popovers, so their metrics are plain text.
 */
const RoutineResultCard = React.memo(({
  routine,
  courses,
  rank,
  showSeats = false,
  saving = false,
  variant = 'result',
  pinned = false,
  onTogglePin,
  onPreview,
  onAdopt,
  onSave,
}) => {
  // From the (live-seated) rows, not routine.seatsLeft, which is frozen at search time.
  const seats = useMemo(() => {
    const info = courses.map(seatInfo);
    return info.some((seat) => seat.seatsLeft === null) ? null : info.reduce((sum, seat) => sum + seat.seatsLeft, 0);
  }, [courses]);

  const isMobile = useIsMobile();
  const dailySpans = useMemo(() => computeDailySpans(courses), [courses]);

  return (
    <div className="min-w-0 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 sm:p-4">
      <div className="flex items-start gap-2">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        {rank != null && (
          <span className="text-sm font-semibold text-gray-900 dark:text-white tabular-nums">#{rank}</span>
        )}
        <Metric tone="text-blue-700 dark:text-blue-300 font-medium">
          {routine.days} {routine.days === 1 ? 'day' : 'days'} on campus
        </Metric>
        <Dot />
        <Metric>
          {variant === 'result' ? (
            <MetricExplainer
              type="span"
              label={formatMinutes(routine.spanMinutes)}
              value={routine.spanMinutes}
              dailySpans={dailySpans}
            />
          ) : formatMinutes(routine.spanMinutes)}{' '}
          span
        </Metric>
        <Dot />
        <Metric>
          {variant === 'result' ? (
            <MetricExplainer
              type="class"
              label={formatMinutes(routine.contactMinutes)}
              value={routine.contactMinutes}
              spanMinutes={routine.spanMinutes}
            />
          ) : formatMinutes(routine.contactMinutes)}{' '}
          of class
        </Metric>
        <Dot />
        <Metric>{routine.credits} cr</Metric>
        {showSeats && seats !== null && (
          <>
            <Dot />
            <Metric tone={seats === 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}>
              {seats} seats left
            </Metric>
          </>
        )}
      </div>
      {!isMobile && (
      <button
        type="button"
        onClick={() => onTogglePin(routine)}
        aria-label={pinned ? 'Unpin routine' : 'Pin routine'}
        title={pinned ? 'Unpin' : 'Pin'}
        className={`-mr-1.5 -mt-1.5 h-9 w-9 shrink-0 rounded-lg flex items-center justify-center transition-colors hover:bg-gray-100 dark:hover:bg-gray-800 ${
          pinned ? 'text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-100'
        }`}
      >
        {pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
      </button>
      )}
      </div>

      {isMobile ? (
        <div className="mt-3">
          <PhoneWeekView courses={courses} showSeats={showSeats} />
        </div>
      ) : (
        // Grids off screen skip layout, which keeps the pinned sidebar's slide smooth.
        <div className="mt-3 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden [content-visibility:auto] [contain-intrinsic-size:auto_400px]">
          <RoutineTableGrid selectedCourses={courses} compact showRemoveButtons={false} forceDesktop showDailySpan showSeats={showSeats} />
        </div>
      )}

      {variant !== 'sidebar' && (
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onPreview(routine, rank)}
          aria-label="Preview"
          className="px-3 py-2 rounded-lg text-sm font-medium bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100 border border-gray-200 dark:border-gray-700 flex items-center gap-1.5 transition-colors"
        >
          <Eye className="w-4 h-4" />
          <span className="hidden sm:inline">Preview</span>
        </button>
        <button
          type="button"
          onClick={() => onAdopt(routine)}
          aria-label="Load into PrePreReg"
          className="px-3 py-2 rounded-lg text-sm font-medium bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100 border border-gray-200 dark:border-gray-700 flex items-center gap-1.5 transition-colors"
        >
          <Download className="w-4 h-4" />
          <span className="hidden sm:inline">Load into PrePreReg</span>
        </button>
        <button
          type="button"
          onClick={() => onSave(routine)}
          disabled={saving}
          className="px-3 py-2 rounded-lg text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white flex flex-1 sm:flex-none items-center justify-center gap-1.5 transition-colors disabled:opacity-60 disabled:pointer-events-none"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save routine'}
        </button>
      </div>
      )}
    </div>
  );
});

RoutineResultCard.displayName = 'RoutineResultCard';

export default RoutineResultCard;
