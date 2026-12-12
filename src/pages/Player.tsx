import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Alert, zone } from '../ui';
import { Icon } from '../icons';
import { Bars, Options, Ring, Rules, SpinBoard, TileGrid, useCountdown, BigCount, Confetti, RankPicker, ReactionBar, LeaderList } from '../game';
import { sendAnswer, sendPick, sendPredict } from '../lib/realtime';
import { joinNames, roundLabel, words } from '../config';
import { Failure, PlayerFrame, Teams, useRoom } from './roomShared';
import { useCountdownSound, useSoundPref } from '../sound';
import type { GameState, Lobby, TeamInfo } from '../../shared/types';

function Player({ game, lobby, offset, team, soundOn }: { game: GameState; lobby: Lobby | null; offset: number; team?: TeamInfo; soundOn: boolean }) {
  const [pick, setPick] = useState<{ k: string; c: number } | null>(null);
  const [msg, setMsg] = useState('');
  const left = useCountdown(game.endsAt, offset);
  const qk = `${game.round}-${game.index}`;
  const chosen = pick && pick.k === qk ? pick.c : null;
  const teams = game.standings.map((s) => ({ id: s.teamId, name: s.name, color: s.color }));
  const active = teams.find((t) => t.id === game.activeTeamId);
  const myTurn = !!team && team.id === game.activeTeamId;
  const inTiebreak = game.round !== 5 || !team || !!game.tiebreak?.teamIds.includes(team.id);
  const canAnswer = (!team || game.round !== 2 || myTurn) && inTiebreak;
  useCountdownSound(left, game.seconds, game.phase === 'question' && canAnswer, soundOn);
  const tiedNames = teams.filter((t) => game.tiebreak?.teamIds.includes(t.id)).map((t) => t.name);
  const w = words(game.mode);

  async function choose(c: number) {
    if (chosen !== null || left <= 0 || !canAnswer) return;
    setMsg(''); setPick({ k: qk, c });
    const a = await sendAnswer(c);
    if (!a.ok) { setPick(null); setMsg(a.error); }
  }
  async function pickTile(n: number) { const a = await sendPick(n); if (!a.ok) setMsg(a.error); }

  const err = msg && <Alert>{msg}</Alert>;
  switch (game.phase) {
    case 'lobby':
      return <><h1>You’re in</h1><p className="hint waiting"><i className="pulse" />Waiting for the moderator to start the next round.</p>{lobby && <Teams lobby={lobby} />}</>;
    case 'intro':
      return <><h1>{roundLabel(game.round)}</h1><Rules round={game.round} rules={game.rules} mode={game.mode} /></>;
    case 'predict':
      return team
        ? <><h1>The audience is predicting</h1><p className="hint waiting"><i className="pulse" />Fans are ranking the {w.ts}. Round {game.round} starts soon.</p></>
        : <><h1>Who will win Round {game.round}?</h1><RankPicker mode={game.mode} teams={teams} onSubmit={async (o) => { const a = await sendPredict(o); return a.ok ? null : a.error; }} /></>;
    case 'leaderboard':
      return <><h1>Audience leaderboard</h1><LeaderList rows={(game.leaderboard ?? []).slice(0, 10)} /></>;
    case 'spin':
      return <><h1>Drawing the order</h1><SpinBoard teams={teams} order={game.order ?? []} spinAt={game.spinAt ?? 0} offset={offset} size={260} /></>;
    case 'pick':
      return (
        <>
          <h1 style={zone(active?.color)}>{myTurn ? 'Your turn: choose a tile' : `${active?.name} is choosing a tile`}</h1>
          {err}
          <TileGrid tiles={game.tiles ?? []} teams={teams} onPick={myTurn ? pickTile : undefined} />
        </>
      );
    case 'question':
      if (!game.question) return null;
      return (
        <>
          <div className="qhead"><span className="muted">{game.round === 2 ? `Tile · ${active?.name}` : game.round === 5 ? 'Tie-breaker question' : `Question ${game.index + 1} of ${game.total}`}</span><Ring left={left} total={game.seconds} /></div>
          <p className="qtext">{game.question.text}</p>
          {game.round === 2 && !myTurn && team && <Alert kind="info">{active?.name} is answering this one.</Alert>}
          {game.round === 5 && !inTiebreak && <Alert kind="info">This tie-breaker is for {joinNames(tiedNames)}. Watch the big screen.</Alert>}
          <Options options={game.question.options} chosen={chosen} onPick={choose} locked={!canAnswer} />
          {err}
          {chosen !== null && <p className="hint waiting"><i className="pulse" />Answer locked. Waiting for the reveal.</p>}
        </>
      );
    case 'reveal': {
      if (!game.question || !game.reveal) return null;
      const mine = game.reveal.teams.find((t) => t.teamId === team?.id);
      const other = game.reveal.teams[0];
      const choice = mine ? mine.choice : team ? null : chosen;
      const ok = team ? mine?.correct : choice === game.reveal.correct;
      return (
        <>
          <p className="qtext">{game.question.text}</p>
          <Options options={game.question.options} chosen={choice} correct={game.reveal.correct} />
          {team && !mine
            ? game.round === 5 ? <Alert kind="info">The tie-breaker was between {joinNames(tiedNames)}.</Alert> : <Alert kind={other.correct ? 'success' : 'info'}>{active?.name} {other.correct ? `got it right (+${other.points})` : 'missed this one'}.</Alert>
            : <div className={`verdict ${ok ? 'good' : 'bad'}`}><Icon name={ok ? 'check' : 'x'} size={22} />{choice === null || choice === undefined ? 'No answer in time. 0 points.' : ok ? `Correct${mine ? `, +${mine.points} points` : ''}` : 'Not this time. 0 points.'}</div>}
        </>
      );
    }
    case 'select':
    case 'between':
      return <><h1>{game.phase === 'select' ? `Next ${w.t} coming up` : `${teams.find((t) => t.id === game.r4?.teamId)?.name} finished`}</h1><p className="hint waiting"><i className="pulse" />Waiting for the moderator.</p></>;
    case 'play':
      return (
        <>
          <h1 style={zone(active?.color)}>{team?.id === game.activeTeamId ? `Your ${w.t} is on the clock` : `${active?.name} is on the clock`}</h1>
          <BigCount left={left} />
          <p className="hint">{team?.id === game.activeTeamId ? 'Shout your answers out loud. The moderator is listening.' : 'Answers are spoken out loud this round. Watch the big screen.'}</p>
        </>
      );
    case 'results':
      return <><h1>{roundLabel(game.round)} results</h1><Bars standings={game.round === 5 ? game.roundStandings.filter((s) => game.tiebreak?.teamIds.includes(s.teamId)) : game.roundStandings} field="round" /></>;
    case 'final':
      return <><Confetti /><h1>Champions: {game.standings[0]?.name}</h1><Bars standings={game.standings} /></>;
  }
}

