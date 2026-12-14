import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { Server, type Socket } from 'socket.io';
import { archiveSession, cleanParticipants, cleanQuestions, cleanSettings, cleanZones, db, initDb, save, usingSupabase } from './db';
import { validateAudience } from '../shared/validate';
import type { Ack, BreakdownRow, CreatedSession, Mode, SessionDetail, SessionSummary, GameState, JoinAck, JoinPayload, Lobby, Phase, QRound, Question, RevealInfo, RoundNo, TeamInfo, TieGroup } from '../shared/types';

const ADMIN_KEY = process.env.ADMIN_KEY ?? 'admin';
if (!process.env.ADMIN_KEY) {
  if (process.env.NODE_ENV === 'production' || process.env.RENDER) {
    console.error('ADMIN_KEY is not set. Set it to a secret value in your host’s environment variables, then redeploy.');
    process.exit(1);
  }
  console.warn('Using the default admin key "admin". Set ADMIN_KEY before putting this online.');
}
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rand = (n: number) => Array.from({ length: n }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
const digits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
const shuffle = <T,>(a: T[]) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };

interface Team extends TeamInfo { joinCode: string; sockets: Set<string>; total: number; start: number; tb: number }
interface Aud { fullName: string; zoneId: string; phone: string; dob: string; sockets: Set<string>; points: number }
interface Tile { n: number; q: Question; takenBy?: string; correct?: boolean }
interface Game {
  predictions: Map<string, string[]>;
  tbIds: string[]; round: 0 | QRound; phase: Phase; i: number; endsAt: number; seconds: number; timer?: NodeJS.Timeout;
  qs: Question[]; teamAns: Map<string, { choice: number; at: number }>; audAns: Map<string, number>;
  reveal?: RevealInfo; last: Map<string, number>; roundPts: Map<string, number>;
  order: string[]; spinAt: number; turn: number; tiles: Tile[]; picked: number;
  r4Team?: string; r4Queue: Question[]; r4Correct: number; r4Skipped: number; r4Played: string[];
  done: number[];
}
interface Session { tbUsed: Set<string>; mode: Mode; createdAt: number; reactBuf: string[]; reactTimer?: NodeJS.Timeout; emitTimer?: NodeJS.Timeout; code: string; pin: string; teams: Team[]; audience: Map<string, Aud>; game: Game; roundLog: Map<number, Map<string, number>> }

const who = (s: Session) => (s.mode === 'participants' ? 'participant' : 'team');
const newGame = (done: number[] = []): Game => ({
  tbIds: [],
  predictions: new Map(),
  round: 0, phase: 'lobby', i: -1, endsAt: 0, seconds: 0, qs: [], teamAns: new Map(), audAns: new Map(), last: new Map(), roundPts: new Map(),
  order: [], spinAt: 0, turn: 0, tiles: [], picked: 0, r4Queue: [], r4Correct: 0, r4Skipped: 0, r4Played: [], done,
});
const sessions = new Map<string, Session>();
const room = (code: string) => `s:${code}`;
const modRoom = (code: string) => `s:${code}:mod`;
const screenRoom = (code: string) => `s:${code}:screen`;
const EMOJI = ['👏', '🔥', '❤️', '😂', '🚀', '⭐', '💯', '😮', '🙏'];

const lobbyOf = (s: Session): Lobby => ({
  code: s.code, mode: s.mode,
  audience: [...s.audience.values()].filter((a) => a.sockets.size > 0).length,
  teams: s.teams.map((t) => ({ id: t.id, zoneId: t.zoneId, name: t.name, color: t.color, connected: t.sockets.size > 0 })),
});
const findByJoinCode = (joinCode: string) => {
  for (const s of sessions.values()) {
    const team = s.teams.find((t) => t.joinCode === joinCode);
    if (team) return { s, team };
  }
};

const activeTeam = (g: Game) => (g.order.length ? g.order[g.turn % g.order.length] : undefined);
/** Rounds 1 and 2 are timed multiple choice, and so is the tie-breaker (5). */
const isMcq = (r: number) => r === 1 || r === 5;
const curQ = (g: Game): Question | undefined =>
  isMcq(g.round) ? g.qs[g.i] : g.round === 2 ? g.tiles[g.picked - 1]?.q : g.round === 3 ? g.r4Queue[0] : undefined;
const avail = (r: number) => db.questions.filter((q) => q.round === r && q.active).length;

