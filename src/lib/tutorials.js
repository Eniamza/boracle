import { getStaleCache, updateCache } from '@/lib/idb';

const LOG_KEY = 'tutorials';
const CHANGED = 'boracle:tutorials-changed';

/**
 * The tutorial log: { [tutorialId]: { version, firstSeenAt, ...details } }.
 * It lives on the device, so it works the same signed in or out.
 */
export const getTutorialLog = async () => (await getStaleCache(LOG_KEY)) || {};

/** Records that a tutorial was seen, merging in any details such as the outcome. */
export const logTutorial = async ({ id, version }, details = {}) => {
  await updateCache(
    LOG_KEY,
    (log) => {
      const entry = log?.[id]?.version === version ? log[id] : { version, firstSeenAt: new Date().toISOString() };
      return { ...log, [id]: { ...entry, ...details } };
    },
    Infinity
  );
  window.dispatchEvent(new Event(CHANGED));
};

export const onTutorialLogChange = (listener) => {
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
};
