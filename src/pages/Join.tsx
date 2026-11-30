import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Field, Shell } from '../ui';
import { saveCreds, tryJoin } from '../lib/realtime';
import { useZones } from '../lib/api';
import type { JoinPayload } from '../../shared/types';

function useJoin(to: string) {
  const nav = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent, payload: JoinPayload) => {
    e.preventDefault();
    setBusy(true); setError('');
    const ack = await tryJoin(payload);
    setBusy(false);
    if (!ack.ok) return setError(ack.error);
    saveCreds(payload);
    nav(to);
  };
  return { error, busy, submit };
}

const Submit = ({ busy, error, children }: { busy: boolean; error: string; children: string }) => (
  <>
    {error && <Alert>{error}</Alert>}
    <button className="btn" disabled={busy}>{busy ? 'Checking…' : children}</button>
  </>
);

const upper = (v: string, n: number) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, n);

export function JoinTeam() {
  const { error, busy, submit } = useJoin('/play/team');
  const [joinCode, setCode] = useState('');
  return (
    <Shell title="Join your team" hint="Enter the 8-character code your zone received.">
      <form onSubmit={(e) => submit(e, { role: 'team', joinCode })}>
        <Field label="Team join code" note={`${joinCode.length}/8`}>
          <input className="code-input" value={joinCode} onChange={(e) => setCode(upper(e.target.value, 8))} placeholder="KZ7MBP4A" autoFocus />
        </Field>
        <Submit busy={busy || joinCode.length !== 8} error={error}>Join team</Submit>
      </form>
    </Shell>
  );
}

export function JoinModerator() {
  const { error, busy, submit } = useJoin('/play/moderator');
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  return (
    <Shell title="Moderator access" hint="Enter the session code and your 4-digit PIN.">
      <form onSubmit={(e) => submit(e, { role: 'moderator', code, pin })}>
        <Field label="Session code"><input className="code-input" value={code} onChange={(e) => setCode(upper(e.target.value, 6))} placeholder="KZ7MBP" autoFocus /></Field>
        <Field label="Moderator PIN"><input inputMode="numeric" type="password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="4 digits" /></Field>
        <Submit busy={busy || code.length !== 6 || pin.length !== 4} error={error}>Open moderator panel</Submit>
      </form>
    </Shell>
  );
}

export function JoinScreen() {
  const { error, busy, submit } = useJoin('/play/screen');
  const [code, setCode] = useState('');
  return (
    <Shell title="Big screen" hint="Open the full-screen display for your projector or TV.">
      <form onSubmit={(e) => submit(e, { role: 'screen', code })}>
        <Field label="Session code"><input className="code-input" value={code} onChange={(e) => setCode(upper(e.target.value, 6))} placeholder="KZ7MBP" autoFocus /></Field>
        <Submit busy={busy || code.length !== 6} error={error}>Open screen</Submit>
      </form>
    </Shell>
  );
}

export function JoinAudience() {
  const { error, busy, submit } = useJoin('/play/audience');
  const zones = useZones();
  const [f, setF] = useState({ code: '', fullName: '', zoneId: '', phone: '', dob: '' });
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const ready = f.code.length === 6 && f.fullName.trim().includes(' ') && f.zoneId && f.phone && f.dob;
  return (
    <Shell title="Join the audience" hint="Enter the session code shown on the big screen.">
      <form onSubmit={(e) => submit(e, { role: 'audience', ...f })}>
        <Field label="Session code"><input className="code-input" value={f.code} onChange={(e) => set('code')(upper(e.target.value, 6))} placeholder="KZ7MBP" autoFocus /></Field>
        <Field label="Full name (first and last)" note="Use your real name, not a nickname. Winners are identified by it.">
          <input value={f.fullName} onChange={(e) => set('fullName')(e.target.value)} placeholder="Chiamaka Okonkwo" autoComplete="name" />
        </Field>
        <Field label="Zone">
          <select value={f.zoneId} onChange={(e) => set('zoneId')(e.target.value)}>
            <option value="">Choose your zone</option>
            {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>
        </Field>
        <Field label="Phone number"><input inputMode="tel" value={f.phone} onChange={(e) => set('phone')(e.target.value)} placeholder="0803 123 4567" autoComplete="tel" /></Field>
        <Field label="Date of birth"><input type="date" value={f.dob} onChange={(e) => set('dob')(e.target.value)} /></Field>
        <Submit busy={busy || !ready} error={error}>Join as audience</Submit>
      </form>
    </Shell>
  );
}
