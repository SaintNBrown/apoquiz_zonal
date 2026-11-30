export interface Zone { id: string; name: string; color: string }
export interface TeamInfo { id: string; zoneId: string; name: string; color: string; connected: boolean }
export interface Lobby { code: string; teams: TeamInfo[]; audience: number }

export type JoinPayload =
  | { role: 'team'; joinCode: string }
  | { role: 'moderator'; code: string; pin: string }
  | { role: 'screen'; code: string }
  | { role: 'audience'; code: string; fullName: string; zoneId: string; phone: string; dob: string };

export type JoinAck = { ok: true; lobby: Lobby; team?: TeamInfo } | { ok: false; error: string };
export type Ack = { ok: true } | { ok: false; error: string };

/** Round 1 was played offline. The system runs Rounds 2 to 4. */
export type RoundNo = 2 | 3 | 4;

export interface CreatedSession {
  code: string;
  pin: string;
  teams: { zoneId: string; name: string; joinCode: string; startPoints: number }[];
}

/** Round 2 = timed multiple choice, 3 = tile blitz (each tile holds a question), 4 = spoken answers. */
export interface Question {
  id: string;
  round: RoundNo;
  text: string;
  options: string[];
  correct: number; // index into options; -1 for spoken-answer questions
  answer: string; // spoken answer (round 4) or optional note
  points: number; // tile blitz points for this tile; 0 = use the round default
  active: boolean;
}

export interface Settings {
  round2: { count: number; seconds: number; maxPoints: number; minPercent: number };
  round3: { tiles: number; seconds: number; pointsPerTile: number };
  round4: { count: number; seconds: number; pointsPerCorrect: number };
  audience: { pointsPerCorrect: number; leaderboardSize: number };
}
export interface AdminData { zones: Zone[]; questions: Question[]; settings: Settings }

export type Phase = 'lobby' | 'intro' | 'spin' | 'pick' | 'question' | 'reveal' | 'select' | 'play' | 'between' | 'results' | 'final' | 'predict' | 'leaderboard';
export interface PublicQuestion { id: string; text: string; options: string[] }
export interface Standing { teamId: string; name: string; color: string; total: number; round: number; last: number }
export interface RevealInfo {
  correct: number;
  teams: { teamId: string; choice: number | null; correct: boolean; points: number }[];
  audience: { right: number; total: number };
}
export interface TileInfo { n: number; takenBy?: string; correct?: boolean }
export interface R4Info { teamId?: string; question?: string; remaining: number; correct: number; skipped: number; played: string[] }
export interface PredictBoard { votes: number; board: { teamId: string; points: number; counts: number[] }[] }
export interface LeaderRow { rank: number; name: string; zone: string; phone: string; points: number }
export interface GameState {
  predict?: PredictBoard;
  prediction?: { right: number; total: number };
  leaderboard?: LeaderRow[];
  phase: Phase;
  round: 0 | RoundNo;
  index: number;
  total: number;
  question?: PublicQuestion;
  endsAt: number;
  serverNow: number;
  seconds: number;
  answered: number;
  connectedTeams: number;
  reveal?: RevealInfo;
  standings: Standing[]; // by overall total
  roundStandings: Standing[]; // by points in the current round
  topAudience: { name: string; points: number }[];
  rules: { questions: number; seconds: number };
  done: number[];
  activeTeamId?: string;
  order?: string[];
  spinAt?: number;
  tiles?: TileInfo[];
  r4?: R4Info;
}
