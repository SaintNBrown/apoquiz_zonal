import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Brand, zone } from '../ui';
import { Icon } from '../icons';
import { adminApi } from '../lib/api';
import { ROUND_NAMES } from '../config';
import type { AdminData, CreatedSession, Mode, Participant, Question, QRound, SessionDetail, SessionSummary, Settings, Zone } from '../../shared/types';

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
type Tab = 'sessions' | 'zones' | 'participants' | 'questions' | 'settings';
type Notify = (kind: 'ok' | 'err', text: string) => void;
interface TabProps { k: string; data: AdminData; onData: (d: AdminData) => void; notify: Notify }

const NAV: { id: Tab; label: string; icon: string; desc: string }[] = [
  { id: 'sessions', label: 'Sessions', icon: 'play', desc: 'Create sessions, follow live results, and end a session when the event is over.' },
  { id: 'zones', label: 'Zones', icon: 'pin', desc: 'Add, rename and remove zones. Each zone gets its own firm colour automatically.' },
  { id: 'participants', label: 'Participants', icon: 'users', desc: 'The people who compete as individuals in participant sessions.' },
  { id: 'questions', label: 'Questions', icon: 'list', desc: 'Write and organise the questions, options and answers for every round.' },
  { id: 'settings', label: 'Settings', icon: 'sliders', desc: 'Timers, question counts and scoring for each round.' },
];

async function save<T>(notify: Notify, fn: () => Promise<T>, done: (r: T) => void, msg: string) {
  try { done(await fn()); notify('ok', msg); } catch (e) { notify('err', (e as Error).message); }
}

