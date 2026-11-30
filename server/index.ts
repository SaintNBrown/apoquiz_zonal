import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { Server, type Socket } from 'socket.io';
import { cleanQuestions, cleanSettings, cleanZones, db, save } from './db';
import type { Ack, CreatedSession, GameState, JoinAck, JoinPayload, Lobby, Phase, Question, RevealInfo, RoundNo, TeamInfo } from '../shared/types';

const ADMIN_KEY = process.env.ADMIN_KEY ?? 'admin';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rand = (n: number) => Array.from({ length: n }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
const digits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
const shuffle = <T,>(a: T[]) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };

interface Team extends TeamInfo { joinCode: string; sockets: Set<string>; total: number; start: number }
interface Aud { fullName: string; zoneId: string; phone: string; dob: string; sockets: Set<string>; points: number }
interface Tile { n: number; q: Question; takenBy?: string; correct?: boolean }
interface Game {
  predictions: Map<string, string[]>;
  round: 0 | RoundNo; phase: Phase; i: number; endsAt: number; seconds: number; timer?: NodeJS.Timeout;
  qs: Question[]; teamAns: Map<string, { choice: number; at: number }>; audAns: Map<string, number>;
  reveal?: RevealInfo; last: Map<string, number>; roundPts: Map<string, number>;
  order: string[]; spinAt: number; turn: number; tiles: Tile[]; picked: number;
  r4Team?: string; r4Queue: Question[]; r4Correct: number; r4Skipped: number; r4Played: string[];
  done: number[];
}
interface Session { reactBuf: string[]; reactTimer?: NodeJS.Timeout; emitTimer?: NodeJS.Timeout; code: string; pin: string; teams: Team[]; audience: Map<string, Aud>; game: Game; roundLog: Map<number, Map<string, number>> }

const newGame = (done: number[] = []): Game => ({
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
  code: s.code,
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
const curQ = (g: Game): Question | undefined =>
  g.round === 2 ? g.qs[g.i] : g.round === 3 ? g.tiles[g.picked - 1]?.q : g.round === 4 ? g.r4Queue[0] : undefined;
const avail = (r: number) => db.questions.filter((q) => q.round === r && q.active).length;

function rulesFor(r: number) {
  const st = db.settings;
  if (r === 3) return { questions: Math.min(st.round3.tiles, avail(3)), seconds: st.round3.seconds };
  if (r === 4) return { questions: Math.min(st.round4.count, avail(4)), seconds: st.round4.seconds };
  return { questions: Math.min(st.round2.count, avail(2)), seconds: st.round2.seconds };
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
  const rows = s.teams.map((t) => ({ teamId: t.id, name: t.name, color: t.color, total: t.total, round: g.roundPts.get(t.id) ?? 0, last: g.last.get(t.id) ?? 0 }));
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
    predict, leaderboard,
    prediction: g.phase === 'results' || g.phase === 'leaderboard' ? { right: preds.filter((r) => winners.includes(r[0])).length, total: preds.length } : undefined,
    phase: g.phase, round: g.round,
    index: g.round === 2 ? g.i : g.round === 3 ? g.turn : g.r4Played.length,
    total: g.round === 2 ? g.qs.length : g.round === 3 ? g.tiles.length : g.round === 4 ? s.teams.length : 0,
    question: q && (g.phase === 'question' || g.phase === 'reveal') ? { id: q.id, text: q.text, options: q.options } : undefined,
    endsAt: g.endsAt, serverNow: Date.now(), seconds: g.seconds, answered: g.teamAns.size,
    connectedTeams: s.teams.filter((t) => t.sockets.size > 0).length,
    reveal: g.phase === 'reveal' ? g.reveal : undefined,
    standings: [...rows].sort((a, b) => b.total - a.total),
    roundStandings: [...rows].sort((a, b) => b.round - a.round || b.total - a.total),
    topAudience: [...s.audience.values()].filter((a) => a.points > 0).sort((a, b) => b.points - a.points).slice(0, 5).map((a) => ({ name: a.fullName, points: a.points })),
    rules: rulesFor(g.round || 2), done: g.done,
    activeTeamId: g.round === 3 ? activeTeam(g) : g.round === 4 ? g.r4Team : undefined,
    order: g.round === 3 ? g.order : undefined, spinAt: g.round === 3 ? g.spinAt : undefined,
    tiles: g.round === 3 ? g.tiles.map((t) => ({ n: t.n, takenBy: t.takenBy, correct: t.correct })) : undefined,
    r4: g.round === 4 ? { teamId: g.r4Team, question: g.phase === 'play' ? g.r4Queue[0]?.text : undefined, remaining: g.r4Queue.length, correct: g.r4Correct, skipped: g.r4Skipped, played: g.r4Played } : undefined,
  };
}

const app = express();
app.use(express.json());
const admin = (req: Request, res: Response, next: NextFunction) =>
  req.header('x-admin-key') === ADMIN_KEY ? next() : res.status(401).json({ error: 'Wrong admin key.' });

app.get('/api/zones', (_req, res) => res.json(db.zones));
app.get('/api/admin/data', admin, (_req, res) => res.json(db));
app.put('/api/admin/zones', admin, (req, res) => {
  const r = cleanZones(req.body);
  if (typeof r === 'string') return res.status(400).json({ error: r });
  db.zones = r; save(); res.json(r);
});
app.put('/api/admin/questions', admin, (req, res) => {
  const r = cleanQuestions(req.body);
  if (typeof r === 'string') return res.status(400).json({ error: r });
  db.questions = r; save(); res.json(r);
});
app.put('/api/admin/settings', admin, (req, res) => {
  const r = cleanSettings(req.body);
  if (typeof r === 'string') return res.status(400).json({ error: r });
  db.settings = r; save(); res.json(r);
});
app.post('/api/sessions', admin, (req, res) => {
  const picks: { zoneId: string; startPoints: number }[] = Array.isArray(req.body?.teams) ? req.body.teams : [];
  const chosen = picks.map((p) => ({ z: db.zones.find((z) => z.id === p.zoneId), start: Math.max(0, Math.floor(Number(p.startPoints) || 0)) })).filter((x) => x.z);
  if (chosen.length < 2) return res.status(400).json({ error: 'Pick at least two zones.' });
  let code = rand(6);
  while (sessions.has(code)) code = rand(6);
  const session: Session = {
    code, pin: digits(4), audience: new Map(), game: newGame(), roundLog: new Map(), reactBuf: [],
    teams: chosen.map(({ z, start }) => ({ id: `${code}-${z!.id}`, zoneId: z!.id, name: z!.name, color: z!.color, connected: false, joinCode: rand(8), sockets: new Set(), total: start, start })),
  };
  sessions.set(code, session);
  const body: CreatedSession = { code, pin: session.pin, teams: session.teams.map((t) => ({ zoneId: t.zoneId, name: t.name, joinCode: t.joinCode, startPoints: t.start })) };
  res.json(body);
});

// In production the same server hosts the built site (npm run build, then npm start).
const dist = path.resolve('dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res, next) => (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/socket.io') ? res.sendFile(path.join(dist, 'index.html')) : next()));
}

