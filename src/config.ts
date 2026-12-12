import type { Mode } from '../shared/types';

export const config = { appName: 'ApoQuiz', eventTitle: 'Zonal Bible Quiz' };
export const ROUND_NAMES: Record<number, string> = { 1: 'Quick Fire', 2: 'Rapid Fire', 3: 'Tile Blitz', 4: 'Ultimate Challenge', 5: 'Tie-breaker' };
export const roundLabel = (r: number) => (!r ? '' : r === 5 ? 'Tie-breaker' : `Round ${r} · ${ROUND_NAMES[r]}`);
export const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;
/** Wording that follows the session type: zone teams or individual participants. */
export const words = (mode?: Mode | null) =>
  mode === 'participants'
    ? { t: 'participant', ts: 'participants', T: 'Participant', Ts: 'Participants' }
    : { t: 'team', ts: 'teams', T: 'Team', Ts: 'Teams' };

/** "A", "A and B", "A, B and C". */
export const joinNames = (n: string[]) => (n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`);