function rulesFor(r: number) {
  const st = db.settings;
  if (r === 2) return { questions: Math.min(st.round2.tiles, avail(2)), seconds: st.round2.seconds };
  if (r === 3) return { questions: Math.min(st.round3.count, avail(3)), seconds: st.round3.seconds };
  if (r === 5) return { questions: 1, seconds: st.tiebreak.seconds };
  return { questions: Math.min(st.round1.count, avail(1)), seconds: st.round1.seconds };
}

/** Groups of entries level on total points and tie-break points, from the top down. */
function tiesOf(rows: { teamId: string; name: string; total: number; tb: number }[]): TieGroup[] {
  const sorted = [...rows].sort((a, b) => b.total - a.total || b.tb - a.tb);
  const out: TieGroup[] = [];
  sorted.forEach((r, i) => {
    const prev = sorted[i - 1];
    if (prev && prev.total === r.total && prev.tb === r.tb) out[out.length - 1].teamIds.push(r.teamId), out[out.length - 1].names.push(r.name);
    else out.push({ rank: i + 1, teamIds: [r.teamId], names: [r.name], total: r.total });
  });
  return out.filter((g) => g.teamIds.length > 1);
}
const unusedTb = (s: Session) => db.questions.filter((q) => q.round === 5 && q.active && !s.tbUsed.has(q.id)).length;

function breakdownOf(s: Session): BreakdownRow[] {
  const r = (n: number, id: string) => s.roundLog.get(n)?.get(id) ?? 0;
  return s.teams
    .map((t) => ({ teamId: t.id, name: t.name, color: t.color, r1: r(1, t.id), r2: r(2, t.id), r3: r(3, t.id), tb: t.tb, total: t.total }))
    .sort((a, b) => b.total - a.total || b.tb - a.tb);
}

function summaryOf(s: Session): SessionSummary {
  return {
    code: s.code, mode: s.mode, status: 'active', createdAt: s.createdAt, round: s.game.round, phase: s.game.phase,
    entries: s.teams.length, connected: s.teams.filter((t) => t.sockets.size > 0).length,
    audience: [...s.audience.values()].filter((a) => a.sockets.size > 0).length,
  };
}

function detailOf(s: Session, includePrivate: boolean): SessionDetail {
  return {
    ...summaryOf(s),
    ...(includePrivate ? { pin: s.pin, joinCodes: s.teams.map((t) => ({ name: t.name, joinCode: t.joinCode })) } : {}),
    results: breakdownOf(s),
    audienceRows: [...s.audience.values()].sort((a, b) => b.points - a.points)
      .map((a) => ({ name: a.fullName, zone: s.mode === 'zones' ? db.zones.find((z) => z.id === a.zoneId)?.name ?? '' : '', phone: a.phone, points: a.points })),
  };
}

function stateOf(s: Session): GameState {
  const g = s.game;
  const q = curQ(g);
  const n = s.teams.length;
  const preds = [...g.predictions.values()];
  const predict = g.phase === 'predict' ? {
    votes: preds.length,
    board: s.teams.map((t) => {
      const counts: number[] = Array(n).fill(0);
      let points = 0;
      for (const r of preds) { const i = r.indexOf(t.id); if (i >= 0) { counts[i]++; points += n - i; } }
      return { teamId: t.id, points, counts };
    }).sort((a, b) => b.points - a.points),
  } : undefined;
  const rows = s.teams.map((t) => ({ teamId: t.id, name: t.name, color: t.color, total: t.total, tb: t.tb, round: g.roundPts.get(t.id) ?? 0, last: g.last.get(t.id) ?? 0 }));
  const topRound = Math.max(0, ...rows.map((r) => r.round));
  const winners = rows.filter((r) => r.round === topRound).map((r) => r.teamId);
  const leaderboard = g.phase === 'leaderboard' ? (() => {
    const list = [...s.audience.values()].filter((a) => a.points > 0).sort((a, b) => b.points - a.points).slice(0, db.settings.audience.leaderboardSize);
    let rank = 0;
    return list.map((a, i) => {
      if (i === 0 || a.points !== list[i - 1].points) rank = i + 1;
      return { rank, name: a.fullName, zone: db.zones.find((z) => z.id === a.zoneId)?.name ?? '', phone: a.phone.slice(-4), points: a.points };
    });
  })() : undefined;
  return {
    predict, leaderboard, mode: s.mode,
    breakdown: g.phase === 'standings' || g.phase === 'final' ? breakdownOf(s) : undefined,
    prediction: g.phase === 'results' || g.phase === 'leaderboard' ? { right: preds.filter((r) => winners.includes(r[0])).length, total: preds.length } : undefined,
    phase: g.phase, round: g.round,
    index: isMcq(g.round) ? g.i : g.round === 2 ? g.turn : g.r4Played.length,
    total: isMcq(g.round) ? g.qs.length : g.round === 2 ? g.tiles.length : g.round === 3 ? s.teams.length : 0,
    question: q && (g.phase === 'question' || g.phase === 'reveal') ? { id: q.id, text: q.text, options: q.options } : undefined,
    endsAt: g.endsAt, serverNow: Date.now(), seconds: g.seconds, answered: g.teamAns.size,
    connectedTeams: s.teams.filter((t) => t.sockets.size > 0 && (g.round !== 5 || g.tbIds.includes(t.id))).length,
    ties: tiesOf(rows),
    tiebreak: g.round === 5 ? { teamIds: g.tbIds, unused: unusedTb(s) } : { teamIds: [], unused: unusedTb(s) },
    reveal: g.phase === 'reveal' ? g.reveal : undefined,
    standings: [...rows].sort((a, b) => b.total - a.total || b.tb - a.tb),
    roundStandings: [...rows].sort((a, b) => b.round - a.round || b.total - a.total || b.tb - a.tb),
    topAudience: [...s.audience.values()].filter((a) => a.points > 0).sort((a, b) => b.points - a.points).slice(0, 5).map((a) => ({ name: a.fullName, points: a.points })),
    rules: rulesFor(g.round || 1), done: g.done,
    activeTeamId: g.round === 2 ? activeTeam(g) : g.round === 3 ? g.r4Team : undefined,
    order: g.round === 2 ? g.order : undefined, spinAt: g.round === 2 ? g.spinAt : undefined,
    tiles: g.round === 2 ? g.tiles.map((t) => ({ n: t.n, takenBy: t.takenBy, correct: t.correct })) : undefined,
    r4: g.round === 3 ? { teamId: g.r4Team, question: g.phase === 'play' ? g.r4Queue[0]?.text : undefined, remaining: g.r4Queue.length, correct: g.r4Correct, skipped: g.r4Skipped, played: g.r4Played } : undefined,
  };
}

