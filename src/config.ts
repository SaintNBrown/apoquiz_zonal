import type { Mode } from '../shared/types';

export const config = { appName: 'ApoQuiz', eventTitle: 'Zonal Bible Quiz' };
/** Round 1 is played offline; the system runs Rounds 2 to 4. */
export const ROUND_NAMES: Record<number, string> = { 2: 'Quick Fire', 3: 'Tile Blitz', 4: 'Ultimate Challenge' };
export const roundLabel = (r: number) => (r ? `Round ${r} · ${ROUND_NAMES[r]}` : '');
/** Wording that follows the session type: zone teams or individual participants. */
export const words = (mode?: Mode | null) =>
  mode === 'participants'
    ? { t: 'participant', ts: 'participants', T: 'Participant', Ts: 'Participants' }
    : { t: 'team', ts: 'teams', T: 'Team', Ts: 'Teams' };