const server = http.createServer(app);
const io = new Server(server);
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
  if (g.round && !g.done.includes(g.round)) g.done.push(g.round);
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
  if (r === 2) { g.qs = pool.slice(0, st.round2.count); g.seconds = st.round2.seconds; }
  if (r === 3) { g.tiles = shuffle(pool.slice(0, st.round3.tiles)).map((q, k) => ({ n: k + 1, q })); g.seconds = st.round3.seconds; }
  if (r === 4) g.seconds = st.round4.seconds;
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
  if (g.round === 3) {
    const id = activeTeam(g)!;
    const a = g.teamAns.get(id);
    const ok = !!a && a.choice === q.correct;
    const points = ok ? q.points || st.round3.pointsPerTile : 0;
    award(s, id, points);
    g.tiles[g.picked - 1].correct = ok;
    teams = [{ teamId: id, choice: a ? a.choice : null, correct: ok, points }];
  } else {
    const min = st.round2.minPercent / 100;
    teams = s.teams.map((t) => {
      const a = g.teamAns.get(t.id);
      const ok = !!a && a.choice === q.correct;
      const frac = a ? Math.min(1, Math.max(0, g.endsAt - a.at) / (g.seconds * 1000)) : 0;
      const points = ok ? Math.round(st.round2.maxPoints * (min + (1 - min) * frac)) : 0;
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

function pickTile(s: Session, n: number): string | null {
  const g = s.game;
  const tile = g.tiles[n - 1];
  if (g.round !== 3 || g.phase !== 'pick' || !tile) return 'That tile isn’t available.';
  if (tile.takenBy) return 'That tile has already been played.';
  tile.takenBy = activeTeam(g);
  g.picked = n;
  startQuestion(s);
  emitGame(s);
  return null;
}

function r4Start(s: Session, teamId: string): string | null {
  const g = s.game;
  if (g.round !== 4 || g.phase !== 'select') return 'Not available right now.';
  if (!s.teams.some((t) => t.id === teamId)) return 'Unknown team.';
  if (g.r4Played.includes(teamId)) return 'That team has already played.';
  const pool = db.questions.filter((q) => q.round === 4 && q.active);
  const n = db.settings.round4.count;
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
    if (g.round === 2) nextQ(s);
    else { g.phase = g.round === 3 ? 'spin' : 'select'; emitGame(s); }
    return null;
  }
  if (g.phase === 'leaderboard') { g.phase = 'results'; emitGame(s); return null; }
  if (g.phase === 'spin') {
    if (!g.order.length) return 'Draw the team order first.';
    g.turn = 0; g.phase = 'pick'; emitGame(s);
    return null;
  }
  if (g.phase === 'reveal') {
    if (g.round === 2) return nextQ(s), null;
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
    const fail = (error: string) => ack({ ok: false, error });
    if (!p || typeof p !== 'object') return fail('Invalid request.');

    if (p.role === 'team') {
      const hit = findByJoinCode(String(p.joinCode ?? '').trim().toUpperCase());
      if (!hit) return fail('That team code does not match any session.');
      hit.team.sockets.add(socket.id);
      bound = { s: hit.s, role: 'team', team: hit.team };
      socket.join(room(hit.s.code));
      broadcast(hit.s);
      const { id, zoneId, name, color } = hit.team;
      ack({ ok: true, lobby: lobbyOf(hit.s), team: { id, zoneId, name, color, connected: true } });
      return void socket.emit('game', stateOf(hit.s));
    }

    const s = sessions.get(String((p as { code?: string }).code ?? '').trim().toUpperCase());
    if (!s) return fail('Session code not found. Check the code on the big screen.');

    if (p.role === 'moderator') {
      if (p.pin !== s.pin) return fail('Wrong moderator PIN.');
      socket.join(modRoom(s.code));
    } else if (p.role === 'audience') {
      const name = String(p.fullName ?? '').trim();
      if (name.split(/\s+/).length < 2) return fail('Enter your first and last name.');
      if (!db.zones.some((z) => z.id === p.zoneId)) return fail('Choose your zone.');
      const phone = String(p.phone ?? '').replace(/\s/g, '');
      if (!/^\+?\d{10,14}$/.test(phone)) return fail('Enter a valid phone number.');
      if (!p.dob) return fail('Enter your date of birth.');
      const audKey = phone.replace(/\D/g, '');
      const a = s.audience.get(audKey) ?? { fullName: name, zoneId: p.zoneId, phone, dob: p.dob, sockets: new Set<string>(), points: 0 };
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
      if (g.round === 3 && team.id !== activeTeam(g)) return ack({ ok: false, error: 'It’s not your team’s turn.' });
      if (g.teamAns.has(team.id)) return ack({ ok: false, error: 'Your team has already answered.' });
      g.teamAns.set(team.id, { choice, at: Date.now() });
      ack({ ok: true });
      const stamp = g.endsAt;
      const waiting = g.round === 3 ? [] : s.teams.filter((t) => t.sockets.size > 0 && !g.teamAns.has(t.id));
      if (!waiting.length) setTimeout(() => g.endsAt === stamp && reveal(s), 800);
      return emitGame(s);
    }
    if (audKey) {
      if (g.audAns.has(audKey)) return ack({ ok: false, error: 'You have already answered.' });
      g.audAns.set(audKey, choice);
      return ack({ ok: true });
    }
    ack({ ok: false, error: 'Only teams and the audience can answer.' });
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
    if (activeTeam(g) !== bound.team.id) return ack({ ok: false, error: 'It’s not your team’s turn.' });
    const err = pickTile(bound.s, Number(n));
    ack(err ? { ok: false, error: err } : { ok: true });
  });

  socket.on('mod', (action: string, ack: (a: Ack) => void) => {
    if (bound?.role !== 'moderator') return ack({ ok: false, error: 'Moderator access required.' });
    const s = bound.s;
    const g = s.game;
    const [cmd, arg] = String(action).split(':');
    let err: string | null = null;
    if (cmd === 'start' && (g.phase === 'lobby' || g.phase === 'results') && [2, 3, 4].includes(Number(arg))) err = startRound(s, Number(arg) as RoundNo);
    else if (cmd === 'next') err = advance(s);
    else if (cmd === 'spin' && g.round === 3 && g.phase === 'spin' && !g.order.length) { g.order = shuffle(s.teams.map((t) => t.id)); g.spinAt = Date.now(); emitGame(s); }
    else if (cmd === 'randomTile' && g.round === 3 && g.phase === 'pick') {
      const free = g.tiles.filter((t) => !t.takenBy);
      err = free.length ? pickTile(s, free[Math.floor(Math.random() * free.length)].n) : 'No tiles left.';
    }
    else if (cmd === 'reveal' && g.phase === 'question') reveal(s);
    else if (cmd === 'team') err = r4Start(s, arg);
    else if ((cmd === 'correct' || cmd === 'skip') && g.round === 4 && g.phase === 'play') {
      const q = g.r4Queue.shift();
      if (q && cmd === 'correct') { g.r4Correct++; award(s, g.r4Team!, db.settings.round4.pointsPerCorrect); }
      else if (q) { g.r4Queue.push(q); g.r4Skipped++; }
      if (!g.r4Queue.length) r4End(s); else emitGame(s);
    }
    else if (cmd === 'endPlay' && g.phase === 'play') r4End(s);
    else if (cmd === 'predict' && g.phase === 'intro') { g.phase = 'predict'; emitGame(s); }
    else if (cmd === 'closePredict' && g.phase === 'predict') { g.phase = 'intro'; emitGame(s); }
    else if (cmd === 'leaderboard' && g.phase === 'results') { g.phase = 'leaderboard'; emitGame(s); }
    else if (cmd === 'final' && g.phase === 'results') { g.phase = 'final'; emitGame(s); }
    else if (cmd === 'reset') {
      clearTimeout(g.timer);
      s.game = newGame(); s.roundLog.clear();
      s.teams.forEach((t) => (t.total = t.start)); s.audience.forEach((a) => (a.points = 0));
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
server.listen(PORT, () => console.log(`Quiz server on :${PORT} (admin key: ${ADMIN_KEY})`));