const ORIGIN = process.env.ALLOWED_ORIGIN ?? '*'; // set to your website address, for example https://apoquiz-zonal.netlify.app
const app = express();
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', ORIGIN);
  res.setHeader('Access-Control-Allow-Headers', 'content-type, x-admin-key');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  if (req.method === 'OPTIONS') return void res.sendStatus(204);
  next();
});
/** Saves to the database. If that fails the caller undoes its change, so what you see always matches what is stored. */
async function persist(res: Response): Promise<boolean> {
  try { await save(); return true; } catch (e) {
    console.error('Save failed:', e);
    res.status(500).json({ error: 'Your change could not be saved to the database, so it was not applied. Check the server’s Supabase settings and try again.' });
    return false;
  }
}
app.get('/healthz', (_req, res) => res.send('ok'));
app.use(express.json());
const admin = (req: Request, res: Response, next: NextFunction) =>
  req.header('x-admin-key') === ADMIN_KEY ? next() : res.status(401).json({ error: 'Wrong admin key.' });

app.get('/api/zones', (_req, res) => res.json(db.zones));
app.get('/api/admin/data', admin, (_req, res) => res.json({ zones: db.zones, participants: db.participants, questions: db.questions, settings: db.settings, storage: usingSupabase ? 'supabase' : 'file' }));
app.put('/api/admin/zones', admin, async (req, res) => {
  const r = cleanZones(req.body);
  if (typeof r === 'string') return res.status(400).json({ error: r });
  const prev = db.zones; db.zones = r;
  if (!(await persist(res))) { db.zones = prev; return; }
  res.json(r);
});
app.put('/api/admin/questions', admin, async (req, res) => {
  const r = cleanQuestions(req.body);
  if (typeof r === 'string') return res.status(400).json({ error: r });
  const prev = db.questions; db.questions = r;
  if (!(await persist(res))) { db.questions = prev; return; }
  res.json(r);
});
app.put('/api/admin/settings', admin, async (req, res) => {
  const r = cleanSettings(req.body);
  if (typeof r === 'string') return res.status(400).json({ error: r });
  const prev = db.settings; db.settings = r;
  if (!(await persist(res))) { db.settings = prev; return; }
  res.json(r);
});
app.put('/api/admin/participants', admin, async (req, res) => {
  const r = cleanParticipants(req.body);
  if (typeof r === 'string') return res.status(400).json({ error: r });
  const prev = db.participants; db.participants = r;
  if (!(await persist(res))) { db.participants = prev; return; }
  res.json(r);
});
app.post('/api/sessions', admin, (req, res) => {
  const mode: Mode = req.body?.mode === 'participants' ? 'participants' : 'zones';
  const picks: { refId: string }[] = Array.isArray(req.body?.teams) ? req.body.teams : [];
  const source: { id: string; name: string; color: string }[] = mode === 'zones' ? db.zones : db.participants;
  const chosen = picks.map((p) => ({ z: source.find((z) => z.id === p.refId), start: 0 })).filter((x) => x.z);
  if (chosen.length < 2) return res.status(400).json({ error: mode === 'zones' ? 'Pick at least two zones.' : 'Pick at least two participants.' });
  let code = rand(6);
  while (sessions.has(code)) code = rand(6);
  const session: Session = {
    code, mode, tbUsed: new Set(), createdAt: Date.now(), pin: digits(4), audience: new Map(), game: newGame(), roundLog: new Map(), reactBuf: [],
    teams: chosen.map(({ z, start }) => ({ id: `${code}-${z!.id}`, zoneId: mode === 'zones' ? z!.id : '', name: z!.name, color: z!.color, connected: false, joinCode: rand(8), sockets: new Set(), total: start, start, tb: 0 })),
  };
  sessions.set(code, session);
  const body: CreatedSession = { code, pin: session.pin, mode, teams: chosen.map(({ z, start }, i) => ({ refId: z!.id, name: z!.name, joinCode: session.teams[i].joinCode })) };
  res.json(body);
});

