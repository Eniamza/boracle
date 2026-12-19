'use client';

import React, { useContext, useEffect, useRef } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ChevronLeft, Maximize2, Pin, X } from 'lucide-react';
import RoutineResultCard from '@/components/automate-routine/RoutineResultCard';
import { SidebarContext } from '@/components/ui/sidebar';

const ICON_BUTTON =
  'h-9 w-9 shrink-0 rounded-lg flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors';

const Title = ({ count }) => (
  <>
    <Pin className="h-4 w-4 text-blue-600 dark:text-blue-400" />
    Pinned routines
    <span className="font-normal tabular-nums text-gray-500 dark:text-gray-400">{count}</span>
  </>
);

// Below this the sidebar has no room to dock (Tailwind's lg).
const canDock = () => window.matchMedia('(min-width: 1024px)').matches;

/**
 * Collapses the dashboard's left sidebar while the pinned one is docked, and puts it
 * back afterwards if it was open. The public page has no left sidebar.
 */
export const useCollapseLeftSidebar = (docked) => {
  const left = useRef(null);
  left.current = useContext(SidebarContext);
  useEffect(() => {
    if (!docked || !left.current?.open || !canDock()) return undefined;
    left.current.setOpen(false);
    return () => left.current.setOpen(true);
  }, [docked]);
};

/**
 * Pinned routines in one column, docked to the right edge; the page pads itself to
 * make room. Desktop only. The tab on its edge opens and collapses it, and is all
 * that's left when it is collapsed or the window is too narrow to dock it.
 *
 * @param {Array<{routine: object, courses: Array}>} pins
 * @param {object} cardProps Shared RoutineResultCard props (seats, handlers)
 */
export const PinnedSidebar = ({ pins, open, onOpenChange, onExpand, cardProps }) => (
  // Stays mounted while closed so it can slide both ways, timed like the left sidebar.
  <div
    className={`fixed right-0 top-16 bottom-0 z-40 w-[480px] translate-x-full transition-transform duration-200 ease-linear motion-reduce:transition-none ${open ? 'lg:translate-x-0' : ''}`}
  >
    {pins.length > 0 && (
      <button
        type="button"
        // With no room to dock the sidebar, the tab opens the large view instead.
        onClick={() => (canDock() ? onOpenChange(!open) : onExpand())}
        aria-label={`Pinned routines (${pins.length})`}
        aria-expanded={open}
        title={open ? 'Collapse pinned routines' : 'Show pinned routines'}
        className="absolute right-full top-1/4 flex items-center gap-0.5 rounded-l-xl border border-r-0 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 py-3 pl-1 pr-2 text-gray-700 dark:text-gray-200 shadow-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
      >
        <ChevronLeft className={`h-4 w-4 transition-transform duration-200 motion-reduce:transition-none ${open ? 'lg:rotate-180' : ''}`} />
        <span className="flex flex-col items-center gap-1.5">
          <Pin className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <span className="text-xs font-semibold tabular-nums">{pins.length}</span>
        </span>
      </button>
    )}

    <aside
      aria-label="Pinned routines"
      // Hidden once it has slid away, so nothing inside can be tabbed to.
      className={`flex h-full flex-col border-l border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 invisible transition-[visibility] duration-200 motion-reduce:transition-none ${open ? 'lg:visible' : ''}`}
    >
      <div className="flex items-center gap-1 border-b border-gray-200 dark:border-gray-800 py-2 pl-4 pr-2">
        <h2 className="flex flex-1 items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
          <Title count={pins.length} />
        </h2>
        <button type="button" onClick={onExpand} aria-label="View pinned routines full screen" title="Full screen" className={ICON_BUTTON}>
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-3">
        {pins.map(({ routine, courses }) => (
          <RoutineResultCard key={routine.signature} routine={routine} courses={courses} variant="sidebar" pinned {...cardProps} />
        ))}
      </div>
    </aside>
  </div>
);

/**
 * Every pinned routine at once, with the full set of actions.
 * Not a Radix modal: the preview opens on top of it and has to stay clickable.
 *
 * @param {() => boolean} onEscape Returns true when something above handled the key.
 */
export const PinnedBoard = ({ pins, open, onOpenChange, onEscape, savingKey, cardProps }) => {
  useEffect(() => {
    if (!open) return undefined;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previous;
    };
  }, [open]);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <DialogPrimitive.Portal>
        {/* Layers sit above the page header (z-50) and below the routine preview (z-60) */}
        <div className="fixed inset-0 z-[57] bg-black/50 backdrop-blur-sm animate-in fade-in duration-150" onClick={() => onOpenChange(false)} />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onInteractOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            if (onEscape()) event.preventDefault();
          }}
          className="fixed inset-6 z-[58] mx-auto flex max-w-[1600px] flex-col overflow-hidden rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 shadow-2xl focus:outline-none animate-in fade-in zoom-in-95 duration-150 lg:inset-x-12 lg:inset-y-10"
        >
          <div className="flex items-center border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-4 py-3 sm:px-6">
            <DialogPrimitive.Title className="flex flex-1 items-center gap-2 text-lg font-semibold text-gray-900 dark:text-white">
              <Title count={pins.length} />
            </DialogPrimitive.Title>
            <DialogPrimitive.Close aria-label="Close" title="Close" className={ICON_BUTTON}>
              <X className="h-5 w-5" />
            </DialogPrimitive.Close>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
            <div className="grid items-start gap-5 grid-cols-2">
              {pins.map(({ routine, courses }) => (
                <RoutineResultCard
                  key={routine.signature}
                  routine={routine}
                  courses={courses}
                  variant="board"
                  pinned
                  saving={savingKey === routine.signature}
                  {...cardProps}
                />
              ))}
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};
