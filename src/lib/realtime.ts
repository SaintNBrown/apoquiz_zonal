import { useEffect, useState } from 'react';
import { connect } from './base';
import type { Ack, GameState, JoinAck, JoinPayload, Lobby, TeamInfo } from '../../shared/types';

const socket = connect({ autoConnect: false });
const KEY = 'zq.creds';

export const saveCreds = (p: JoinPayload) => sessionStorage.setItem(KEY, JSON.stringify(p));
export const loadCreds = (role: JoinPayload['role']): JoinPayload | null => {
  try {
    const p = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as JoinPayload | null;
    return p && p.role === role ? p : null;
  } catch { return null; }
};
export const clearCreds = () => sessionStorage.removeItem(KEY);

/** Validates credentials on a throwaway connection so forms can show errors in place. */
export function tryJoin(payload: JoinPayload): Promise<JoinAck> {
  return new Promise((resolve) => {
    const probe = connect({ forceNew: true, timeout: 5000 });
    const done = (a: JoinAck) => { probe.disconnect(); resolve(a); };
    probe.on('connect', () => probe.emit('join', payload, done));
    probe.on('connect_error', () => done({ ok: false, error: 'Cannot reach the quiz server. Check your connection.' }));
  });
}

export const sendAnswer = (choice: number) => new Promise<Ack>((r) => socket.emit('answer', choice, r));
export const sendPick = (n: number) => new Promise<Ack>((r) => socket.emit('pick', n, r));
export const sendPredict = (order: string[]) => new Promise<Ack>((r) => socket.emit('predict', order, r));
export const sendReact = (e: string) => socket.emit('react', e);
export const onReaction = (cb: (e: string[]) => void) => { socket.on('reaction', cb); return () => { socket.off('reaction', cb); }; };
export const sendMod = (action: string) => new Promise<Ack>((r) => socket.emit('mod', action, r));

export type Status = 'connecting' | 'online' | 'offline' | 'error';

export function useRealtime(payload: JoinPayload | null) {
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [team, setTeam] = useState<TeamInfo | undefined>();
  const [game, setGame] = useState<GameState | null>(null);
  const [offset, setOffset] = useState(0);
  const [me, setMe] = useState<number | null>(null);
  const [correct, setCorrect] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('connecting');
  const [error, setError] = useState('');
  const key = JSON.stringify(payload);

  useEffect(() => {
    if (!payload) return;
    const join = () =>
      socket.emit('join', payload, (a: JoinAck) => {
        if (a.ok) { setLobby(a.lobby); setTeam(a.team); setStatus('online'); }
        else { setError(a.error); setStatus('error'); }
      });
    const onLobby = (l: Lobby) => setLobby(l);
    const onGame = (g: GameState) => { setGame(g); setOffset(g.serverNow - Date.now()); };
    const onMod = (m: { correct: string | null }) => setCorrect(m.correct);
    const onMe = (m: { points: number }) => setMe(m.points);
    const onEnded = () => { socket.disconnect(); clearCreds(); setError('This session has been ended by the admin. Thank you for taking part!'); setStatus('error'); };
    const onDown = () => setStatus('offline');
    socket.on('connect', join);
    socket.on('lobby', onLobby);
    socket.on('game', onGame);
    socket.on('modinfo', onMod);
    socket.on('ended', onEnded);
    socket.on('me', onMe);
    socket.on('disconnect', onDown);
    socket.connect();
    return () => {
      socket.off('connect', join);
      socket.off('lobby', onLobby);
      socket.off('game', onGame);
      socket.off('modinfo', onMod);
      socket.off('ended', onEnded);
      socket.off('me', onMe);
      socket.off('disconnect', onDown);
      socket.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { lobby, team, game, offset, correct, me, status, error };
}
