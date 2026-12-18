'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { X } from 'lucide-react';
import { TUTORIALS } from '@/constants/tutorials';
import { useTutorial } from '@/hooks/use-tutorial';

export const AUTOMATE_ROUTINE_HREF = '/dashboard/automate-routine';

/** Shown to signed-in users until they open the tool or dismiss the message. */
export const useAutomateRoutineNudge = () => {
  const { status } = useSession();
  const pathname = usePathname();
  const { isNew: neverOpened } = useTutorial(TUTORIALS.automateRoutine);
  const { isNew: notDismissed, log } = useTutorial(TUTORIALS.automateRoutineNudge);

  return {
    show: status === 'authenticated' && neverOpened && notDismissed && pathname !== AUTOMATE_ROUTINE_HREF,
    dismiss: () => log({ outcome: 'dismissed' }),
  };
};

/** Neon outline that fills its positioned parent. */
export const GlowRing = () => <span className="glow-ring" aria-hidden="true" />;

const Bubble = ({ onDismiss, arrow, className = '', style }) => (
  <div
    role="status"
    style={style}
    className={`flex items-center rounded-lg bg-blue-600 text-white shadow-lg animate-in fade-in duration-300 ${className}`}
  >
    <span aria-hidden="true" className={`absolute h-2.5 w-2.5 rotate-45 bg-blue-600 ${arrow}`} />
    <a href={AUTOMATE_ROUTINE_HREF} className="py-2 pl-3 pr-1 text-sm font-medium whitespace-nowrap">
      Try the revamped automate routine
    </a>
    <button type="button" onClick={onDismiss} aria-label="Dismiss" className="p-2.5 opacity-80 hover:opacity-100">
      <X className="h-4 w-4" />
    </button>
  </div>
);

/** Message beside the sidebar entry. Portalled, because the sidebar clips its content. */
export const NudgeBeside = ({ anchorRef, onDismiss }) => {
  const [at, setAt] = useState(null);

  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return undefined;
    const place = () => {
      const box = anchor.getBoundingClientRect();
      // The sidebar's own list can scroll the entry out of view.
      const inView = box.top >= 0 && box.bottom <= window.innerHeight;
      setAt(inView ? { left: box.right + 18, top: box.top + box.height / 2 } : null);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(anchor);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchorRef]);

  return at && createPortal(
    <Bubble onDismiss={onDismiss} style={at} className="fixed z-[55] -translate-y-1/2" arrow="-left-1 top-1/2 -translate-y-1/2" />,
    document.body
  );
};

/** Phones keep the sidebar in a closed drawer, so the button that opens it glows too. */
export const SidebarTriggerNudge = ({ children }) => {
  const { show, dismiss } = useAutomateRoutineNudge();
  return (
    <div className="relative">
      {children}
      {show && (
        <div className="md:hidden">
          <GlowRing />
          <Bubble onDismiss={dismiss} className="absolute left-0 top-full mt-4" arrow="left-2 -top-1" />
        </div>
      )}
    </div>
  );
};
