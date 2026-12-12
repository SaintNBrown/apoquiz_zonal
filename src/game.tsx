import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from './icons';
import { zone } from './ui';
import { onReaction, sendReact } from './lib/realtime';
import { words } from './config';
import type { BreakdownRow, LeaderRow, Mode, PredictBoard, Standing, TileInfo } from '../shared/types';

export function useNow(offset: number, every = 200) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now + offset;
}
export const useCountdown = (endsAt: number, offset: number) => Math.max(0, Math.ceil((endsAt - useNow(offset)) / 1000));

const LETTERS = 'ABCDEF';
export function Options({ options, chosen, correct, onPick, locked }: { options: string[]; chosen?: number | null; correct?: number; onPick?: (i: number) => void; locked?: boolean }) {
  return (
    <div className="opts">
      {options.map((o, i) => {
        const state = correct === undefined ? (chosen === i ? 'picked' : '') : i === correct ? 'right' : chosen === i ? 'wrong' : 'dim';
        const inner = <><b>{LETTERS[i]}</b><span>{o}</span>{state === 'right' && <Icon name="check" size={20} />}{state === 'wrong' && <Icon name="x" size={20} />}</>;
        return onPick
          ? <button type="button" key={i} className={`opt ${state}`} disabled={locked || (chosen !== null && chosen !== undefined)} onClick={() => onPick(i)}>{inner}</button>
          : <div key={i} className={`opt ${state}`}>{inner}</div>;
      })}
    </div>
  );
}

