import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Brand, zone } from '../ui';
import { Icon } from '../icons';
import { Bars, BigCount, BreakdownTable, Confetti, LeaderList, Options, PredictBoardView, Reactions, Ring, Rules, SpinBoard, TileGrid, useCountdown } from '../game';
import { clearCreds } from '../lib/realtime';
import { config, roundLabel, words } from '../config';
import { Failure, Teams, useRoom } from './roomShared';
import { SoundToggle, useCountdownSound, useSoundPref } from '../sound';
import type { BreakdownRow, GameState, LeaderRow, Lobby } from '../../shared/types';

/** Shows the leaderboard 20 at a time, rotating automatically so the whole top 100 gets its moment. */
function LeaderPages({ rows }: { rows: LeaderRow[] }) {
  const size = 20, pages = Math.max(1, Math.ceil(rows.length / size));
  const [p, setP] = useState(0);
  useEffect(() => { if (pages < 2) return; const t = setInterval(() => setP((x) => (x + 1) % pages), 8000); return () => clearInterval(t); }, [pages]);
  return (
    <>
      <LeaderList rows={rows.slice(p * size, p * size + size)} dark />
      {pages > 1 && <p className="muted-l">Showing {p * size + 1} to {Math.min(rows.length, (p + 1) * size)} of {rows.length}</p>}
    </>
  );
}

function BreakdownPages({ rows, label }: { rows: BreakdownRow[]; label: string }) {
  const size = 10, pages = Math.max(1, Math.ceil(rows.length / size));
  const [p, setP] = useState(0);
  useEffect(() => { if (pages < 2) return; const t = setInterval(() => setP((x) => (x + 1) % pages), 8000); return () => clearInterval(t); }, [pages]);
  return (
    <>
      <BreakdownTable rows={rows.slice(p * size, p * size + size)} label={label} startRank={p * size + 1} dark />
      {pages > 1 && <p className="muted-l">Showing {p * size + 1} to {Math.min(rows.length, (p + 1) * size)} of {rows.length}</p>}
    </>
  );
}

function Top({ round, lobby, sound }: { round?: number; lobby: Lobby | null; sound: [boolean, (v: boolean) => void] }) {
  const w = words(lobby?.mode);
  const ready = lobby?.teams.filter((t) => t.connected).length ?? 0;
  return (
    <header className="stage-top">
      <Brand light />
      {!!round && <span className="round-chip">{roundLabel(round)}</span>}
      <div className="counts"><SoundToggle on={sound[0]} set={sound[1]} /><span><b>{ready}</b> {w.ts}</span><span><b>{lobby?.audience ?? 0}</b> audience</span></div>
    </header>
  );
}

