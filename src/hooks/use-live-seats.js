import { useEffect, useState } from 'react';
import { fetchLiveSeats } from '@/lib/api/courseFetcher';

const MERCURE_URL = 'https://mercure.eniamza.com/.well-known/mercure';
const FLUSH_MS = 2000;

/**
 * Live seat counts for the current semester: one uncached snapshot, then the
 * Mercure `seatstatus` stream (the same feed PrePreReg uses), batched every 2s so a
 * burst of seat changes is one re-render.
 *
 * @param {boolean} enabled Only the current semester has live seats.
 * @returns {Object<string, {capacity: number, consumedSeat: number}> | null}
 *   Keyed by String(sectionId); null until the snapshot lands or when disabled.
 */
export function useLiveSeats(enabled) {
  const [seats, setSeats] = useState(null);

  useEffect(() => {
    setSeats(null);
    if (!enabled) return undefined;

    let cancelled = false;
    let eventSource = null;
    const pending = {};

    fetchLiveSeats()
      .then((snapshot) => {
        if (!cancelled) setSeats(snapshot);
      })
      .catch((error) => console.error('Live seats unavailable:', error));

    if (typeof EventSource !== 'undefined') {
      const url = new URL(MERCURE_URL);
      url.searchParams.append('topic', 'seatstatus');
      eventSource = new EventSource(url);
      eventSource.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload?.seatStatus) Object.assign(pending, payload.seatStatus);
        } catch (error) {
          console.error('Error parsing Mercure seat update', error);
        }
      };
    }

    const flush = setInterval(() => {
      const ids = Object.keys(pending);
      if (!ids.length) return;
      const updates = { ...pending };
      ids.forEach((id) => delete pending[id]);
      setSeats((prev) => {
        // Updates before the snapshot have no capacity to pair with; the snapshot is newer anyway.
        if (!prev) return prev;
        let changed = false;
        const next = { ...prev };
        Object.entries(updates).forEach(([id, consumedSeat]) => {
          const current = next[id];
          if (!current || current.consumedSeat === consumedSeat) return;
          next[id] = { ...current, consumedSeat };
          changed = true;
        });
        return changed ? next : prev;
      });
    }, FLUSH_MS);

    return () => {
      cancelled = true;
      clearInterval(flush);
      eventSource?.close();
    };
  }, [enabled]);

  return seats;
}