export function Ring({ left, total, size = 84 }: { left: number; total: number; size?: number }) {
  const r = size / 2 - 6, c = 2 * Math.PI * r, frac = total ? Math.min(1, left / total) : 0;
  return (
    <div className={`ring${left <= 5 ? ' hot' : ''}`} style={{ width: size, height: size, fontSize: size * 0.38 }}>
      <svg viewBox={`0 0 ${size} ${size}`}>
        <circle className="ring-bg" cx={size / 2} cy={size / 2} r={r} />
        <circle className="ring-fg" cx={size / 2} cy={size / 2} r={r} strokeDasharray={c} strokeDashoffset={c * (1 - frac)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span>{left}</span>
    </div>
  );
}

export const BigCount = ({ left }: { left: number }) => (
  <div className={`bigcount ${left <= 5 ? 'hot' : left <= 15 ? 'warn' : ''}`}><span>{left}</span><small>seconds</small></div>
);

export function Bars({ standings, field = 'total', dark }: { standings: Standing[]; field?: 'total' | 'round'; dark?: boolean }) {
  const max = Math.max(1, ...standings.map((s) => s[field]));
  return (
    <ol className={`bars${dark ? ' on-dark' : ''}`}>
      {standings.map((s, i) => (
        <li key={s.teamId} style={zone(s.color)}>
          <span className="rank">{i + 1}</span><strong>{s.name}</strong>
          <span className="track"><i style={{ width: `${(s[field] / max) * 100}%` }} /></span>
          <em>{field === 'round' ? `+${s.round}` : s.total}{field === 'round' && <small>{s.total} total</small>}</em>
        </li>
      ))}
    </ol>
  );
}

type W = ReturnType<typeof words>;
const RULES: Record<number, (r: { questions: number; seconds: number }, w: W) => string[]> = {
  5: (r, w) => [`One extra question, ${r.seconds} seconds on the clock`, `Only the ${w.ts} who are level answer it`, 'The fastest correct answer wins the tie', 'These points only break ties. They don’t change the totals'],
  1: (r, w) => [`${r.questions} questions, ${r.seconds} seconds each`, `Every ${w.t} sees each question at the same moment`, 'Pick an answer and it locks. Faster correct answers earn more points', 'A wrong answer or no answer earns 0'],
  2: (r, w) => [`${r.questions} questions, ${r.seconds} seconds each`, `Every ${w.t} sees each question at the same moment`, 'Pick an answer and it locks. Faster correct answers earn more points', 'A wrong answer or no answer earns 0'],
  3: (r, w) => [`${r.questions} tiles, each hiding a question`, `The wheel decides the order the ${w.ts} play in`, `On your turn, choose a tile and answer within ${r.seconds} seconds`, 'A correct answer wins the tile’s points'],
  4: (r, w) => [`One ${w.t} at a time, ${r.seconds} seconds on the clock`, `Up to ${r.questions} questions appear on screen`, 'Shout your answers. The moderator marks each Correct or Skip', 'Skipped questions come back around. No penalty for wrong answers'],
};
export function Rules({ round, rules, mode }: { round: number; rules: { questions: number; seconds: number }; mode?: Mode }) {
  return (
    <ol className="steps">
      {(RULES[round] ?? RULES[1])(rules, words(mode)).map((t, i) => <li key={i}><b>{i + 1}</b><span>{t}</span></li>)}
    </ol>
  );
}

export function TileGrid({ tiles, teams, onPick, cols }: { tiles: TileInfo[]; teams: { id: string; color: string }[]; onPick?: (n: number) => void; cols?: number }) {
  return (
    <div className="tiles" style={cols ? ({ ['--cols' as string]: cols } as React.CSSProperties) : undefined}>
      {tiles.map((t) => {
        const owner = teams.find((x) => x.id === t.takenBy);
        const cls = !t.takenBy ? '' : t.correct === undefined ? 'live' : t.correct ? 'won' : 'lost';
        const mark = t.correct === undefined ? null : <Icon name={t.correct ? 'check' : 'x'} size={16} />;
        return onPick && !t.takenBy
          ? <button type="button" key={t.n} className="tile" onClick={() => onPick(t.n)}>{t.n}</button>
          : <div key={t.n} className={`tile ${cls}`} style={zone(owner?.color)}>{t.n}{mark}</div>;
      })}
    </div>
  );
}

const STEP = 5000, SPIN = 3600;
export function SpinBoard({ teams, order, spinAt, offset, size = 340 }: { teams: { id: string; name: string; color: string }[]; order: string[]; spinAt: number; offset: number; size?: number }) {
  const now = useNow(offset), n = teams.length, sector = 360 / n;
  const el = order.length ? now - spinAt : -1;
  const step = el < 0 ? -1 : Math.min(order.length - 1, Math.floor(el / STEP));
  const shown = el < 0 ? 0 : order.filter((_, k) => el >= k * STEP + SPIN).length;
  const idx = (id: string) => teams.findIndex((t) => t.id === id);
  const deg = step < 0 ? 0 : 360 * 6 * (step + 1) - (idx(order[step]) + 0.5) * sector;
  const pt = (a: number, r: number) => `${r * Math.cos((a * Math.PI) / 180)} ${r * Math.sin((a * Math.PI) / 180)}`;
  return (
    <div className="spin">
      <div className="wheel" style={{ width: size, maxWidth: '100%', aspectRatio: '1 / 1' }}>
        <i className="pointer" />
        <svg viewBox="-102 -102 204 204" style={{ transform: `rotate(${deg}deg)`, transition: step < 0 ? 'none' : `transform ${SPIN}ms cubic-bezier(.12,.7,.15,1)` }}>
          {teams.map((t, k) => {
            const a0 = k * sector - 90, a1 = (k + 1) * sector - 90, mid = a0 + sector / 2;
            return (
              <g key={t.id}>
                <path d={`M0 0 L${pt(a0, 98)} A98 98 0 ${sector > 180 ? 1 : 0} 1 ${pt(a1, 98)}Z`} fill={t.color} stroke="#fff" strokeWidth="1.5" />
                <text transform={`rotate(${mid}) translate(60 0)`} textAnchor="middle" dominantBaseline="middle" fontSize={Math.max(3.5, 10.5 * Math.min(1, 9 / n))} fontWeight="700" fill="#fff">{t.name}</text>
              </g>
            );
          })}
          <circle r="9" fill="#fff" />
        </svg>
      </div>
      <ol className="order">
        {teams.map((_, k) => {
          const t = k < shown ? teams.find((x) => x.id === order[k]) : undefined;
          return <li key={k} className={t ? 'on' : ''} style={zone(t?.color)}><b>{k + 1}</b><span>{t ? t.name : '…'}</span></li>;
        })}
      </ol>
    </div>
  );
}

export function Confetti() {
  const pieces = useMemo(() => Array.from({ length: 80 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 5, dur: 4 + Math.random() * 4, rot: Math.random() * 360,
    color: ['#2F86F6', '#94C8FF', '#1A66DB', '#FFFFFF', '#5AA9FF', '#F5B83D'][i % 6],
  })), []);
  return <div className="confetti" aria-hidden>{pieces.map((p, i) => <i key={i} style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, background: p.color, transform: `rotate(${p.rot}deg)` }} />)}</div>;
}

export const EMOJIS = ['👏', '🔥', '❤️', '😂', '🚀', '⭐', '💯', '😮', '🙏'];

/** Floating emoji reactions on the big screen. */
export function Reactions() {
  const [items, setItems] = useState<{ id: number; e: string; x: number }[]>([]);
  useEffect(() => onReaction((es) => {
    const add = es.map((e) => ({ id: Math.random(), e, x: 4 + Math.random() * 92 }));
    setItems((p) => [...p, ...add].slice(-40));
    setTimeout(() => setItems((p) => p.filter((x) => !add.includes(x))), 4200);
  }), []);
  return <div className="reactions" aria-hidden>{items.map((i) => <span key={i.id} style={{ left: `${i.x}%` }}>{i.e}</span>)}</div>;
}

