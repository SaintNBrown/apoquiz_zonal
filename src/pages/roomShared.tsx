import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Brand, Shell, zone } from '../ui';
import { clearCreds, loadCreds, useRealtime } from '../lib/realtime';
import { SoundToggle } from '../sound';
import type { JoinPayload, Lobby } from '../../shared/types';

export function useRoom(role: JoinPayload['role']) {
  const creds = loadCreds(role);
  return { creds, rt: useRealtime(creds) };
}

export function Failure({ message, to }: { message: string; to: string }) {
  const nav = useNavigate();
  return (
    <Shell title={message.startsWith('This session has been ended') ? 'Session ended' : 'Can’t join this session'} back={null}>
      <Alert>{message}</Alert>
      <button className="btn" onClick={() => { clearCreds(); nav(message.startsWith('This session has been ended') ? '/' : to); }}>{message.startsWith('This session has been ended') ? 'Back to home' : 'Try again'}</button>
    </Shell>
  );
}

export const Teams = ({ lobby, onDark }: { lobby: Lobby; onDark?: boolean }) => (
  <ul className={`teams${onDark ? ' on-dark' : ''}`}>
    {lobby.teams.map((t) => (
      <li key={t.id} style={zone(t.color)}>
        <span className="zone-dot" /><strong>{t.name}</strong>
        <em className={t.connected ? 'live' : ''}>{t.connected ? 'Connected' : 'Waiting'}</em>
      </li>
    ))}
  </ul>
);

export function PlayerFrame({ who, color, round, offline, points, footer, sound, children }: { who: string; color?: string; round?: string; offline?: boolean; points?: number | null; footer?: ReactNode; sound?: [boolean, (v: boolean) => void]; children: ReactNode }) {
  return (
    <div className="site">
      <header className="topbar player-top">
        <Brand />
        <span className="who" style={zone(color)}><span className="zone-dot" />{who}</span>
        {points !== undefined && points !== null && <span className="points-chip">{points} pts</span>}
      </header>
      <main className="page">
        <div className="pill-row">{round ? <span className="round-pill">{round}</span> : <span />}{sound && <SoundToggle on={sound[0]} set={sound[1]} />}</div>
        {offline && <Alert kind="info">Connection lost. Reconnecting…</Alert>}
        <section className="card stack">{children}</section>
      </main>
      {footer}
    </div>
  );
}
