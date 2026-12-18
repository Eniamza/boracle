/**
 * Every tutorial and feature hint in the app. What a visitor has seen is logged under
 * one IndexedDB key (see lib/tutorials.js). To add one, give it an id here and pass it
 * to useTutorial; raise its version to show it again to people who saw the old one.
 */
export const TUTORIALS = {
  automateRoutine: { id: 'automate-routine', version: 1 },
  automateRoutineNudge: { id: 'automate-routine-nudge', version: 1 },
};