function ScreenGame({ game, lobby, offset, sound }: { game: GameState; lobby: Lobby | null; offset: number; sound: [boolean, (v: boolean) => void] }) {
  const w = words(game.mode);
  const left = useCountdown(game.endsAt, offset);
  useCountdownSound(left, game.seconds, game.phase === 'question' || game.phase === 'play', sound[0]);
  const teams = game.standings.map((s) => ({ id: s.teamId, name: s.name, color: s.color }));
  const active = teams.find((t) => t.id === game.activeTeamId);
  const q = game.question;
  const rv = game.reveal;
  let body: ReactNode = null;
  let mini = false;

  switch (game.phase) {
    case 'intro':
      body = <div className="glass narrow"><span className="eyebrow">How it works</span><h1>{roundLabel(game.round)}</h1>{game.round === 5 && <p className="tb-names">{teams.filter((t) => game.tiebreak?.teamIds.includes(t.id)).map((t) => t.name).join(' · ')}</p>}<Rules round={game.round} rules={game.rules} mode={game.mode} /></div>;
      break;
    case 'predict':
      body = (
        <>
          <span className="eyebrow">Audience prediction</span>
          <h1>How does the audience rank the {w.ts}?</h1>
          <p className="muted-l">Every voter ranks all {teams.length} {w.ts}. Weighted points show the likely leader. Just for fun.</p>
          {game.predict && <PredictBoardView predict={game.predict} teams={teams} />}
          <div className="counts big"><span><b>{game.predict?.votes ?? 0}</b> votes cast</span><span><b>{lobby?.audience ?? 0}</b> audience connected</span></div>
        </>
      );
      break;
    case 'leaderboard': {
      const rows = game.leaderboard ?? [];
      body = (
        <>
          <span className="eyebrow">{roundLabel(game.round)}{rows.length ? ` · Rewards to the top ${rows.length}` : ''}</span>
          <h1>Audience leaderboard</h1>
          {rows[0] && <div className="glass champ-row"><Icon name="trophy" size={44} /><div><span className="eyebrow">Audience champion</span><h2>{rows[0].name}</h2></div><b>{rows[0].points}</b></div>}
          <LeaderPages rows={rows} />
        </>
      );
      break;
    }
    case 'spin':
      body = <><h1>Drawing the {w.t} order</h1><SpinBoard teams={teams} order={game.order ?? []} spinAt={game.spinAt ?? 0} offset={offset} size={420} /></>;
      break;
    case 'pick':
      body = <><div className="turn" style={zone(active?.color)}><span className="zone-dot" />{active?.name}<small>choose a tile</small></div><TileGrid tiles={game.tiles ?? []} teams={teams} cols={Math.max(3, Math.ceil(Math.sqrt(game.tiles?.length ?? 9)))} /></>;
      mini = true;
      break;
    case 'question':
      if (!q) break;
      body = (
        <>
          <div className="progress"><i style={{ width: `${(game.index / Math.max(1, game.total)) * 100}%` }} /></div>
          <div className="q-top"><span className="eyebrow">{game.round === 3 ? `${active?.name} is answering` : game.round === 5 ? 'Tie-breaker' : `Question ${game.index + 1} of ${game.total}`} · {game.round === 3 ? '' : `${game.answered} of ${game.connectedTeams} answered`}</span><Ring left={left} total={game.seconds} size={120} /></div>
          <p className="qtext huge">{q.text}</p>
          <Options options={q.options} />
        </>
      );
      mini = true;
      break;
    case 'reveal':
      if (!q || !rv) break;
      body = (
        <>
          <span className="eyebrow">Correct answer</span>
          <p className="answer-chip"><Icon name="check" size={36} />{q.options[rv.correct]}</p>
          <p className="muted-l">{rv.audience.right} of {rv.audience.total} in the audience got it right</p>
          <div className="tcards">
            {rv.teams.map((t) => {
              const s = teams.find((x) => x.id === t.teamId);
              return (
                <div key={t.teamId} className={`tcard ${t.correct ? 'good' : 'bad'}`} style={zone(s?.color)}>
                  <strong>{s?.name}</strong>
                  <span>{t.choice === null ? 'No answer' : q.options[t.choice]}</span>
                  <b>{t.correct ? `+${t.points}` : '0'}</b>
                </div>
              );
            })}
          </div>
        </>
      );
      mini = true;
      break;
    case 'select':
      body = <><h1>Next {w.t}</h1><div className="tcards">{teams.map((t) => <div key={t.id} className={`tcard ${game.r4?.played.includes(t.id) ? 'bad' : 'good'}`} style={zone(t.color)}><strong>{t.name}</strong><span>{game.r4?.played.includes(t.id) ? 'Played' : 'Ready'}</span></div>)}</div></>;
      break;
    case 'play':
      body = (
        <>
          <div className="turn" style={zone(active?.color)}><span className="zone-dot" />{active?.name}<small>{game.r4?.correct} correct · {game.r4?.remaining} left</small></div>
          <p className="qtext huge">{game.r4?.question ?? 'All questions answered!'}</p>
          <BigCount left={left} />
        </>
      );
      break;
    case 'between': {
      const s = game.roundStandings.find((x) => x.teamId === game.r4?.teamId);
      body = <><span className="eyebrow">Time</span><h1 style={zone(s?.color)}>{s?.name}</h1><p className="answer-chip">{game.r4?.correct} correct · +{s?.round} points</p></>;
      break;
    }
    case 'results':
      body = (
        <div className="results-grid">
          <div className="glass"><span className="eyebrow">Round complete</span><h1>{roundLabel(game.round)} results</h1><Bars standings={game.round === 5 ? game.roundStandings.filter((s) => game.tiebreak?.teamIds.includes(s.teamId)) : game.roundStandings} field="round" dark /></div>
          <div className="glass"><span className="eyebrow">Audience</span><h2>Top audience</h2>{!!game.prediction?.total && <p className="muted-l pred">Audience predictions: <b>{Math.round((game.prediction.right / game.prediction.total) * 100)}%</b> ({game.prediction.right} of {game.prediction.total}) picked the round winner. Just for fun.</p>}<ol className="top">{game.topAudience.length ? game.topAudience.map((a) => <li key={a.name}><span>{a.name}</span><b>{a.points}</b></li>) : <li><span>No audience points yet</span></li>}</ol></div>
        </div>
      );
      break;
    case 'standings':
      body = (
        <div className="glass wide">
          <span className="eyebrow">Accumulated results · Rounds 1 to 4</span>
          <h1>Overall standings</h1>
          <BreakdownPages rows={game.breakdown ?? []} label={w.T} />
        </div>
      );
      break;
    case 'final': {
      const champ = game.standings[0];
      const aud = game.topAudience[0];
      body = (
        <div className="results-grid">
          <div className="champion" style={zone(champ?.color)}><Icon name="trophy" size={72} /><span className="eyebrow">Champions</span><h1>{champ?.name}</h1><p className="answer-chip">{champ?.total} points</p></div>
          <div className="stack-g"><div className="glass"><span className="eyebrow">Final standings</span><Bars standings={game.standings} dark /></div>{aud && <div className="glass aud"><span className="eyebrow">Audience champion</span><h2>{aud.name}</h2><p>{aud.points} points</p></div>}</div>
        </div>
      );
      break;
    }
  }

  return (
    <div className="stage">
      <Top round={game.phase === 'final' ? 0 : game.round} lobby={lobby} sound={sound} />
      <main className="stage-body">{body}</main>
      {mini && <footer className="stage-foot">{game.standings.map((s) => <span key={s.teamId} className="pill" style={zone(s.color)}><i />{s.name}<b>{s.total}</b></span>)}</footer>}
      {game.phase === 'final' && <Confetti />}
      <Reactions />
    </div>
  );
}