// Public: lets the audience form know whether a session is zone based or participant based.
app.get('/api/session/:code', (req, res) => {
  const s = sessions.get(String(req.params.code).toUpperCase());
  return s ? res.json({ mode: s.mode }) : res.status(404).json({ error: 'Session code not found. Check the code on the big screen.' });
});

app.get('/api/admin/sessions', admin, (_req, res) => {
  const active = [...sessions.values()].map(summaryOf);
  const ended = db.archive.map(({ results: _r, audienceRows: _a, pin: _p, joinCodes: _j, ...sum }) => sum);
  res.json([...active, ...ended].sort((a, b) => b.createdAt - a.createdAt));
});
app.get('/api/admin/sessions/:code', admin, (req, res) => {
  const code = String(req.params.code).toUpperCase();
  const live = sessions.get(code);
  if (live) return res.json(detailOf(live, true));
  const old = db.archive.find((d) => d.code === code);
  return old ? res.json(old) : res.status(404).json({ error: 'Session not found.' });
});
app.delete('/api/admin/sessions/:code', admin, async (req, res) => {
  const s = sessions.get(String(req.params.code).toUpperCase());
  if (!s) return res.status(404).json({ error: 'That session is not active. It may already have ended.' });
  const detail: SessionDetail = { ...detailOf(s, false), status: 'ended', endedAt: Date.now() };
  try { await archiveSession(detail); } catch (e) { // final results stay available in Admin, so don't end the session unless they were saved
    console.error('Archive failed:', e);
    return res.status(500).json({ error: 'The final results could not be saved to the database, so the session was NOT ended. Try again.' });
  }
  clearTimeout(s.game.timer);
  io.to(room(s.code)).emit('ended');
  setTimeout(() => io.in(room(s.code)).disconnectSockets(true), 400);
  sessions.delete(s.code);
  res.json(detail);
});

// In production the same server hosts the built site (npm run build, then npm start).
const dist = path.resolve('dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res, next) => (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/socket.io') ? res.sendFile(path.join(dist, 'index.html')) : next()));
}

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: ORIGIN === '*' ? true : ORIGIN } });
const broadcast = (s: Session) => io.to(room(s.code)).emit('lobby', lobbyOf(s));

function emitGame(s: Session) {
  const g = s.game;
  io.to(room(s.code)).emit('game', stateOf(s));
  const q = curQ(g);
  const hint = g.phase === 'play' ? q?.answer ?? null : q && (g.phase === 'question' || g.phase === 'reveal') ? q.options[q.correct] : null;
  io.to(modRoom(s.code)).emit('modinfo', { correct: hint ?? null });
}

function scheduleGame(s: Session) {
  if (s.emitTimer) return;
  s.emitTimer = setTimeout(() => { s.emitTimer = undefined; emitGame(s); }, 700);
}

function award(s: Session, teamId: string, pts: number) {
  const g = s.game;
  const t = s.teams.find((x) => x.id === teamId);
  if (!t) return;
  t.total += pts;
  g.roundPts.set(teamId, (g.roundPts.get(teamId) ?? 0) + pts);
  g.last.set(teamId, pts);
}

