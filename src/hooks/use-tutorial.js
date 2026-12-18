import { useCallback, useEffect, useState } from 'react';
import { getTutorialLog, logTutorial, onTutorialLogChange } from '@/lib/tutorials';

/**
 * @param {{id: string, version: number}} tutorial An entry from constants/tutorials.
 * @returns {{isNew: boolean, log: (details?: object) => Promise<void>}}
 *   isNew stays false until the log has been read, so nothing flashes for returning visitors.
 */
export function useTutorial(tutorial) {
  const [isNew, setIsNew] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const entry = (await getTutorialLog())[tutorial.id];
      if (!cancelled) setIsNew(!entry || entry.version < tutorial.version);
    };
    check();
    const unsubscribe = onTutorialLogChange(check);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [tutorial]);

  const log = useCallback((details) => logTutorial(tutorial, details), [tutorial]);

  return { isNew, log };
}
