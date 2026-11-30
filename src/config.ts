export const config = { appName: 'ApoQuiz', eventTitle: 'Zonal Bible Quiz' };
/** Round 1 is played offline; the system runs Rounds 2 to 4. */
export const ROUND_NAMES: Record<number, string> = { 2: 'Quick Fire', 3: 'Tile Blitz', 4: 'Ultimate Challenge' };
export const roundLabel = (r: number) => (r ? `Round ${r} · ${ROUND_NAMES[r]}` : '');
