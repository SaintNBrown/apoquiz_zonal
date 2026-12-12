import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';

/* Countdown sounds, made with the Web Audio API (no audio files).
   Quiet until time is getting short, then a calm "caution" tick, then a sharper rising "danger" beep, then a buzzer at zero. */
let ctx: AudioContext | null = null;
export function audioCtx(): AudioContext | null {
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  return ctx;
}
export async function unlockAudio(): Promise<boolean> {
  const c = audioCtx();
  if (!c) return false;
  if (c.state !== 'running') { try { await c.resume(); } catch { /* needs a tap first */ } }
  return c.state === 'running';
}

type Wave = OscillatorType;
function beep(freq: number, dur: number, type: Wave, vol: number, delay = 0, endFreq?: number) {
  const c = audioCtx();
  if (!c || c.state !== 'running') return;
  const t = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.03);
}

/** Seconds left at which each stage begins. Longer clocks start warning a little earlier. */
export const levels = (total: number) => ({ caution: Math.max(10, Math.ceil(total * 0.25)), danger: Math.max(5, Math.ceil(total * 0.1)) });
export type Stage = 'calm' | 'caution' | 'danger' | 'end';
export const stageFor = (left: number, total: number): Stage => {
  const l = levels(total);
  return left <= 0 ? 'end' : left <= l.danger ? 'danger' : left <= l.caution ? 'caution' : 'calm';
};

export function playTick(left: number, total: number) {
  const stage = stageFor(left, total);
  if (stage === 'caution') beep(620, 0.14, 'triangle', 0.2);
  else if (stage === 'danger') {
    const f = 900 + (levels(total).danger - left) * 90; // climbs as the last seconds run out
    beep(f, 0.09, 'square', 0.2);
    beep(f, 0.09, 'square', 0.2, 0.2);
    if (left <= 3) beep(f * 1.12, 0.09, 'square', 0.22, 0.4);
  } else if (stage === 'end') {
    beep(210, 0.55, 'sawtooth', 0.3, 0, 120);
    beep(210, 0.7, 'sawtooth', 0.3, 0.6, 100);
  }
}

export function useSoundPref(key: string, def: boolean): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(() => { try { const v = localStorage.getItem(key); return v === null ? def : v === '1'; } catch { return def; } });
  const set = (v: boolean) => { setOn(v); try { localStorage.setItem(key, v ? '1' : '0'); } catch { /* private mode */ } };
  return [on, set];
}

export function useAudioReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const check = () => setReady(audioCtx()?.state === 'running');
    check();
    const t = setInterval(check, 500);
    const unlock = () => { void unlockAudio().then(check); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => { clearInterval(t); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, []);
  return ready;
}

/** Plays a tick whenever the visible number goes down, only while the countdown is live. */
export function useCountdownSound(left: number, total: number, active: boolean, enabled: boolean) {
  const prev = useRef<number | null>(null);
  useEffect(() => {
    if (!active || !enabled) { prev.current = null; return; }
    const p = prev.current;
    prev.current = left;
    if (p === null || left >= p) return;
    playTick(left, total);
  }, [left, total, active, enabled]);
}

export function SoundToggle({ on, set, compact }: { on: boolean; set: (v: boolean) => void; compact?: boolean }) {
  const ready = useAudioReady();
  const blocked = on && !ready;
  async function click() {
    if (!on) { set(true); if (await unlockAudio()) beep(740, 0.12, 'triangle', 0.18); }
    else if (blocked) { if (await unlockAudio()) beep(740, 0.12, 'triangle', 0.18); }
    else set(false);
  }
  const label = blocked ? 'Tap to enable sound' : on ? 'Sound on' : 'Sound off';
  return (
    <button type="button" className={`sound-btn${blocked ? ' blocked' : ''}${on && !blocked ? ' on' : ''}${compact ? ' compact' : ''}`} onClick={click} aria-pressed={on && !blocked} aria-label={label} title="Countdown sounds">
      <Icon name={on ? 'volume' : 'mute'} size={18} />{!compact && <span>{label}</span>}
    </button>
  );
}