export function ScreenLobby() {
  const { creds, rt } = useRoom('screen');
  const sound = useSoundPref('zq.sound.screen', true);
  if (!creds) return <Navigate to="/join/screen" replace />;
  if (rt.status === 'error') return <Failure message={rt.error} to="/join/screen" />;
  if (rt.game && rt.game.phase !== 'lobby') return <ScreenGame game={rt.game} lobby={rt.lobby} offset={rt.offset} sound={sound} />;
  const lobby = rt.lobby;
  const ready = lobby?.teams.filter((t) => t.connected).length ?? 0;
  return (
    <div className="stage">
      <Top lobby={lobby} sound={sound} />
      <main className="stage-body lobby">
        <div className="lobby-main">
          <div className="lobby-code">
            <span className="eyebrow">Enter this session code on your device</span>
            <div className="ticket" aria-label={`Session code ${lobby?.code}`}>{(lobby?.code ?? '······').split('').map((c, i) => <span key={i}>{c}</span>)}</div>
            <p className="stage-url">{location.host}</p>
            <p className="muted-l">Open the address, choose your role, then enter the code.</p>
          </div>
          <div className="qr"><QRCodeSVG value={`${location.origin}/join/audience`} size={190} /><p>Audience: scan to join</p></div>
        </div>
        {lobby && <div className="lobby-teams"><span className="eyebrow">{config.eventTitle} · {ready} of {lobby.teams.length} {words(lobby.mode).ts} connected</span><Teams lobby={lobby} onDark /></div>}
      </main>
      <Reactions />
      <Link className="exit" to="/" onClick={clearCreds}>Exit</Link>
    </div>
  );
}
