import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Field, Shell } from '../ui';
import { saveCreds, tryJoin } from '../lib/realtime';
import { useSessionMode, useZones } from '../lib/api';
import { codeError, validateAudience } from '../../shared/validate';
import type { JoinPayload, Mode } from '../../shared/types';

type Errors = Record<string, string>;

/** Shared submit logic: check the fields on the phone first, then let the server have the final say. */
function useJoin(to: string) {
  const nav = useNavigate();
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const run = async (e: FormEvent, local: Errors, payload: JoinPayload) => {
    e.preventDefault();
    setErrors(local);
    if (Object.keys(local).length) { queueMicrotask(() => document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()); return; }
    setBusy(true);
    const ack = await tryJoin(payload);
    setBusy(false);
    if (!ack.ok) { setErrors(ack.field ? { [ack.field]: ack.error } : { _: ack.error }); return; }
    saveCreds(payload);
    nav(to);
  };
  const clear = (k: string) => setErrors((p) => { if (!p[k] && !p._) return p; const n = { ...p }; delete n[k]; delete n._; return n; });
  return { errors, busy, run, clear };
}

const Submit = ({ busy, error, children }: { busy: boolean; error?: string; children: string }) => (
  <>
    {error && <Alert>{error}</Alert>}
    <button className="btn" disabled={busy} onMouseDown={(e) => e.preventDefault()}>{busy ? 'Checking…' : children}</button>
  </>
);

const upper = (v: string, n: number) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, n);
const lone = (field: string, msg: string | null): Errors => (msg ? { [field]: msg } : {});

export function JoinTeam({ mode }: { mode: Mode }) {
  const zoneMode = mode === 'zones';
  const label = zoneMode ? 'zone team code' : 'participant code';
  const { errors, busy, run, clear } = useJoin('/play/team');
  const [joinCode, setCode] = useState('');
  return (
    <Shell title={zoneMode ? 'Join as a zone team' : 'Join as a participant'} hint={zoneMode ? 'Enter the 8-character code your zone received.' : 'Enter your personal 8-character participant code.'}>
      <form onSubmit={(e) => run(e, lone('joinCode', codeError(label, 8, joinCode)), { role: 'team', joinCode, mode })} noValidate>
        <Field label={zoneMode ? 'Zone team code' : 'Participant code'} note={`${joinCode.length}/8`} error={errors.joinCode}>
          <input className="code-input" value={joinCode} aria-invalid={!!errors.joinCode} onChange={(e) => { setCode(upper(e.target.value, 8)); clear('joinCode'); }} placeholder="KZ7MBP4A" autoFocus autoCapitalize="characters" autoComplete="off" />
        </Field>
        <Submit busy={busy} error={errors._}>{zoneMode ? 'Join team' : 'Join as participant'}</Submit>
      </form>
    </Shell>
  );
}

export function JoinModerator() {
  const { errors, busy, run, clear } = useJoin('/play/moderator');
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const pinError = !pin ? 'Enter the 4-digit moderator PIN.' : !/^\d+$/.test(pin) ? 'The PIN uses digits only.' : pin.length !== 4 ? `The PIN has 4 digits. You entered ${pin.length}.` : null;
  return (
    <Shell title="Moderator access" hint="Enter the session code and your 4-digit PIN.">
      <form onSubmit={(e) => run(e, { ...lone('code', codeError('session code', 6, code)), ...lone('pin', pinError) }, { role: 'moderator', code, pin })} noValidate>
        <Field label="Session code" error={errors.code}><input className="code-input" value={code} aria-invalid={!!errors.code} onChange={(e) => { setCode(upper(e.target.value, 6)); clear('code'); }} placeholder="KZ7MBP" autoFocus autoCapitalize="characters" autoComplete="off" /></Field>
        <Field label="Moderator PIN" error={errors.pin}><input inputMode="numeric" type="password" value={pin} aria-invalid={!!errors.pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 4)); clear('pin'); }} placeholder="4 digits" autoComplete="off" /></Field>
        <Submit busy={busy} error={errors._}>Open moderator panel</Submit>
      </form>
    </Shell>
  );
}

export function JoinScreen() {
  const { errors, busy, run, clear } = useJoin('/play/screen');
  const [code, setCode] = useState('');
  return (
    <Shell title="Big screen" hint="Open the full-screen display for your projector or TV.">
      <form onSubmit={(e) => run(e, lone('code', codeError('session code', 6, code)), { role: 'screen', code })} noValidate>
        <Field label="Session code" error={errors.code}><input className="code-input" value={code} aria-invalid={!!errors.code} onChange={(e) => { setCode(upper(e.target.value, 6)); clear('code'); }} placeholder="KZ7MBP" autoFocus autoCapitalize="characters" autoComplete="off" /></Field>
        <Submit busy={busy} error={errors._}>Open screen</Submit>
      </form>
    </Shell>
  );
}

export function JoinAudience() {
  const { errors: server, busy, run, clear } = useJoin('/play/audience');
  const zones = useZones();
  const [f, setF] = useState({ code: '', fullName: '', zoneId: '', phone: '', dob: '' });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const mode = useSessionMode(f.code);
  const live = Object.fromEntries(validateAudience(f, mode).map((e) => [e.field, e.message]));
  const err = (k: string) => server[k] ?? (touched[k] || submitted ? live[k] : undefined);
  const set = (k: keyof typeof f) => (v: string) => { setF((p) => ({ ...p, [k]: v })); clear(k); };
  const blur = (k: string) => () => setTouched((p) => ({ ...p, [k]: true }));
  const bad = (k: string) => !!err(k);
  return (
    <Shell title="Join the audience" hint="Enter the session code shown on the big screen.">
      <form onSubmit={(e) => { setSubmitted(true); run(e, live, { role: 'audience', ...f, zoneId: mode === 'participants' ? '' : f.zoneId }); }} noValidate>
        <Field label="Session code" error={err('code')} note={mode ? (mode === 'participants' ? 'Participant session: you don’t need to choose a zone.' : 'Zone session: choose your zone below.') : undefined}>
          <input className="code-input" value={f.code} aria-invalid={bad('code')} onBlur={blur('code')} onChange={(e) => set('code')(upper(e.target.value, 6))} placeholder="KZ7MBP" autoFocus autoCapitalize="characters" autoComplete="off" />
        </Field>
        <Field label="Full name (first and last)" error={err('fullName')} note="Use your real name, not a nickname. Winners are identified by it.">
          <input value={f.fullName} aria-invalid={bad('fullName')} onBlur={blur('fullName')} onChange={(e) => set('fullName')(e.target.value)} placeholder="Chiamaka Okonkwo" autoComplete="name" />
        </Field>
        {mode !== 'participants' && (
          <Field label="Zone" error={err('zoneId')}>
            <select value={f.zoneId} aria-invalid={bad('zoneId')} onBlur={blur('zoneId')} onChange={(e) => set('zoneId')(e.target.value)}>
              <option value="">Choose your zone</option>
              {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="Phone number" error={err('phone')}>
          <input inputMode="tel" value={f.phone} aria-invalid={bad('phone')} onBlur={blur('phone')} onChange={(e) => set('phone')(e.target.value)} placeholder="0803 123 4567" autoComplete="tel" />
        </Field>
        <Field label="Date of birth" error={err('dob')}>
          <input type="date" value={f.dob} aria-invalid={bad('dob')} onBlur={blur('dob')} onChange={(e) => set('dob')(e.target.value)} />
        </Field>
        <Submit busy={busy} error={server._}>Join as audience</Submit>
      </form>
    </Shell>
  );
}