function toResults(s: Session) {
  const g = s.game;
  clearTimeout(g.timer);
  g.phase = 'results';
  if (g.round && g.round !== 5 && !g.done.includes(g.round)) g.done.push(g.round);
  emitGame(s);
}

function startRound(s: Session, r: RoundNo): string | null {
  const st = db.settings;
  const pool = db.questions.filter((q) => q.round === r && q.active);
  if (!pool.length) return `Add active Round ${r} questions in Admin first.`;
  clearTimeout(s.game.timer);
  const prev = s.roundLog.get(r); // replaying a round replaces its earlier points
  if (prev) for (const [id, p] of prev) { const t = s.teams.find((x) => x.id === id); if (t) t.total -= p; }
  const g = newGame(s.game.done);
  g.round = r; g.phase = 'intro';
  if (r === 1) { g.qs = pool.slice(0, st.round1.count); g.seconds = st.round1.seconds; }
  if (r === 2) { g.tiles = shuffle(pool.slice(0, st.round2.tiles)).map((q, k) => ({ n: k + 1, q })); g.seconds = st.round2.seconds; }
  if (r === 3) g.seconds = st.round3.seconds;
  s.roundLog.set(r, g.roundPts);
  s.game = g;
  emitGame(s);
  return null;
}

function startQuestion(s: Session) {
  const g = s.game;
  clearTimeout(g.timer);
  g.phase = 'question';
  g.endsAt = Date.now() + g.seconds * 1000;
  g.teamAns.clear(); g.audAns.clear(); g.reveal = undefined; g.last.clear();
  g.timer = setTimeout(() => reveal(s), g.seconds * 1000 + 300);
}

function nextQ(s: Session) {
  const g = s.game;
  g.i++;
  if (g.i >= g.qs.length) return toResults(s);
  startQuestion(s);
  emitGame(s);
}

function reveal(s: Session) {
  const g = s.game;
  const q = curQ(g);
  if (g.phase !== 'question' || !q) return;
  clearTimeout(g.timer);
  const st = db.settings;
  let teams: RevealInfo['teams'];
  if (g.round === 2) {
    const id = activeTeam(g)!;
    const a = g.teamAns.get(id);
    const ok = !!a && a.choice === q.correct;
    const points = ok ? q.points || st.round2.pointsPerTile : 0;
    award(s, id, points);
    g.tiles[g.picked - 1].correct = ok;
    teams = [{ teamId: id, choice: a ? a.choice : null, correct: ok, points }];
  } else if (g.round === 5) {
    // Tie-break points never change the totals. They only order entries that are level on points.
    teams = g.tbIds.map((id) => {
      const a = g.teamAns.get(id);
      const ok = !!a && a.choice === q.correct;
      const frac = a ? Math.min(1, Math.max(0, g.endsAt - a.at) / (g.seconds * 1000)) : 0;
      const points = ok ? Math.max(1, Math.round(st.tiebreak.maxPoints * frac)) : 0;
      const t = s.teams.find((x) => x.id === id);
      if (t) t.tb += points;
      g.roundPts.set(id, (g.roundPts.get(id) ?? 0) + points);
      g.last.set(id, points);
      return { teamId: id, choice: a ? a.choice : null, correct: ok, points };
    });
  } else {
    const cfg = st.round1;
    const min = cfg.minPercent / 100;
    teams = s.teams.map((t) => {
      const a = g.teamAns.get(t.id);
      const ok = !!a && a.choice === q.correct;
      const frac = a ? Math.min(1, Math.max(0, g.endsAt - a.at) / (g.seconds * 1000)) : 0;
      const points = ok ? Math.round(cfg.maxPoints * (min + (1 - min) * frac)) : 0;
      award(s, t.id, points);
      return { teamId: t.id, choice: a ? a.choice : null, correct: ok, points };
    });
  }
  let right = 0;
  for (const [key, choice] of g.audAns) {
    if (choice !== q.correct) continue;
    right++;
    const a = s.audience.get(key);
    if (a) a.points += st.audience.pointsPerCorrect;
  }
  g.reveal = { correct: q.correct, teams, audience: { right, total: g.audAns.size } };
  g.phase = 'reveal';
  emitGame(s);
  for (const a of s.audience.values()) for (const id of a.sockets) io.to(id).emit('me', { points: a.points });
}

