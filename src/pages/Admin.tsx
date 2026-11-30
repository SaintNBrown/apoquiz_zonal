import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Brand, zone } from '../ui';
import { Icon } from '../icons';
import { adminApi } from '../lib/api';
import { ROUND_NAMES } from '../config';
import type { AdminData, CreatedSession, Question, RoundNo, Settings, Zone } from '../../shared/types';

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
type Tab = 'session' | 'zones' | 'questions' | 'settings';
type Notify = (kind: 'ok' | 'err', text: string) => void;
interface TabProps { k: string; data: AdminData; onData: (d: AdminData) => void; notify: Notify }

const NAV: { id: Tab; label: string; icon: string; desc: string }[] = [
  { id: 'session', label: 'New session', icon: 'play', desc: 'Pick the zones taking part and generate the codes for a live quiz.' },
  { id: 'zones', label: 'Zones', icon: 'pin', desc: 'Add, rename and remove zones. Each zone gets its own firm colour automatically.' },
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
  const [round, setRound] = useState<RoundNo>(2);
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
  const limit = round === 2 ? st.round2.count : round === 3 ? st.round3.tiles : st.round4.count;
  return (
    <>
      <div className="seg" role="tablist">{([2, 3, 4] as RoundNo[]).map((r) => <button key={r} role="tab" aria-selected={round === r} className={round === r ? 'on' : ''} onClick={() => setRound(r)}>Round {r}<small>{ROUND_NAMES[r]}</small></button>)}</div>
      <p className="hint">{mine.filter((q) => q.active).length} active. The first {limit} active questions are used{round === 3 ? ', one per tile' : round === 4 ? ' for each team' : ''}. Use the arrows to reorder.</p>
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
  { g: 'round2', title: 'Round 2 · Quick Fire', note: 'Timed multiple choice. Faster correct answers score more.', fields: [['count', 'Number of questions'], ['seconds', 'Seconds per question'], ['maxPoints', 'Points for an instant correct answer'], ['minPercent', 'Points at the last second (%)']] },
  { g: 'round3', title: 'Round 3 · Tile Blitz', note: 'Teams take turns choosing tiles. Each tile holds a question.', fields: [['tiles', 'Number of tiles'], ['seconds', 'Seconds per tile question'], ['pointsPerTile', 'Default points per tile']] },
  { g: 'round4', title: 'Round 4 · Ultimate Challenge', note: 'One team at a time, answering out loud against the clock.', fields: [['count', 'Questions per team'], ['seconds', 'Seconds on the clock'], ['pointsPerCorrect', 'Points per correct answer']] },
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

function SessionTab({ k, data }: TabProps) {
  const [picked, setPicked] = useState<Record<string, number>>(Object.fromEntries(data.zones.map((z) => [z.id, 0])));
  const [made, setMade] = useState<CreatedSession | null>(null);
  const [error, setError] = useState('');
  const active = (r: number) => data.questions.filter((q) => q.round === r && q.active).length;
  const ids = Object.keys(picked);
  async function create() {
    setError('');
    try { setMade(await adminApi<CreatedSession>(k, '/api/sessions', 'POST', { teams: ids.map((zoneId) => ({ zoneId, startPoints: picked[zoneId] })) })); } catch (e) { setError((e as Error).message); }
  }
  if (made)
    return (
      <section className="panel">
        <div className="kpis"><div><b>{made.code}</b><span>session code</span></div><div><b>{made.pin}</b><span>moderator PIN</span></div></div>
        <table className="tbl"><thead><tr><th>Zone</th><th>Team join code</th><th className="end">Starting points</th></tr></thead>
          <tbody>{made.teams.map((t) => <tr key={t.zoneId}><td>{t.name}</td><td><code>{t.joinCode}</code></td><td className="end">{t.startPoints}</td></tr>)}</tbody></table>
        <button className="btn ghost sm" onClick={() => setMade(null)}>Create another session</button>
      </section>
    );
  return (
    <section className="panel">
      <p className="hint">Active questions: Round 2 has {active(2)}, Round 3 has {active(3)}, Round 4 has {active(4)}. Round 1 is played offline, so enter each zone’s Round 1 score as its starting points.</p>
      <table className="tbl">
        <thead><tr><th>Take part</th><th>Zone</th><th className="end">Round 1 points</th></tr></thead>
        <tbody>
          {data.zones.map((z) => (
            <tr key={z.id} style={zone(z.color)}>
              <td><input type="checkbox" checked={z.id in picked} onChange={(e) => { const n = { ...picked }; if (e.target.checked) n[z.id] = 0; else delete n[z.id]; setPicked(n); }} aria-label={`Include ${z.name}`} /></td>
              <td><span className="zone-dot" /> {z.name}</td>
              <td className="end"><input type="number" min={0} disabled={!(z.id in picked)} value={picked[z.id] ?? 0} onChange={(e) => setPicked({ ...picked, [z.id]: Number(e.target.value) })} aria-label={`${z.name} Round 1 points`} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && <Alert>{error}</Alert>}
      <button className="btn sm" onClick={create} disabled={ids.length < 2}>Create session</button>
    </section>
  );
}

export default function Admin() {
  const [key, setKey] = useState(sessionStorage.getItem('zq.admin') ?? '');
  const [data, setData] = useState<AdminData | null>(null);
  const [tab, setTab] = useState<Tab>('session');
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
  const content: Record<Tab, ReactNode> = { session: <SessionTab {...props} />, zones: <ZonesTab {...props} />, questions: <QuestionsTab {...props} />, settings: <SettingsTab {...props} /> };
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