export function ReactionBar() {
  return (
    <div className="reactbar" role="group" aria-label="Send a reaction">
      {EMOJIS.map((e) => <button key={e} type="button" onClick={() => sendReact(e)} aria-label={`React ${e}`}>{e}</button>)}
    </div>
  );
}

/** Audience ranks everyone: tap in order from 1st place down. */
export function RankPicker({ teams, onSubmit, mode }: { teams: { id: string; name: string; color: string }[]; onSubmit: (order: string[]) => Promise<string | null>; mode?: Mode }) {
  const w = words(mode);
  const [order, setOrder] = useState<string[]>([]);
  const [state, setState] = useState<{ kind: 'err' | 'ok'; text: string } | null>(null);
  const toggle = (id: string) => { setState(null); setOrder((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id])); };
  async function submit() {
    const err = await onSubmit(order);
    setState(err ? { kind: 'err', text: err } : { kind: 'ok', text: 'Prediction locked in. You can change it until voting closes.' });
  }
  return (
    <>
      <p className="hint">Tap the {w.ts} from first place to last. Tap a {w.t} again to remove it.</p>
      <ol className="rankpick">
        {teams.map((t) => {
          const r = order.indexOf(t.id);
          return <li key={t.id}><button type="button" className={`rk${r >= 0 ? ' on' : ''}`} style={zone(t.color)} onClick={() => toggle(t.id)}><b>{r >= 0 ? r + 1 : ''}</b><span>{t.name}</span></button></li>;
        })}
      </ol>
      {state && <div className={`alert ${state.kind === 'ok' ? 'success' : 'error'}`}>{state.text}</div>}
      <div className="mark-row"><button type="button" className="btn ghost" onClick={() => { setOrder([]); setState(null); }}>Clear</button><button type="button" className="btn" disabled={order.length !== teams.length} onClick={submit}>Lock in</button></div>
    </>
  );
}

export function PredictBoardView({ predict, teams }: { predict: PredictBoard; teams: { id: string; name: string; color: string }[] }) {
  const max = Math.max(1, ...predict.board.map((b) => b.points));
  return (
    <ol className="pboard">
      {predict.board.map((b, i) => {
        const t = teams.find((x) => x.id === b.teamId);
        return (
          <li key={b.teamId} style={zone(t?.color)}>
            <span className="rank">{i + 1}</span>
            <div><strong>{t?.name}</strong><span className="track"><i style={{ width: `${(b.points / max) * 100}%` }} /></span>
              <div className="counts-row">{b.counts.map((c, k) => <small key={k}>{k + 1}{['st', 'nd', 'rd'][k] ?? 'th'}: <b>{c}</b></small>)}</div></div>
            <em>{b.points}<small>weighted pts</small></em>
          </li>
        );
      })}
    </ol>
  );
}

export function LeaderList({ rows, dark }: { rows: LeaderRow[]; dark?: boolean }) {
  if (!rows.length) return <p className={dark ? 'muted-l' : 'hint'}>No audience points yet.</p>;
  return (
    <ol className={`leader${dark ? ' on-dark' : ''}`}>
      {rows.map((r, i) => (
        <li key={i} className={r.rank <= 3 ? `top${r.rank}` : ''}>
          <span className="rk-n">{r.rank}</span>
          <span className="who-l"><strong>{r.name}</strong><small>{r.zone ? `${r.zone} · ` : ''}····{r.phone}</small></span>
          <b>{r.points}</b>
        </li>
      ))}
    </ol>
  );
}

/** Accumulated results across Rounds 1 to 4. A TB column appears once tie-break points exist. */
export function BreakdownTable({ rows, label, dark, startRank = 1 }: { rows: BreakdownRow[]; label: string; dark?: boolean; startRank?: number }) {
  let rank = startRank;
  const showTb = rows.some((r) => r.tb > 0);
  return (
    <table className={`btable${dark ? ' on-dark' : ''}`}>
      <thead><tr><th>#</th><th>{label}</th><th>R1</th><th>R2</th><th>R3</th><th>R4</th>{showTb && <th title="Tie-break points">TB</th>}<th>Total</th></tr></thead>
      <tbody>
        {rows.map((r, i) => {
          if (i > 0 && r.total !== rows[i - 1].total) rank = startRank + i;
          return (
            <tr key={r.teamId} style={zone(r.color)}>
              <td className="rk-n">{rank}</td><td className="nm"><span className="zone-dot" />{r.name}</td>
              <td>{r.r1}</td><td>{r.r2}</td><td>{r.r3}</td><td>{r.r4}</td>{showTb && <td>{r.tb}</td>}<td className="tot">{r.total}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