/** The moderator adds one extra question for a group that is level (key = their rank) or for everyone ('all'). */
function startTiebreak(s: Session, key: string): string | null {
  const g = s.game;
  const rows = s.teams.map((t) => ({ teamId: t.id, name: t.name, total: t.total, tb: t.tb }));
  const group = key === 'all' ? { teamIds: s.teams.map((t) => t.id) } : tiesOf(rows).find((x) => String(x.rank) === key);
  if (!group) return `Those ${who(s)}s are no longer level. Check the standings.`;
  const q = db.questions.find((x) => x.round === 5 && x.active && !s.tbUsed.has(x.id));
  if (!q) return 'There are no unused tie-breaking questions left. Add more in Admin, under Questions, Tie-break.';
  s.tbUsed.add(q.id);
  clearTimeout(g.timer);
  const ng = newGame(g.done);
  Object.assign(ng, { round: 5 as const, phase: 'intro' as Phase, qs: [q], seconds: db.settings.tiebreak.seconds, tbIds: group.teamIds });
  s.game = ng;
  emitGame(s);
  return null;
}

function pickTile(s: Session, n: number): string | null {
  const g = s.game;
  const tile = g.tiles[n - 1];
  if (g.round !== 2 || g.phase !== 'pick' || !tile) return 'That tile isn’t available.';
  if (tile.takenBy) return 'That tile has already been played.';
  tile.takenBy = activeTeam(g);
  g.picked = n;
  startQuestion(s);
  emitGame(s);
  return null;
}

function r4Start(s: Session, teamId: string): string | null {
  const g = s.game;
  if (g.round !== 3 || g.phase !== 'select') return 'Not available right now.';
  if (!s.teams.some((t) => t.id === teamId)) return `Unknown ${who(s)}.`;
  if (g.r4Played.includes(teamId)) return `That ${who(s)} has already played.`;
  const pool = db.questions.filter((q) => q.round === 3 && q.active);
  const n = db.settings.round3.count;
  let slice = pool.slice(g.r4Played.length * n, g.r4Played.length * n + n);
  if (slice.length < n) slice = shuffle(pool).slice(0, n); // not enough fresh questions for every team
  clearTimeout(g.timer);
  Object.assign(g, { r4Team: teamId, r4Queue: slice, r4Correct: 0, r4Skipped: 0, phase: 'play' as Phase, endsAt: Date.now() + g.seconds * 1000 });
  g.timer = setTimeout(() => r4End(s), g.seconds * 1000 + 300);
  emitGame(s);
  return null;
}

function r4End(s: Session) {
  const g = s.game;
  if (g.phase !== 'play') return;
  clearTimeout(g.timer);
  if (g.r4Team) g.r4Played.push(g.r4Team);
  g.phase = 'between';
  emitGame(s);
}

function advance(s: Session): string | null {
  const g = s.game;
  if (g.phase === 'intro') {
    if (isMcq(g.round)) nextQ(s);
    else { g.phase = g.round === 2 ? 'spin' : 'select'; emitGame(s); }
    return null;
  }
  if (g.phase === 'leaderboard' || g.phase === 'standings') { g.phase = 'results'; emitGame(s); return null; }
  if (g.phase === 'spin') {
    if (!g.order.length) return `Draw the ${who(s)} order first.`;
    g.turn = 0; g.phase = 'pick'; emitGame(s);
    return null;
  }
  if (g.phase === 'reveal') {
    if (isMcq(g.round)) return nextQ(s), null;
    g.turn++;
    if (g.turn >= g.tiles.length) toResults(s);
    else { g.phase = 'pick'; emitGame(s); }
    return null;
  }
  if (g.phase === 'between') {
    if (g.r4Played.length >= s.teams.length) toResults(s);
    else { g.phase = 'select'; emitGame(s); }
    return null;
  }
  return 'That action isn’t available right now.';
}

