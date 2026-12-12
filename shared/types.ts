/** A session is either zone based (teams are zones) or participant based (teams are individuals). */
export type Mode = 'zones' | 'participants';
export interface Zone { id: string; name: string; color: string }
export interface Participant { id: string; name: string; color: string }
export interface TeamInfo { id: string; zoneId: string; name: string; color: string; connected: boolean }
export interface Lobby { code: string; mode: Mode; teams: TeamInfo[]; audience: number }

export type JoinPayload =
  | { role: 'team'; joinCode: string; mode?: Mode }
  | { role: 'moderator'; code: string; pin: string }
  | { role: 'screen'; code: string }
  | { role: 'audience'; code: string; fullName: string; zoneId: string; phone: string; dob: string };

export type JoinAck = { ok: true; lobby: Lobby; team?: TeamInfo } | { ok: false; error: string; field?: string };
export type Ack = { ok: true } | { ok: false; error: string };

/** Round 1 was played offline. The system runs Rounds 2 to 4. */
export type RoundNo = 1 | 2 | 3 | 4;
/** 5 is the tie-breaker: extra questions the moderator can add after Round 2. */
export type QRound = RoundNo | 5;

export interface CreatedSession {
  code: string;
  pin: string;
  mode: Mode;
  teams: { refId: string; name: string; joinCode: string }[];
}

/** Round 2 = timed multiple choice, 3 = tile blitz (each tile holds a question), 4 = spoken answers. */
export interface Question {
  id: string;
  round: QRound;
  text: string;
  options: string[];
  correct: number; // index into options; -1 for spoken-answer questions
  answer: string; // spoken answer (round 4) or optional note
  points: number; // tile blitz points for this tile; 0 = use the round default
  active: boolean;
}

export interface Settings {
  round1: { count: number; seconds: number; maxPoints: number; minPercent: number };
  tiebreak: { seconds: number; maxPoints: number };
  round2: { count: number; seconds: number; maxPoints: number; minPercent: number };
  round3: { tiles: number; seconds: number; pointsPerTile: number };
  round4: { count: number; seconds: number; pointsPerCorrect: number };
  audience: { pointsPerCorrect: number; leaderboardSize: number };
}
export interface AdminData { zones: Zone[]; participants: Participant[]; questions: Question[]; settings: Settings }

export type Phase = 'lobby' | 'intro' | 'spin' | 'pick' | 'question' | 'reveal' | 'select' | 'play' | 'between' | 'results' | 'final' | 'predict' | 'leaderboard' | 'standings';
export interface PublicQuestion { id: string; text: string; options: string[] }
export interface Standing { teamId: string; name: string; color: string; total: number; tb: number; round: number; last: number }
/** Entries level on points, in the order they stand. */
export interface TieGroup { rank: number; teamIds: string[]; names: string[]; total: number }
export interface RevealInfo {
  correct: number;
  teams: { teamId: string; choice: number | null; correct: boolean; points: number }[];
  audience: { right: number; total: number };
}
export interface TileInfo { n: number; takenBy?: string; correct?: boolean }
export interface R4Info { teamId?: string; question?: string; remaining: number; correct: number; skipped: number; played: string[] }
export interface PredictBoard { votes: number; board: { teamId: string; points: number; counts: number[] }[] }
export interface LeaderRow { rank: number; name: string; zone: string; phone: string; points: number }
/** One row of the accumulated results: Round 1 (played offline) plus Rounds 2 to 4. */
export interface BreakdownRow { teamId: string; name: string; color: string; r1: number; r2: number; r3: number; r4: number; tb: number; total: number }
export interface SessionSummary { code: string; mode: Mode; status: 'active' | 'ended'; createdAt: number; endedAt?: number; round: number; phase: string; entries: number; connected: number; audience: number }
export interface SessionDetail extends SessionSummary {
  pin?: string;
  joinCodes?: { name: string; joinCode: string }[];
  results: BreakdownRow[];
  audienceRows: { name: string; zone: string; phone: string; points: number }[];
}
export interface GameState {
  mode: Mode;
  breakdown?: BreakdownRow[];
  predict?: PredictBoard;
  prediction?: { right: number; total: number };
  leaderboard?: LeaderRow[];
  phase: Phase;
  round: 0 | QRound;
  ties: TieGroup[];
  tiebreak?: { teamIds: string[]; unused: number };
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
