import fs from 'fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import path from 'path';
import { randomUUID } from 'crypto';
import { zones as seedZones } from '../src/zones.tsx';
import type { Participant, QRound, Question, SessionDetail, Settings, Zone } from '../shared/types';

/** Firm, saturated colours that all read clearly with white text. */
export const PALETTE = ['#2563EB', '#EA580C', '#16A34A', '#7C3AED', '#DB2777', '#0891B2', '#B45309', '#DC2626', '#0D9488', '#4F46E5', '#9333EA', '#0284C7', '#65A30D', '#C2410C', '#BE185D', '#1D4ED8'];
export function pickColor(used: Set<string>) {
  const free = PALETTE.filter((c) => !used.has(c.toLowerCase()));
  const pool = free.length ? free : PALETTE;
  const c = pool[Math.floor(Math.random() * pool.length)];
  used.add(c.toLowerCase());
  return c;
}
function withColors(list: { id: string; name: string }[]): Zone[] {
  const used = new Set<string>();
  return list.map((z) => ({ id: z.id, name: z.name, color: pickColor(used) }));
}

export interface Db { zones: Zone[]; participants: Participant[]; questions: Question[]; settings: Settings; archive: SessionDetail[] }

export const DEFAULT_SETTINGS: Settings = {
  round1: { count: 20, seconds: 15, maxPoints: 1000, minPercent: 30 },
  round2: { tiles: 25, seconds: 30, pointsPerTile: 1000 },
  round3: { count: 10, seconds: 60, pointsPerCorrect: 1000 },
  tiebreak: { seconds: 20, maxPoints: 500 },
  audience: { pointsPerCorrect: 100, leaderboardSize: 100 },
};

const mc = (round: QRound, text: string, options: string[], correct: number, points = 0): Question =>
  ({ id: randomUUID(), round, text, options, correct, answer: '', points, active: true });
const spoken = (text: string, answer: string): Question =>
  ({ id: randomUUID(), round: 3, text, options: [], correct: -1, answer, points: 0, active: true });
const seedQuestions: Question[] = [
  mc(1, 'Which Gospel contains the longest “High Priestly Prayer” of Jesus?', ['Matthew', 'Mark', 'Luke', 'John'], 3),
  mc(1, 'Who was thrown into the lions’ den for praying to God?', ['Daniel', 'Elijah', 'Jonah', 'Samson'], 0),
  mc(1, 'How many disciples did Jesus choose?', ['7', '10', '12', '70'], 2),
  mc(1, 'Who led the Israelites across the Jordan into the Promised Land?', ['Moses', 'Joshua', 'Caleb', 'Aaron'], 1),
  mc(1, 'What is the first book of the New Testament?', ['Mark', 'Acts', 'Matthew', 'Romans'], 2),
  mc(2, 'Who built the ark?', ['Moses', 'Noah', 'Abraham', 'Joshua'], 1, 1000),
  mc(2, 'Which book comes right after Psalms?', ['Proverbs', 'Job', 'Isaiah', 'Ecclesiastes'], 0, 1500),
  mc(2, 'Who was the first king of Israel?', ['David', 'Solomon', 'Saul', 'Samuel'], 2, 1000),
  spoken('In Luke 2:36, Anna the prophetess was the daughter of ____, of the tribe of Aser.', 'Phanuel'),
  spoken('Who replaced Judas Iscariot as an apostle?', 'Matthias'),
  mc(5, 'How many books are in the Bible?', ['56', '66', '72', '39'], 1),
  mc(5, 'On which day did God create the sun and the moon?', ['Second', 'Third', 'Fourth', 'Fifth'], 2),
  mc(5, 'Who was swallowed by a great fish?', ['Jonah', 'Job', 'Joel', 'Josiah'], 0),
];

const FILE = path.resolve(process.env.DATA_FILE ?? 'data/db.json');

/** Saved data format. 3 = three rounds (Rapid Fire, Tile Blitz, Ultimate Challenge). */
const SCHEMA = 3;

/** Converts data saved by the earlier four-round versions without losing anything. */
function migrate(d: any): any {
  if (d.schema === SCHEMA) return d;
  const qs: any[] = d.questions ?? [];
  const of = (r: number) => qs.filter((q) => q.round === r);
  const st = d.settings ?? {};
  return {
    ...d,
    schema: SCHEMA,
    // The old multiple-choice round 2 becomes Round 1. Anything from the extra old round 1 is kept but switched off.
    questions: [
      ...of(2).map((q) => ({ ...q, round: 1 })),
      ...of(1).map((q) => ({ ...q, round: 1, active: false })),
      ...of(3).map((q) => ({ ...q, round: 2 })),
      ...of(4).map((q) => ({ ...q, round: 3 })),
      ...of(5),
    ],
    settings: { round1: st.round2 ?? st.round1, round2: st.round3, round3: st.round4, tiebreak: st.tiebreak, audience: st.audience },
    archive: (d.archive ?? []).map((a: any) => ({
      ...a,
      results: (a.results ?? []).map((r: any) => ('r4' in r ? { teamId: r.teamId, name: r.name, color: r.color, r1: (r.r1 ?? 0) + (r.r2 ?? 0), r2: r.r3 ?? 0, r3: r.r4 ?? 0, tb: r.tb ?? 0, total: r.total } : r)),
    })),
  };
}

