import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Brand, Shell } from '../ui';
import { Bars, Clock, Options, Rules, useCountdown } from '../game';
import { clearCreds, loadCreds, sendAnswer, sendMod, useRealtime } from '../lib/realtime';
import { config } from '../config';
import type { GameState, JoinPayload, Lobby } from '../../shared/types';

function useRoom(role: JoinPayload['role']) {
  const creds = loadCreds(role);
  return { creds, rt: useRealtime(creds) };
}

function Failure({ message, to }: { message: string; to: string }) {
  const nav = useNavigate();
  return (
    <Shell title="Can’t join this session" back={null}>
      <p className="error">{message}</p>
      <button className="btn" onClick={() => { clearCreds(); nav(to); }}>Try again</button>
    </Shell>
  );
}

const Teams = ({ lobby, onDark }: { lobby: Lobby; onDark?: boolean }) => (
  <ul className={`teams${onDark ? ' on-dark' : ''}`}>
    {lobby.teams.map((t) => (
      <li key={t.id} style={{ ['--zone' as string]: t.color }}>
        <span className="zone-dot" /><strong>{t.name}</strong>
        <em className={t.connected ? 'live' : ''}>{t.connected ? 'Connected' : 'Waiting'}</em>
      </li>
    ))}
  </ul>
);
const Offline = ({ status }: { status: string }) => (status === 'offline' ? <p className="banner">Connection lost. Reconnecting…</p> : null);

/** What a team member or audience member sees during a round. */
function Player({ game, offset, teamId }: { game: GameState; offset: number; teamId?: string }) {
  const [pick, setPick] = useState<{ i: number; c: number } | null>(null);
  const [msg, setMsg] = useState('');
  const left = useCountdown(game.endsAt, offset);
  const chosen = pick && pick.i === game.index ? pick.c : null;
  const mine = game.reveal?.teams.find((t) => t.teamId === teamId);

  async function choose(c: number) {
    if (chosen !== null || left <= 0) return;
    setMsg(''); setPick({ i: game.index, c });
    const a = await sendAnswer(c);
    if (!a.ok) { setPick(null); setMsg(a.error); }
  }

  if (game.phase === 'intro') return <Rules round={game.round} {...game.rules} />;
  if (game.phase === 'results') return <><h2>Round {game.round} results</h2><Bars standings={game.standings} /></>;
  if (game.phase === 'question' && game.question)
    return (
      <>
        <p className="progress">Question {game.index + 1} of {game.total}</p>
        <Clock left={left} />
        <p className="qtext">{game.question.text}</p>
        <Options options={game.question.options} chosen={chosen} onPick={choose} />
        {msg && <p className="error">{msg}</p>}
        {chosen !== null && <p className="hint">Answer locked. Waiting for the reveal.</p>}
      </>
    );
  if (game.phase === 'reveal' && game.question && game.reveal) {
    const choice = mine ? mine.choice : chosen;
    const ok = teamId ? mine?.correct : choice === game.reveal.correct;
    return (
      <>
        <p className="qtext">{game.question.text}</p>
        <Options options={game.question.options} chosen={choice} correct={game.reveal.correct} />
        <p className={`verdict ${ok ? 'good' : 'bad'}`}>
          {choice === null || choice === undefined ? 'No answer in time. 0 points.' : ok ? `Correct${mine ? `, +${mine.points} points` : ''}` : 'Not this time. 0 points.'}
        </p>
      </>
    );
  }
  return <p className="hint">Waiting for the moderator to start Round 1.</p>;
}

export function TeamRoom() {
  const { creds, rt } = useRoom('team');
  if (!creds) return <Navigate to="/join/team" replace />;
  if (rt.status === 'error') return <Failure message={rt.error} to="/join/team" />;
  return (
    <Shell title={rt.team ? rt.team.name : 'Joining…'} hint="You’re in. Keep this screen open." back={null}>
      <Offline status={rt.status} />
      {rt.game && <Player game={rt.game} offset={rt.offset} teamId={rt.team?.id} />}
      {rt.game?.phase === 'lobby' && rt.lobby && <><h2>Teams in this session</h2><Teams lobby={rt.lobby} /></>}
    </Shell>
  );
}

export function AudienceRoom() {
  const { creds, rt } = useRoom('audience');
  if (!creds) return <Navigate to="/join/audience" replace />;
  if (rt.status === 'error') return <Failure message={rt.error} to="/join/audience" />;
  const name = creds.role === 'audience' ? creds.fullName.split(' ')[0] : '';
  return (
    <Shell title={`Welcome, ${name}`} hint="Answer along with the teams to earn audience points." back={null}>
      <Offline status={rt.status} />
      {rt.game && <Player game={rt.game} offset={rt.offset} />}
      {rt.game?.phase === 'lobby' && rt.lobby && <p className="stat"><strong>{rt.lobby.audience}</strong> in the audience</p>}
    </Shell>
  );
}