io.on('connection', (socket: Socket) => {
  let bound: { s: Session; role: JoinPayload['role']; team?: Team; audKey?: string } | null = null;

  socket.on('join', (p: JoinPayload, ack: (a: JoinAck) => void) => {
    const fail = (error: string, field?: string) => ack({ ok: false, error, field });
    if (!p || typeof p !== 'object') return fail('Invalid request.');

    if (p.role === 'team') {
      const raw = String(p.joinCode ?? '').trim().toUpperCase();
      if (raw.length !== 8) return fail(raw ? `The code has 8 characters. You entered ${raw.length}.` : 'Enter the 8-character code you were given.', 'joinCode');
      const hit = findByJoinCode(raw);
      if (!hit) return fail('That code doesn’t match any session. Check the code with your organiser and try again.', 'joinCode');
      if (p.mode && p.mode !== hit.s.mode)
        return fail(`That code belongs to a ${hit.s.mode === 'zones' ? 'zone team' : 'participant'} session. Go back and choose “${hit.s.mode === 'zones' ? 'As a zone team' : 'As a participant'}” instead.`, 'joinCode');
      hit.team.sockets.add(socket.id);
      bound = { s: hit.s, role: 'team', team: hit.team };
      socket.join(room(hit.s.code));
      broadcast(hit.s);
      const { id, zoneId, name, color } = hit.team;
      ack({ ok: true, lobby: lobbyOf(hit.s), team: { id, zoneId, name, color, connected: true } });
      return void socket.emit('game', stateOf(hit.s));
    }

    const rawCode = String((p as { code?: string }).code ?? '').trim().toUpperCase();
    if (rawCode.length !== 6) return fail(rawCode ? `The session code has 6 characters. You entered ${rawCode.length}.` : 'Enter the 6-character session code shown on the big screen.', 'code');
    const s = sessions.get(rawCode);
    if (!s) return fail(`Session code “${rawCode}” was not found. Check the code on the big screen.`, 'code');

    if (p.role === 'moderator') {
      if (!/^\d{4}$/.test(String(p.pin ?? ''))) return fail('The moderator PIN is 4 digits.', 'pin');
      if (p.pin !== s.pin) return fail('That moderator PIN is wrong. Check it with the admin.', 'pin');
      socket.join(modRoom(s.code));
    } else if (p.role === 'audience') {
      const errs = validateAudience({ code: s.code, fullName: String(p.fullName ?? ''), zoneId: String(p.zoneId ?? ''), phone: String(p.phone ?? ''), dob: String(p.dob ?? '') }, s.mode);
      if (errs.length) return fail(errs[0].message, errs[0].field);
      if (s.mode === 'zones' && !db.zones.some((z) => z.id === p.zoneId)) return fail('Choose your zone from the list.', 'zoneId');
      const name = String(p.fullName).trim().replace(/\s+/g, ' ');
      const phone = String(p.phone).replace(/[\s-]/g, '');
      const audKey = phone.replace(/\D/g, '');
      const a = s.audience.get(audKey) ?? { fullName: name, zoneId: s.mode === 'zones' ? p.zoneId : '', phone, dob: p.dob, sockets: new Set<string>(), points: 0 };
      a.sockets.add(socket.id);
      s.audience.set(audKey, a);
      bound = { s, role: 'audience', audKey };
      socket.emit('me', { points: a.points });
    } else if (p.role !== 'screen') {
      return fail('Unknown role.');
    }

    if (p.role === 'screen') socket.join(screenRoom(s.code));
    bound ??= { s, role: p.role };
    socket.join(room(s.code));
    broadcast(s);
    ack({ ok: true, lobby: lobbyOf(s) });
    socket.emit('game', stateOf(s));
    if (p.role === 'moderator') emitGame(s);
  });

  socket.on('answer', (choice: number, ack: (a: Ack) => void) => {
    if (!bound) return ack({ ok: false, error: 'Not connected.' });
    const { s, team, audKey } = bound;
    const g = s.game;
    const q = curQ(g);
    if (g.phase !== 'question' || !q || Date.now() > g.endsAt) return ack({ ok: false, error: 'Time is up for this question.' });
    if (!Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return ack({ ok: false, error: 'Invalid option.' });
    if (team) {
      if (g.round === 5 && !g.tbIds.includes(team.id)) return ack({ ok: false, error: `Only the tied ${who(s)}s answer this tie-breaker.` });
      if (g.round === 2 && team.id !== activeTeam(g)) return ack({ ok: false, error: `It’s not your ${who(s)}’s turn.` });
      if (g.teamAns.has(team.id)) return ack({ ok: false, error: `Your ${who(s)} has already answered.` });
      g.teamAns.set(team.id, { choice, at: Date.now() });
      ack({ ok: true });
      const stamp = g.endsAt;
      const waiting = g.round === 2 ? [] : s.teams.filter((t) => t.sockets.size > 0 && (g.round !== 5 || g.tbIds.includes(t.id)) && !g.teamAns.has(t.id));
      if (!waiting.length) setTimeout(() => g.endsAt === stamp && reveal(s), 800);
      return emitGame(s);
    }
    if (audKey) {
      if (g.audAns.has(audKey)) return ack({ ok: false, error: 'You have already answered.' });
      g.audAns.set(audKey, choice);
      return ack({ ok: true });
    }
    ack({ ok: false, error: `Only ${who(s)}s and the audience can answer.` });
  });

  socket.on('predict', (order: string[], ack: (a: Ack) => void) => {
    if (!bound?.audKey) return ack({ ok: false, error: 'Only the audience can predict.' });
    const { s, audKey } = bound;
    if (s.game.phase !== 'predict') return ack({ ok: false, error: 'Predictions are closed.' });
    const ids = s.teams.map((t) => t.id);
    if (!Array.isArray(order) || order.length !== ids.length || new Set(order).size !== ids.length || !order.every((x) => ids.includes(x))) return ack({ ok: false, error: 'Rank every team.' });
    s.game.predictions.set(audKey, order);
    ack({ ok: true });
    scheduleGame(s);
  });

  let lastReact = 0;
  socket.on('react', (e: string) => {
    if (bound?.role !== 'audience' || !EMOJI.includes(e) || Date.now() - lastReact < 350) return;
    lastReact = Date.now();
    const s = bound.s;
    s.reactBuf.push(e);
    s.reactTimer ??= setTimeout(() => { io.to(screenRoom(s.code)).emit('reaction', s.reactBuf.splice(0).slice(0, 15)); s.reactTimer = undefined; }, 300);
  });

  socket.on('pick', (n: number, ack: (a: Ack) => void) => {
    if (!bound?.team) return ack({ ok: false, error: 'Only teams can pick tiles.' });
    const g = bound.s.game;
    if (activeTeam(g) !== bound.team.id) return ack({ ok: false, error: `It’s not your ${who(bound.s)}’s turn.` });
    const err = pickTile(bound.s, Number(n));
    ack(err ? { ok: false, error: err } : { ok: true });
  });

  socket.on('mod', (action: string, ack: (a: Ack) => void) => {
    if (bound?.role !== 'moderator') return ack({ ok: false, error: 'Moderator access required.' });
    const s = bound.s;
    const g = s.game;
    const [cmd, arg] = String(action).split(':');
    let err: string | null = null;
    if (cmd === 'start' && (g.phase === 'lobby' || g.phase === 'results') && [1, 2, 3].includes(Number(arg))) err = startRound(s, Number(arg) as RoundNo);
    else if (cmd === 'tiebreak' && g.phase === 'results') err = startTiebreak(s, arg);
    else if (cmd === 'next') err = advance(s);
    else if (cmd === 'spin' && g.round === 2 && g.phase === 'spin' && !g.order.length) { g.order = shuffle(s.teams.map((t) => t.id)); g.spinAt = Date.now(); emitGame(s); }
    else if (cmd === 'randomTile' && g.round === 2 && g.phase === 'pick') {
      const free = g.tiles.filter((t) => !t.takenBy);
      err = free.length ? pickTile(s, free[Math.floor(Math.random() * free.length)].n) : 'No tiles left.';
    }
    else if (cmd === 'reveal' && g.phase === 'question') reveal(s);
    else if (cmd === 'team') err = r4Start(s, arg);
    else if ((cmd === 'correct' || cmd === 'skip') && g.round === 3 && g.phase === 'play') {
      const q = g.r4Queue.shift();
      if (q && cmd === 'correct') { g.r4Correct++; award(s, g.r4Team!, db.settings.round3.pointsPerCorrect); }
      else if (q) { g.r4Queue.push(q); g.r4Skipped++; }
      if (!g.r4Queue.length) r4End(s); else emitGame(s);
    }
    else if (cmd === 'endPlay' && g.phase === 'play') r4End(s);
    else if (cmd === 'predict' && g.phase === 'intro' && g.round !== 5) { g.phase = 'predict'; emitGame(s); }
    else if (cmd === 'closePredict' && g.phase === 'predict') { g.phase = 'intro'; emitGame(s); }
    else if (cmd === 'standings' && g.phase === 'results') { g.phase = 'standings'; emitGame(s); }
    else if (cmd === 'leaderboard' && g.phase === 'results') { g.phase = 'leaderboard'; emitGame(s); }
    else if (cmd === 'final' && g.phase === 'results') { g.phase = 'final'; emitGame(s); }
    else if (cmd === 'reset') {
      clearTimeout(g.timer);
      s.game = newGame(); s.roundLog.clear(); s.tbUsed.clear();
      s.teams.forEach((t) => { t.total = t.start; t.tb = 0; }); s.audience.forEach((a) => (a.points = 0));
      emitGame(s);
    }
    else err = 'That action isn’t available right now.';
    ack(err ? { ok: false, error: err } : { ok: true });
  });

  socket.on('disconnect', () => {
    if (!bound) return;
    const { s, team, audKey } = bound;
    team?.sockets.delete(socket.id);
    if (audKey) s.audience.get(audKey)?.sockets.delete(socket.id);
    broadcast(s);
  });
});

const PORT = Number(process.env.PORT ?? 4000);
await initDb();
server.listen(PORT, () => console.log(`Quiz server on :${PORT}`));