/** Turns saved data (from the file or the database) into a complete Db, filling anything missing with defaults. */
function build(raw: any): Db {
  // Nothing saved yet: start from the sample zones, questions and settings.
  if (!raw || Object.keys(raw).length === 0) return { zones: withColors(seedZones), participants: [], archive: [], questions: seedQuestions, settings: structuredClone(DEFAULT_SETTINGS) };
  const d = migrate(raw);
  const st = d.settings ?? {};
  return {
    zones: d.zones ?? withColors(seedZones),
    participants: d.participants ?? [],
    archive: d.archive ?? [],
    questions: d.questions ?? seedQuestions,
    settings: {
      round1: { ...DEFAULT_SETTINGS.round1, ...st.round1 },
      round2: { ...DEFAULT_SETTINGS.round2, ...st.round2 },
      round3: { ...DEFAULT_SETTINGS.round3, ...st.round3 },
      tiebreak: { ...DEFAULT_SETTINGS.tiebreak, ...st.tiebreak },
      audience: { ...DEFAULT_SETTINGS.audience, ...st.audience },
    },
  };
}

// ---- Storage: Supabase when configured, otherwise a local JSON file (handy for development) ----
try { (process as unknown as { loadEnvFile?: (p?: string) => void }).loadEnvFile?.('.env'); } catch { /* no .env file */ }
const SB_URL = process.env.SUPABASE_URL;
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
export const usingSupabase = !!(SB_URL && SB_KEY);
// The service role key stays on the server. It must never reach the browser.
const sb: SupabaseClient | null = usingSupabase ? createClient(SB_URL!, SB_KEY!, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const ARCHIVE_KEEP = 200;

function loadFile(): Db {
  try { return build(JSON.parse(fs.readFileSync(FILE, 'utf8'))); } catch { return build({}); }
}

export const db: Db = usingSupabase ? build({}) : loadFile();

/** Call once before the server starts listening. With Supabase it loads the saved data, or seeds it on the very first run. */
export async function initDb(): Promise<void> {
  if (!sb) { console.log(`Storage: local file ${FILE} (set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to use Supabase)`); return; }
  const main = await sb.from('app_state').select('data').eq('id', 'main').maybeSingle();
  if (main.error) throw new Error(`Could not read from Supabase (${main.error.message}). Check SUPABASE_URL, the service role key, and that supabase/schema.sql has been run.`);
  if (main.data?.data) Object.assign(db, { ...build(main.data.data), archive: [] });
  else { await save(); console.log('Supabase is empty: saved the starting zones, questions and settings.'); }
  const arch = await sb.from('session_archive').select('data').order('ended_at', { ascending: false }).limit(ARCHIVE_KEEP);
  if (arch.error) throw new Error(`Could not read the saved results from Supabase (${arch.error.message}).`);
  db.archive = (arch.data ?? []).map((r: { data: SessionDetail }) => r.data);
  console.log(`Storage: Supabase (${db.questions.length} questions, ${db.zones.length} zones, ${db.archive.length} saved sessions)`);
}

let chain: Promise<unknown> = Promise.resolve();
/** Saves zones, participants, questions and settings. Writes are queued so they can't overlap. Rejects if the save failed. */
export function save(): Promise<void> {
  const run = async () => {
    if (sb) {
      const data = { schema: SCHEMA, zones: db.zones, participants: db.participants, questions: db.questions, settings: db.settings };
      const { error } = await sb.from('app_state').upsert({ id: 'main', data, updated_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
    } else {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.writeFileSync(FILE, JSON.stringify({ schema: SCHEMA, ...db }, null, 2));
    }
  };
  const p = chain.then(run, run);
  chain = p.catch(() => undefined);
  return p;
}

/** Stores the final results of an ended session. Rejects if it could not be saved. */
export async function archiveSession(d: SessionDetail): Promise<void> {
  if (sb) {
    const { error } = await sb.from('session_archive').upsert({ code: d.code, ended_at: new Date(d.endedAt ?? Date.now()).toISOString(), data: d });
    if (error) throw new Error(error.message);
  }
  db.archive = [d, ...db.archive.filter((x) => x.code !== d.code)].slice(0, ARCHIVE_KEEP);
  if (!sb) await save();
}

/** Loads a saved db.json (for example one made from a questions document) into the database. Used by `npm run db:import`. */
export async function importRaw(raw: any): Promise<{ questions: number; zones: number; participants: number; sessions: number }> {
  const next = build(raw);
  const keep = db.archive;
  Object.assign(db, next);
  await save();
  for (const a of next.archive) await archiveSession(a);
  if (!next.archive.length) db.archive = keep;
  return { questions: db.questions.length, zones: db.zones.length, participants: db.participants.length, sessions: next.archive.length };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function cleanZones(x: any): Zone[] | string {
  if (!Array.isArray(x)) return 'Invalid zones.';
  const existing = new Map(db.zones.map((z) => [z.id, z.color]));
  // Colours are never chosen by the admin: kept zones keep theirs, new zones get a random unused firm colour.
  const used = new Set<string>(x.filter((z) => existing.has(z?.id)).map((z) => existing.get(z.id)!.toLowerCase()));
  const seen = new Set<string>();
  const out: Zone[] = [];
  for (const z of x) {
    const name = String(z?.name ?? '').trim();
    if (!name) return 'Every zone needs a name.';
    if (seen.has(name.toLowerCase())) return `“${name}” is listed twice.`;
    seen.add(name.toLowerCase());
    const id = String(z.id || randomUUID());
    out.push({ id, name, color: existing.get(id) ?? pickColor(used) });
  }
  return out;
}

export function cleanParticipants(x: any): Participant[] | string {
  if (!Array.isArray(x)) return 'Invalid participants.';
  const existing = new Map(db.participants.map((p) => [p.id, p.color]));
  const used = new Set<string>(x.filter((p) => existing.has(p?.id)).map((p) => existing.get(p.id)!.toLowerCase()));
  const seen = new Set<string>();
  const out: Participant[] = [];
  for (const p of x) {
    const name = String(p?.name ?? '').trim().replace(/\s+/g, ' ');
    if (!name) return 'Every participant needs a name. Fill in or remove the empty rows.';
    if (name.length > 60) return `“${name.slice(0, 20)}…” is too long (60 characters at most).`;
    if (seen.has(name.toLowerCase())) return `“${name}” is listed twice. Participant names must be unique.`;
    seen.add(name.toLowerCase());
    const id = String(p.id || randomUUID());
    out.push({ id, name, color: existing.get(id) ?? pickColor(used) });
  }
  return out;
}

export function cleanQuestions(x: any): Question[] | string {
  if (!Array.isArray(x)) return 'Invalid questions.';
  const out: Question[] = [];
  for (const [n, item] of x.entries()) {
    const label = `Question ${n + 1}`;
    const round = Number(item?.round);
    if (![1, 2, 3, 5].includes(round)) return `${label}: choose a round.`;
    const text = String(item.text ?? '').trim();
    if (!text) return `${label}: write the question text.`;
    const answer = String(item.answer ?? '').trim();
    let options: string[] = [];
    let correct = -1;
    if (round === 3) {
      if (!answer) return `${label}: add the answer.`;
    } else {
      const raw: string[] = (Array.isArray(item.options) ? item.options : []).map((o: unknown) => String(o).trim());
      const c = Number(item.correct);
      options = raw.filter(Boolean);
      if (options.length < 2 || options.length > 6) return `${label}: add 2 to 6 options.`;
      if (!Number.isInteger(c) || !raw[c]) return `${label}: mark a filled-in option as correct.`;
      correct = raw.slice(0, c).filter(Boolean).length;
    }
    out.push({
      id: String(item.id || randomUUID()), round: round as QRound, text, options, correct, answer,
      points: Math.max(0, Math.floor(Number(item.points) || 0)), active: item.active !== false,
    });
  }
  return out;
}

const FIELDS: [keyof Settings, string, number, number, string][] = [
  ['round1', 'count', 1, 100, 'Round 1 questions'], ['round1', 'seconds', 5, 120, 'Round 1 seconds per question'],
  ['round1', 'maxPoints', 1, 100000, 'Round 1 maximum points'], ['round1', 'minPercent', 0, 100, 'Round 1 minimum points (%)'],
  ['round2', 'tiles', 1, 100, 'Round 2 tiles'], ['round2', 'seconds', 5, 300, 'Round 2 seconds per tile question'],
  ['round2', 'pointsPerTile', 0, 100000, 'Round 2 default points per tile'],
  ['round3', 'count', 1, 100, 'Round 3 questions per team'], ['round3', 'seconds', 10, 600, 'Round 3 seconds'],
  ['round3', 'pointsPerCorrect', 0, 100000, 'Round 3 points per correct answer'],
  ['tiebreak', 'seconds', 5, 120, 'Tie-breaker seconds'], ['tiebreak', 'maxPoints', 1, 100000, 'Tie-breaker maximum points'],
  ['audience', 'pointsPerCorrect', 0, 100000, 'Audience points per correct answer'], ['audience', 'leaderboardSize', 1, 500, 'Audience leaderboard size'],
];
export function cleanSettings(x: any): Settings | string {
  const out: any = { round1: {}, round2: {}, round3: {}, tiebreak: {}, audience: {} };
  for (const [g, k, min, max, label] of FIELDS) {
    const n = Number(x?.[g]?.[k]);
    if (!Number.isInteger(n) || n < min || n > max) return `${label} must be a whole number from ${min} to ${max}.`;
    out[g][k] = n;
  }
  return out;
}