export function ModeratorRoom() {
  const { creds, rt } = useRoom('moderator');
  const [msg, setMsg] = useState('');
  if (!creds) return <Navigate to="/join/moderator" replace />;
  if (rt.status === 'error') return <Failure message={rt.error} to="/join/moderator" />;
  const g = rt.game;
  const run = async (action: string) => { const a = await sendMod(action); setMsg(a.ok ? '' : a.error); };
  const last = g ? g.index >= g.total - 1 : false;
  const primary =
    g?.phase === 'lobby' || g?.phase === 'results' ? ['startRound1', g.phase === 'results' ? 'Replay Round 1' : 'Start Round 1']
    : g?.phase === 'intro' ? ['next', 'Show first question']
    : g?.phase === 'question' ? ['reveal', 'Reveal answer now']
    : g?.phase === 'reveal' ? ['next', last ? 'Show results' : 'Next question'] : null;
  return (
    <Shell title="Moderator panel" hint={`Session ${rt.lobby?.code ?? ''}`} back={null}>
      <Offline status={rt.status} />
      {rt.lobby && <p className="stat"><strong>{rt.lobby.teams.filter((t) => t.connected).length}</strong> of {rt.lobby.teams.length} teams connected · <strong>{rt.lobby.audience}</strong> in the audience</p>}
      {g && g.phase !== 'lobby' && g.phase !== 'results' && <p className="stat">Question {Math.max(g.index + 1, 0)} of {g.total}{g.phase === 'question' ? ` · ${g.answered} of ${g.connectedTeams} teams answered` : ''}</p>}
      {rt.correct && <p className="banner">Correct answer: <strong>{rt.correct}</strong></p>}
      {g?.question && <p className="qtext small">{g.question.text}</p>}
      {msg && <p className="error">{msg}</p>}
      {primary && <button className="btn" onClick={() => run(primary[0])}>{primary[1]}</button>}
      {g && g.phase !== 'lobby' && <button className="btn ghost" onClick={() => run('reset')}>End round and return to lobby</button>}
      {rt.lobby && <><h2>Teams</h2><Teams lobby={rt.lobby} /></>}
    </Shell>
  );
}

function ScreenGame({ game, offset }: { game: GameState; offset: number }) {
  const left = useCountdown(game.endsAt, offset);
  const names = new Map(game.standings.map((s) => [s.teamId, s]));
  return (
    <main className="stage game">
      {game.phase === 'intro' && <div className="rules big"><Rules round={game.round} {...game.rules} /></div>}
      {game.phase === 'question' && game.question && (
        <>
          <p className="stage-label">Question {game.index + 1} of {game.total} · {game.answered} of {game.connectedTeams} teams answered</p>
          <p className="qtext huge">{game.question.text}</p>
          <Options options={game.question.options} />
          <Clock left={left} />
        </>
      )}
      {game.phase === 'reveal' && game.question && game.reveal && (
        <>
          <p className="stage-label">Correct answer</p>
          <p className="answer-chip">{game.question.options[game.reveal.correct]}</p>
          <p className="stage-label">{game.reveal.audience.right} of {game.reveal.audience.total} in the audience got it right</p>
          <div className="tcards">
            {game.reveal.teams.map((t) => {
              const s = names.get(t.teamId);
              return (
                <div key={t.teamId} className={`tcard ${t.correct ? 'good' : 'bad'}`} style={{ ['--zone' as string]: s?.color }}>
                  <strong>{s?.name}</strong>
                  <span>{t.choice === null ? 'No answer' : game.question!.options[t.choice]}</span>
                  <b>{t.correct ? `+${t.points}` : '0'}</b>
                </div>
              );
            })}
          </div>
          <Bars standings={game.standings} dark />
        </>
      )}
      {game.phase === 'results' && (
        <div className="results">
          <div><h1>Round {game.round} results</h1><Bars standings={game.standings} dark /></div>
          <div><h2>Top audience</h2><ol className="top">{game.topAudience.map((a) => <li key={a.name}><span>{a.name}</span><b>{a.points}</b></li>)}</ol></div>
        </div>
      )}
    </main>
  );
}

export function ScreenLobby() {
  const { creds, rt } = useRoom('screen');
  if (!creds) return <Navigate to="/join/screen" replace />;
  if (rt.status === 'error') return <Failure message={rt.error} to="/join/screen" />;
  if (rt.game && rt.game.phase !== 'lobby') return <ScreenGame game={rt.game} offset={rt.offset} />;
  const lobby = rt.lobby;
  const ready = lobby?.teams.filter((t) => t.connected).length ?? 0;
  return (
    <main className="stage">
      <header><Brand light /><div className="counts"><span><b>{ready}</b> teams ready</span><span><b>{lobby?.audience ?? 0}</b> audience</span></div></header>
      <section className="stage-main">
        <div>
          <p className="stage-label">Enter this session code on your device</p>
          <div className="ticket" aria-label={`Session code ${lobby?.code}`}>{(lobby?.code ?? '······').split('').map((c, i) => <span key={i}>{c}</span>)}</div>
          <p className="stage-url">{location.host}</p>
          <p className="stage-steps">Open the address, choose your role, enter the code.</p>
        </div>
        <div className="qr"><QRCodeSVG value={`${location.origin}/join/audience`} size={200} /><p>Audience: scan to join</p></div>
      </section>
      {lobby && <footer><p className="stage-label">{ready} of {lobby.teams.length} {config.eventTitle} teams connected</p><Teams lobby={lobby} onDark /></footer>}
      <Link className="exit" to="/" onClick={clearCreds}>Exit</Link>
    </main>
  );
}