export function TeamRoom() {
  const { creds, rt } = useRoom('team');
  const sound = useSoundPref('zq.sound.phone', false);
  if (!creds) return <Navigate to="/join/team" replace />;
  if (rt.status === 'error') return <Failure message={rt.error} to="/join/team" />;
  return (
    <PlayerFrame sound={sound} who={rt.team?.name ?? 'Joining…'} color={rt.team?.color} round={rt.game?.round ? roundLabel(rt.game.round) : undefined} offline={rt.status === 'offline'}>
      {rt.game && <Player game={rt.game} lobby={rt.lobby} offset={rt.offset} team={rt.team} soundOn={sound[0]} />}
    </PlayerFrame>
  );
}

export function AudienceRoom() {
  const { creds, rt } = useRoom('audience');
  const sound = useSoundPref('zq.sound.phone', false);
  if (!creds) return <Navigate to="/join/audience" replace />;
  if (rt.status === 'error') return <Failure message={rt.error} to="/join/audience" />;
  const name = creds.role === 'audience' ? creds.fullName : '';
  return (
    <PlayerFrame sound={sound} who={name} round={rt.game?.round ? roundLabel(rt.game.round) : 'Audience'} offline={rt.status === 'offline'} points={rt.me ?? 0} footer={<ReactionBar />}>
      {rt.game && <Player game={rt.game} lobby={rt.lobby} offset={rt.offset} soundOn={sound[0]} />}
    </PlayerFrame>
  );
}
