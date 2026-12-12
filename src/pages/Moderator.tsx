import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Alert, Shell, zone } from '../ui';
import { Icon } from '../icons';
import { sendMod } from '../lib/realtime';
import { ROUND_NAMES, joinNames, ordinal, roundLabel, words } from '../config';
import { Failure, Teams, useRoom } from './roomShared';

export function ModeratorRoom() {
  const { creds, rt } = useRoom('moderator');
  const [msg, setMsg] = useState('');
  const [skipTb, setSkipTb] = useState(false);
  useEffect(() => setSkipTb(false), [rt.game?.phase, rt.game?.round]);
  if (!creds) return <Navigate to="/join/moderator" replace />;
  if (rt.status === 'error') return <Failure message={rt.error} to="/join/moderator" />;
  const g = rt.game;
  const w = words(g?.mode ?? rt.lobby?.mode);
  const run = async (action: string) => { const a = await sendMod(action); setMsg(a.ok ? '' : a.error); };
  const Btn = ({ a, children, kind = '' }: { a: string; children: string; kind?: string }) => <button className={`btn ${kind}`} onClick={() => run(a)}>{children}</button>;
  const nameOf = (id?: string) => g?.standings.find((s) => s.teamId === id)?.name ?? '';
  const connected = rt.lobby?.teams.filter((t) => t.connected).length ?? 0;
  const lastStep = g ? g.index >= g.total - 1 : false;

  const controls = () => {
    if (!g) return null;
    switch (g.phase) {
      case 'lobby':
      case 'results':
        return (
          <>
            {g.phase === 'results' && (g.round === 2 || g.round === 5) && !skipTb && (
              <div className="tbcard">
                <h2>Tie-breaker?</h2>
                <p className="hint">{g.ties.length ? `Level on points: ${g.ties.map((t) => `${ordinal(t.rank)} place, ${joinNames(t.names)}`).join('. ')}.` : `Nobody is level right now. You can still add a question for everyone.`} {g.tiebreak?.unused ?? 0} unused tie-breaking question{(g.tiebreak?.unused ?? 0) === 1 ? '' : 's'}.</p>
                <div className="stack-sm">
                  {g.ties.map((t) => <Btn key={t.rank} a={`tiebreak:${t.rank}`}>{`Add a question for ${ordinal(t.rank)} place: ${joinNames(t.names)}`}</Btn>)}
                  <Btn a="tiebreak:all" kind="ghost">{`Add a question for every ${w.t}`}</Btn>
                  <button className="btn text" onClick={() => setSkipTb(true)}>No tie-breaker, continue</button>
                </div>
              </div>
            )}
            {g.phase === 'results' && <><Btn a="final">Show the champion</Btn><Btn a="standings" kind="ghost">Show overall standings</Btn><Btn a="leaderboard" kind="ghost">Show the audience leaderboard</Btn></>}
            <h2>Start a round</h2>
            <div className="stack-sm">
              {[1, 2, 3, 4].map((r) => <Btn key={r} a={`start:${r}`} kind={g.done.includes(r) ? 'ghost' : ''}>{`${g.done.includes(r) ? 'Replay' : 'Start'} Round ${r} · ${ROUND_NAMES[r]}`}</Btn>)}
            </div>
          </>
        );
      case 'intro': return <><Btn a="next">{g.round === 5 ? 'Ask the tie-breaker' : g.round === 3 ? 'Go to the wheel' : g.round === 4 ? `Choose a ${w.t}` : 'Show first question'}</Btn>{g.round !== 5 && <Btn a="predict" kind="ghost">Open audience prediction</Btn>}</>;
      case 'predict': return <Btn a="closePredict">Close voting and show the rules</Btn>;
      case 'leaderboard':
      case 'standings': return <Btn a="next">Back to results</Btn>;
      case 'spin': return g.order?.length ? <Btn a="next">Start Tile Blitz</Btn> : <Btn a="spin">Spin the wheel</Btn>;
      case 'pick': return <><p className="hint">{nameOf(g.activeTeamId)} is choosing a tile.</p><Btn a="randomTile" kind="ghost">Pick a random tile for them</Btn></>;
      case 'question': return <Btn a="reveal">Reveal answer now</Btn>;
      case 'reveal': return <Btn a="next">{g.round === 3 ? (lastStep ? 'Show results' : 'Next turn') : lastStep ? 'Show results' : 'Next question'}</Btn>;
      case 'select':
        return (
          <>
            <h2>Which {w.t} plays next?</h2>
            <div className="stack-sm">
              {g.standings.map((s) => {
                const played = g.r4?.played.includes(s.teamId);
                return <button key={s.teamId} className="btn ghost team-btn" style={zone(s.color)} disabled={played} onClick={() => run(`team:${s.teamId}`)}><span className="zone-dot" />{s.name}{played ? ' (played)' : ''}</button>;
              })}
            </div>
          </>
        );
      case 'play':
        return (
          <>
            <div className="mark-row"><button className="btn good" onClick={() => run('correct')}><Icon name="check" size={20} />Correct</button><button className="btn ghost" onClick={() => run('skip')}><Icon name="skip" size={18} />Skip</button></div>
            <Btn a="endPlay" kind="ghost">Stop the clock</Btn>
          </>
        );
      case 'between': return <Btn a="next">{g.r4 && g.r4.played.length >= g.total ? 'Show results' : `Next ${w.t}`}</Btn>;
      case 'final': return <p className="hint">The champion is on the big screen.</p>;
    }
  };

  return (
    <Shell title="Moderator panel" hint={`Session ${rt.lobby?.code ?? ''}${g?.round ? ` · ${roundLabel(g.round)}` : ''}`} back={null}>
      {rt.status === 'offline' && <Alert kind="info">Connection lost. Reconnecting…</Alert>}
      <div className="kpis">
        <div><b>{connected}</b><span>of {rt.lobby?.teams.length ?? 0} {w.ts}</span></div>
        <div><b>{rt.lobby?.audience ?? 0}</b><span>in the audience</span></div>
        {g?.phase === 'question' && [1, 2, 5].includes(g.round) && <div><b>{g.answered}</b><span>of {g.connectedTeams} answered</span></div>}
        {g?.phase === 'play' && g.r4 && <div><b>{g.r4.correct}</b><span>correct · {g.r4.remaining} left</span></div>}
      </div>
      {rt.correct && <Alert kind="success">{g?.phase === 'play' ? 'Answer' : 'Correct answer'}: <strong>{rt.correct}</strong></Alert>}
      {g?.question && <p className="qtext small">{g.question.text}</p>}
      {g?.phase === 'play' && g.r4?.question && <p className="qtext">{g.r4.question}</p>}
      {msg && <Alert>{msg}</Alert>}
      <div className="stack-sm">{controls()}</div>
      {g && g.phase !== 'lobby' && <button className="btn text danger" onClick={() => window.confirm('Reset the whole session back to the lobby and starting points?') && run('reset')}>Reset session</button>}
      {rt.lobby && <><h2>{w.Ts}</h2><Teams lobby={rt.lobby} /></>}
    </Shell>
  );
}