function ZonesTab({ k, data, onData, notify }: TabProps) {
  const [rows, setRows] = useState<Zone[]>(data.zones);
  const edit = (i: number, p: Partial<Zone>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <section className="panel">
      <table className="tbl">
        <thead><tr><th>Colour</th><th>Zone name</th><th /></tr></thead>
        <tbody>
          {rows.map((z, i) => (
            <tr key={z.id}>
              <td>{z.color ? <span className="swatch" style={{ background: z.color }} title="Assigned automatically" /> : <small className="muted">On save</small>}</td>
              <td><input value={z.name} onChange={(e) => edit(i, { name: e.target.value })} placeholder="Zone name" aria-label="Zone name" /></td>
              <td className="end"><button className="icon-btn danger" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={`Delete ${z.name}`}><Icon name="trash" size={18} /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="hint">No zones yet. Add the first one.</p>}
      <div className="actions">
        <button className="btn ghost sm" onClick={() => setRows([...rows, { id: uid(), name: '', color: '' }])}><Icon name="plus" size={16} />Add zone</button>
        <button className="btn sm" onClick={() => save(notify, () => adminApi<Zone[]>(k, '/api/admin/zones', 'PUT', rows), (z) => { setRows(z); onData({ ...data, zones: z }); }, 'Zones saved.')}>Save zones</button>
      </div>
    </section>
  );
}

function QuestionsTab({ k, data, onData, notify }: TabProps) {
  const [rows, setRows] = useState<Question[]>(data.questions);
  const [round, setRound] = useState<QRound>(1);
  const patch = (id: string, p: Partial<Question>) => setRows(rows.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const move = (id: string, d: -1 | 1) => {
    const same = rows.filter((r) => r.round === round);
    const i = same.findIndex((r) => r.id === id), j = i + d;
    if (j < 0 || j >= same.length) return;
    const a = rows.indexOf(same[i]), b = rows.indexOf(same[j]);
    const next = [...rows]; [next[a], next[b]] = [next[b], next[a]]; setRows(next);
  };
  const mine = rows.filter((r) => r.round === round);
  const st = data.settings;
  const limit = round === 1 ? st.round1.count : round === 2 ? st.round2.count : round === 3 ? st.round3.tiles : round === 4 ? st.round4.count : 0;
  return (
    <>
      <div className="seg" role="tablist">{([1, 2, 3, 4, 5] as QRound[]).map((r) => <button key={r} role="tab" aria-selected={round === r} className={round === r ? 'on' : ''} onClick={() => setRound(r)}>{r === 5 ? 'Tie-break' : `Round ${r}`}<small>{ROUND_NAMES[r]}</small></button>)}</div>
      <p className="hint">{mine.filter((q) => q.active).length} active. {round === 5 ? 'The moderator adds these one at a time to break ties, in this order. Each is used once per session.' : `The first ${limit} active questions are used${round === 3 ? ', one per tile' : round === 4 ? ' for each team' : ''}.`} Use the arrows to reorder.</p>
      <div className="stack-g">
        {mine.map((q, n) => (
          <article key={q.id} className={`qcard${q.active ? '' : ' off'}`}>
            <header>
              <span className="qnum">{n + 1}</span><span className="grow" />
              <label className="switch"><input type="checkbox" checked={q.active} onChange={(e) => patch(q.id, { active: e.target.checked })} />Active</label>
              <button className="icon-btn" onClick={() => move(q.id, -1)} aria-label="Move up"><Icon name="up" size={16} /></button>
              <button className="icon-btn" onClick={() => move(q.id, 1)} aria-label="Move down"><Icon name="down" size={16} /></button>
              <button className="icon-btn danger" onClick={() => setRows(rows.filter((r) => r.id !== q.id))} aria-label="Delete question"><Icon name="trash" size={16} /></button>
            </header>
            <textarea value={q.text} onChange={(e) => patch(q.id, { text: e.target.value })} placeholder="Question text" aria-label="Question text" />
            {round === 4 ? (
              <input value={q.answer} onChange={(e) => patch(q.id, { answer: e.target.value })} placeholder="Correct answer (shown to the moderator)" aria-label="Answer" />
            ) : (
              <>
                {q.options.map((o, i) => (
                  <div className="orow" key={i}>
                    <button type="button" className={`opick${q.correct === i ? ' on' : ''}`} onClick={() => patch(q.id, { correct: i })} aria-pressed={q.correct === i} aria-label={`Mark option ${i + 1} correct`}>{q.correct === i ? <Icon name="check" size={16} /> : 'ABCDEF'[i]}</button>
                    <input value={o} onChange={(e) => patch(q.id, { options: q.options.map((x, j) => (j === i ? e.target.value : x)) })} placeholder={`Option ${'ABCDEF'[i]}`} />
                    <button className="icon-btn" disabled={q.options.length <= 2} onClick={() => patch(q.id, { options: q.options.filter((_, j) => j !== i), correct: q.correct === i ? 0 : q.correct > i ? q.correct - 1 : q.correct })} aria-label="Remove option"><Icon name="x" size={16} /></button>
                  </div>
                ))}
                <div className="actions">
                  <button className="btn ghost sm" disabled={q.options.length >= 6} onClick={() => patch(q.id, { options: [...q.options, ''] })}><Icon name="plus" size={16} />Add option</button>
                  {round === 3 && <label className="inline">Tile points<input type="number" min={0} value={q.points} onChange={(e) => patch(q.id, { points: Number(e.target.value) })} /><small>0 = default</small></label>}
                </div>
              </>
            )}
          </article>
        ))}
      </div>
      <div className="actions sticky">
        <button className="btn ghost sm" onClick={() => setRows([...rows, { id: uid(), round, text: '', options: round === 4 ? [] : ['', '', '', ''], correct: round === 4 ? -1 : 0, answer: '', points: 0, active: true }])}><Icon name="plus" size={16} />Add question</button>
        <button className="btn sm" onClick={() => save(notify, () => adminApi<Question[]>(k, '/api/admin/questions', 'PUT', rows), (q) => { setRows(q); onData({ ...data, questions: q }); }, 'Questions saved.')}>Save all questions</button>
      </div>
    </>
  );
}

const GROUPS: { g: keyof Settings; title: string; note: string; fields: [string, string][] }[] = [
  { g: 'round1', title: 'Round 1 · Quick Fire', note: 'Timed multiple choice. Faster correct answers score more.', fields: [['count', 'Number of questions'], ['seconds', 'Seconds per question'], ['maxPoints', 'Points for an instant correct answer'], ['minPercent', 'Points at the last second (%)']] },
  { g: 'round2', title: 'Round 2 · Rapid Fire', note: 'Timed multiple choice. Faster correct answers score more.', fields: [['count', 'Number of questions'], ['seconds', 'Seconds per question'], ['maxPoints', 'Points for an instant correct answer'], ['minPercent', 'Points at the last second (%)']] },
  { g: 'round3', title: 'Round 3 · Tile Blitz', note: 'Teams take turns choosing tiles. Each tile holds a question.', fields: [['tiles', 'Number of tiles'], ['seconds', 'Seconds per tile question'], ['pointsPerTile', 'Default points per tile']] },
  { g: 'round4', title: 'Round 4 · Ultimate Challenge', note: 'One team at a time, answering out loud against the clock.', fields: [['count', 'Questions per team'], ['seconds', 'Seconds on the clock'], ['pointsPerCorrect', 'Points per correct answer']] },
  { g: 'tiebreak', title: 'Tie-breaker', note: 'Extra questions the moderator can add after Round 2. Only the entries that are level answer. These points only order equal totals; they never change the totals.', fields: [['seconds', 'Seconds on the clock'], ['maxPoints', 'Points for an instant correct answer']] },
  { g: 'audience', title: 'Audience', note: 'Audience members answer Rounds 2 and 3 for their own points.', fields: [['pointsPerCorrect', 'Points per correct answer'], ['leaderboardSize', 'Leaderboard size (top N rewarded)']] },
];
function SettingsTab({ k, data, onData, notify }: TabProps) {
  const [s, setS] = useState<Settings>(data.settings);
  const set = (g: keyof Settings, key: string, v: string) => setS({ ...s, [g]: { ...s[g], [key]: Number(v) } });
  return (
    <>
      <div className="stack-g">
        {GROUPS.map((grp) => (
          <section className="panel" key={grp.g}>
            <h2>{grp.title}</h2><p className="hint">{grp.note}</p>
            <div className="grid2">
              {grp.fields.map(([key, label]) => (
                <label className="field" key={key}><span>{label}</span><input type="number" value={(s[grp.g] as Record<string, number>)[key]} onChange={(e) => set(grp.g, key, e.target.value)} /></label>
              ))}
            </div>
          </section>
        ))}
      </div>
      <div className="actions sticky"><button className="btn sm" onClick={() => save(notify, () => adminApi<Settings>(k, '/api/admin/settings', 'PUT', s), (r) => { setS(r); onData({ ...data, settings: r }); }, 'Settings saved.')}>Save settings</button></div>
    </>
  );
}

const fmt = (t: number) => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const PHASES: Record<string, string> = { lobby: 'In the lobby', intro: 'Starting a round', predict: 'Audience prediction', spin: 'Wheel', pick: 'Choosing tiles', question: 'Question live', reveal: 'Answer revealed', select: 'Choosing who plays', play: 'On the clock', between: 'Between turns', results: 'Round results', standings: 'Overall standings', leaderboard: 'Audience leaderboard', final: 'Finished' };
const csv = (rows: (string | number)[][]) => rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
function download(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}
const modeName = (m: Mode) => (m === 'zones' ? 'Zones' : 'Participants');

function Codes({ made, notify }: { made: CreatedSession; notify: Notify }) {
  const label = made.mode === 'zones' ? 'Zone' : 'Participant';
  const copy = async () => {
    const text = `Session ${made.code} · Moderator PIN ${made.pin}\n` + made.teams.map((t) => `${t.name}: ${t.joinCode}`).join('\n');
    try { await navigator.clipboard.writeText(text); notify('ok', 'Codes copied.'); } catch { notify('err', 'Could not copy. Select the codes and copy them by hand.'); }
  };
  return (
    <section className="panel">
      <div className="kpis"><div><b>{made.code}</b><span>session code</span></div><div><b>{made.pin}</b><span>moderator PIN</span></div><div><b>{modeName(made.mode)}</b><span>session type</span></div></div>
      <div className="tscroll">
        <table className="tbl"><thead><tr><th>{label}</th><th>{made.mode === 'zones' ? 'Team' : 'Participant'} code</th></tr></thead>
          <tbody>{made.teams.map((t) => <tr key={t.refId}><td>{t.name}</td><td><code>{t.joinCode}</code></td></tr>)}</tbody></table>
      </div>
      <div className="actions"><button className="btn ghost sm" onClick={copy}>Copy all codes</button></div>
    </section>
  );
}

function CreateSession({ k, data, onCreated, onCancel }: { k: string; data: AdminData; onCreated: (c: CreatedSession) => void; onCancel: () => void }) {
  const [mode, setMode] = useState<Mode>('zones');
  const items = mode === 'zones' ? data.zones : data.participants;
  const [picked, setPicked] = useState<Record<string, number>>(Object.fromEntries(data.zones.map((z) => [z.id, 0])));
  const [error, setError] = useState('');
  const choose = (m: Mode) => { setMode(m); setError(''); setPicked(Object.fromEntries((m === 'zones' ? data.zones : data.participants).map((i) => [i.id, 0]))); };
  const ids = Object.keys(picked);
  const active = (r: number) => data.questions.filter((q) => q.round === r && q.active).length;
  async function create() {
    setError('');
    try { onCreated(await adminApi<CreatedSession>(k, '/api/sessions', 'POST', { mode, teams: ids.map((refId) => ({ refId })) })); } catch (e) { setError((e as Error).message); }
  }
  return (
    <section className="panel">
      <h2>New session</h2>
      <p className="hint">Choose who competes. Active questions: Round 2 has {active(2)}, Round 3 has {active(3)}, Round 4 has {active(4)}.</p>
      <div className="seg" role="tablist" aria-label="Session type">
        <button role="tab" aria-selected={mode === 'zones'} className={mode === 'zones' ? 'on' : ''} onClick={() => choose('zones')}>Zones<small>Each zone is a team</small></button>
        <button role="tab" aria-selected={mode === 'participants'} className={mode === 'participants' ? 'on' : ''} onClick={() => choose('participants')}>Participants<small>Each person competes alone</small></button>
      </div>
      {!items.length ? <Alert kind="info">{mode === 'zones' ? 'There are no zones yet. Add them in the Zones tab.' : 'There are no participants yet. Add them in the Participants tab.'}</Alert> : (
        <>
          
          <div className="actions"><button className="btn ghost sm" onClick={() => setPicked(Object.fromEntries(items.map((i) => [i.id, picked[i.id] ?? 0])))}>Select all</button><button className="btn ghost sm" onClick={() => setPicked({})}>Select none</button><span className="muted">{ids.length} selected</span></div>
          <div className="tscroll">
            <table className="tbl">
              <thead><tr><th>Take part</th><th>{mode === 'zones' ? 'Zone' : 'Participant'}</th></tr></thead>
              <tbody>
                {items.map((z) => (
                  <tr key={z.id} style={zone(z.color)}>
                    <td><input type="checkbox" checked={z.id in picked} onChange={(e) => { const n = { ...picked }; if (e.target.checked) n[z.id] = 0; else delete n[z.id]; setPicked(n); }} aria-label={`Include ${z.name}`} /></td>
                    <td><span className="zone-dot" /> {z.name}</td>
                    
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {error && <Alert>{error}</Alert>}
      <div className="actions"><button className="btn sm" onClick={create} disabled={ids.length < 2}>Create session</button><button className="btn ghost sm" onClick={onCancel}>Cancel</button></div>
    </section>
  );
}

function SessionResults({ k, code, onBack, notify }: { k: string; code: string; onBack: () => void; notify: Notify }) {
  const [d, setD] = useState<SessionDetail | null>(null);
  useEffect(() => {
    let dead = false;
    const load = async () => { try { const r = await adminApi<SessionDetail>(k, `/api/admin/sessions/${code}`); if (!dead) setD(r); } catch (e) { if (!dead) notify('err', (e as Error).message); } };
    load();
    const t = setInterval(() => { if (!d || d.status === 'active') load(); }, 3000);
    return () => { dead = true; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);
  if (!d) return <p className="hint">Loading results…</p>;
  const noun = d.mode === 'zones' ? 'Zone' : 'Participant';
  let rank = 0;
  const ranked = d.results.map((r, i) => { if (i === 0 || r.total !== d.results[i - 1].total || r.tb !== d.results[i - 1].tb) rank = i + 1; return { ...r, rank }; });
  let arank = 0;
  const aud = d.audienceRows.map((r, i) => { if (i === 0 || r.points !== d.audienceRows[i - 1].points) arank = i + 1; return { ...r, rank: arank }; });
  const live = d.status === 'active';
  return (
    <>
      <button className="btn ghost sm" onClick={onBack}><Icon name="left" size={16} />All sessions</button>
      <section className="panel" style={{ marginTop: '1rem' }}>
        <div className="scard-head"><strong className="code">{d.code}</strong><span className="badge mode">{modeName(d.mode)}</span><span className={`badge ${d.status}`}>{live ? 'Live' : 'Ended'}</span></div>
        <p className="muted">{live ? `${PHASES[d.phase] ?? d.phase}${d.round ? ` · Round ${d.round}` : ''} · updates every few seconds` : `Ended ${fmt(d.endedAt ?? d.createdAt)}. These are the final results.`}</p>
        {live && d.joinCodes && (
          <details className="codes-box"><summary>Moderator PIN and join codes</summary>
            <p>Moderator PIN <strong>{d.pin}</strong></p>
            <ul>{d.joinCodes.map((j) => <li key={j.joinCode}><span>{j.name}</span><code>{j.joinCode}</code></li>)}</ul>
          </details>
        )}
        <h2>Accumulated results · {noun}s</h2>
        <p className="hint">The total adds Rounds 1 to 4. TB shows tie-break points, which only order entries that are level on the total.</p>
        <div className="tscroll">
          <table className="tbl results">
            <thead><tr><th>#</th><th>{noun}</th><th className="num">R1</th><th className="num">R2</th><th className="num">R3</th><th className="num">R4</th><th className="num">TB</th><th className="num">Total</th></tr></thead>
            <tbody>{ranked.map((r) => <tr key={r.teamId} style={zone(r.color)}><td>{r.rank}</td><td><span className="zone-dot" /> {r.name}</td><td className="num">{r.r1}</td><td className="num">{r.r2}</td><td className="num">{r.r3}</td><td className="num">{r.r4}</td><td className="num">{r.tb}</td><td className="num tot">{r.total}</td></tr>)}</tbody>
          </table>
        </div>
        <div className="actions"><button className="btn ghost sm" onClick={() => download(`results-${d.code}.csv`, csv([['Rank', noun, 'Round 1', 'Round 2', 'Round 3', 'Round 4', 'Tie-break', 'Total'], ...ranked.map((r) => [r.rank, r.name, r.r1, r.r2, r.r3, r.r4, r.tb, r.total])]))}>Download results (CSV)</button></div>
      </section>
      <section className="panel" style={{ marginTop: '1rem' }}>
        <h2>Audience results · {aud.length} with points</h2>
        {aud.length === 0 ? <p className="hint">No audience points yet.</p> : (
          <div className="tscroll tall">
            <table className="tbl results">
              <thead><tr><th>#</th><th>Name</th>{d.mode === 'zones' && <th>Zone</th>}<th>Phone</th><th className="num">Points</th></tr></thead>
              <tbody>{aud.slice(0, 200).map((r, i) => <tr key={i}><td>{r.rank}</td><td>{r.name}</td>{d.mode === 'zones' && <td>{r.zone}</td>}<td>{r.phone}</td><td className="num tot">{r.points}</td></tr>)}</tbody>
            </table>
          </div>
        )}
        {aud.length > 200 && <p className="hint">Showing the top 200. The download has everyone.</p>}
        <div className="actions"><button className="btn ghost sm" disabled={!aud.length} onClick={() => download(`audience-${d.code}.csv`, csv([['Rank', 'Name', ...(d.mode === 'zones' ? ['Zone'] : []), 'Phone', 'Points'], ...aud.map((r) => [r.rank, r.name, ...(d.mode === 'zones' ? [r.zone] : []), r.phone, r.points])]))}>Download audience (CSV)</button></div>
      </section>
    </>
  );
}

function SessionsTab({ k, data, notify }: TabProps) {
  const [list, setList] = useState<SessionSummary[] | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [made, setMade] = useState<CreatedSession | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const load = async () => { try { setList(await adminApi<SessionSummary[]>(k, '/api/admin/sessions')); } catch (e) { notify('err', (e as Error).message); } };
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function end(code: string) {
    try { await adminApi(k, `/api/admin/sessions/${code}`, 'DELETE'); notify('ok', `Session ${code} ended. Everyone was disconnected and the final results are saved.`); setConfirming(null); load(); } catch (e) { notify('err', (e as Error).message); }
  }
  if (view) return <SessionResults k={k} code={view} onBack={() => { setView(null); load(); }} notify={notify} />;
  return (
    <>
      {creating
        ? <CreateSession k={k} data={data} onCancel={() => setCreating(false)} onCreated={(c) => { setMade(c); setCreating(false); load(); }} />
        : <div className="actions" style={{ marginTop: 0 }}><button className="btn sm" onClick={() => { setMade(null); setCreating(true); }}><Icon name="plus" size={16} />New session</button></div>}
      {made && <><h2>Session created</h2><Codes made={made} notify={notify} /></>}
      <h2>Sessions</h2>
      {list === null ? <p className="hint">Loading…</p> : list.length === 0 ? <p className="hint">No sessions yet. Create one to get started.</p> : (
        <div className="stack-g">
          {list.map((s) => (
            <article key={s.code} className="scard">
              <div className="scard-head"><strong className="code">{s.code}</strong><span className="badge mode">{modeName(s.mode)}</span><span className={`badge ${s.status}`}>{s.status === 'active' ? 'Live' : 'Ended'}</span></div>
              <p className="muted">{s.status === 'active' ? `${PHASES[s.phase] ?? s.phase} · ${s.connected} of ${s.entries} ${s.mode === 'zones' ? 'teams' : 'participants'} connected · ${s.audience} in the audience` : `Ended ${fmt(s.endedAt ?? s.createdAt)}`}<br />Created {fmt(s.createdAt)}</p>
              <div className="actions">
                <button className="btn ghost sm" onClick={() => setView(s.code)}>{s.status === 'active' ? 'Results' : 'Final results'}</button>
                {s.status === 'active' && (confirming === s.code
                  ? <><button className="btn danger sm" onClick={() => end(s.code)}>Yes, end it now</button><button className="btn ghost sm" onClick={() => setConfirming(null)}>Keep running</button></>
                  : <button className="btn ghost sm danger-text" onClick={() => setConfirming(s.code)}>End session</button>)}
              </div>
              {confirming === s.code && <p className="hint">This disconnects everyone and closes the session. Final results are kept here.</p>}
            </article>
          ))}
        </div>
      )}
    </>
  );
}

function ParticipantsTab({ k, data, onData, notify }: TabProps) {
  const [rows, setRows] = useState<Participant[]>(data.participants);
  const [bulk, setBulk] = useState('');
  const [adding, setAdding] = useState(false);
  const edit = (i: number, name: string) => setRows(rows.map((r, j) => (j === i ? { ...r, name } : r)));
  function addMany() {
    const have = new Set(rows.map((r) => r.name.trim().toLowerCase()));
    const names = bulk.split(/[\n,]/).map((n) => n.trim().replace(/\s+/g, ' ')).filter((n) => n && !have.has(n.toLowerCase()) && have.add(n.toLowerCase()));
    setRows([...rows, ...names.map((name) => ({ id: uid(), name, color: '' }))]); setBulk(''); setAdding(false);
    notify('ok', names.length ? `${names.length} added. Remember to save.` : 'No new names to add.');
  }
  return (
    <section className="panel">
      <p className="hint">The people who can compete in participant sessions. Each gets a firm colour automatically and their own code when you create a participant session.</p>
      <div className="tscroll">
        <table className="tbl">
          <thead><tr><th>Colour</th><th>Participant name</th><th /></tr></thead>
          <tbody>
            {rows.map((p, i) => (
              <tr key={p.id}>
                <td>{p.color ? <span className="swatch" style={{ background: p.color }} title="Assigned automatically" /> : <small className="muted">On save</small>}</td>
                <td><input value={p.name} onChange={(e) => edit(i, e.target.value)} placeholder="Full name" aria-label="Participant name" /></td>
                <td className="end"><button className="icon-btn danger" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={`Delete ${p.name}`}><Icon name="trash" size={18} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p className="hint">No participants yet. Add the first one, or paste a list.</p>}
      {adding && (
        <div className="bulk"><label className="field"><span>One name per line (or separated by commas)</span><textarea value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'Ada Obi\nTunde Bello\nGrace Eze'} autoFocus /></label>
          <div className="actions"><button className="btn sm" onClick={addMany} disabled={!bulk.trim()}>Add these names</button><button className="btn ghost sm" onClick={() => setAdding(false)}>Cancel</button></div></div>
      )}
      <div className="actions">
        <button className="btn ghost sm" onClick={() => setRows([...rows, { id: uid(), name: '', color: '' }])}><Icon name="plus" size={16} />Add participant</button>
        <button className="btn ghost sm" onClick={() => setAdding(true)}>Add several</button>
        <button className="btn sm" onClick={() => save(notify, () => adminApi<Participant[]>(k, '/api/admin/participants', 'PUT', rows), (p) => { setRows(p); onData({ ...data, participants: p }); }, 'Participants saved.')}>Save participants</button>
        <span className="muted">{rows.length} in the list</span>
      </div>
    </section>
  );
}

export default function Admin() {
  const [key, setKey] = useState(sessionStorage.getItem('zq.admin') ?? '');
  const [data, setData] = useState<AdminData | null>(null);
  const [tab, setTab] = useState<Tab>('sessions');
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const notify: Notify = (kind, text) => { setToast({ kind, text }); setTimeout(() => setToast(null), 3500); };

  async function login() {
    setError('');
    try { setData(await adminApi<AdminData>(key, '/api/admin/data')); sessionStorage.setItem('zq.admin', key); } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => { if (key) login(); /* sign back in when a key is saved for this tab */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!data)
    return (
      <div className="site"><header className="topbar"><Brand /></header>
        <main className="page"><section className="card">
          <h1>Admin sign in</h1><p className="hint">Enter the admin key to manage zones, questions and sessions.</p>
          <label className="field"><span>Admin key</span><input type="password" value={key} onChange={(e) => setKey(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && login()} autoFocus /></label>
          {error && <Alert>{error}</Alert>}
          <button className="btn" onClick={login} disabled={!key}>Open admin</button>
        </section></main>
      </div>
    );
  const cur = NAV.find((n) => n.id === tab)!;
  const props: TabProps = { k: key, data, onData: setData, notify };
  const content: Record<Tab, ReactNode> = { sessions: <SessionsTab {...props} />, zones: <ZonesTab {...props} />, participants: <ParticipantsTab {...props} />, questions: <QuestionsTab {...props} />, settings: <SettingsTab {...props} /> };
  return (
    <div className="admin">
      <aside className="side">
        <Brand />
        <nav>{NAV.map((n) => <button key={n.id} className={`nav-btn${tab === n.id ? ' on' : ''}`} onClick={() => setTab(n.id)}><Icon name={n.icon} size={18} />{n.label}</button>)}</nav>
        <button className="nav-btn out" onClick={() => { sessionStorage.removeItem('zq.admin'); setData(null); }}><Icon name="logout" size={18} />Sign out</button>
      </aside>
      <main className="admin-main">
        <header className="page-head"><h1>{cur.label}</h1><p>{cur.desc}</p></header>
        <div key={tab}>{content[tab]}</div>
      </main>
      {toast && <div className={`toast ${toast.kind}`} role="status"><Icon name={toast.kind === 'ok' ? 'check' : 'alert'} size={18} />{toast.text}</div>}
    </div>
  );
}
