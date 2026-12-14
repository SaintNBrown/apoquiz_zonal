
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';

/**
 * Premium countdown audio.
 * Soft sine-wave tones, gentle envelopes and no harsh alarms.
 */

let ctx: AudioContext | null = null;

export function audioCtx(): AudioContext | null {
  if (!ctx) {
    const C =
      window.AudioContext ??
      (window as unknown as {
        webkitAudioContext?: typeof AudioContext;
      }).webkitAudioContext;

    if (!C) return null;
    ctx = new C();
  }

  return ctx;
}

export async function unlockAudio(): Promise<boolean> {
  const c = audioCtx();
  if (!c) return false;

  if (c.state !== 'running') {
    try {
      await c.resume();
    } catch {
      // Requires user interaction.
    }
  }

  return c.state === 'running';
}

type Wave = OscillatorType;

/**
 * Smooth premium tone generator.
 */
function tone(
  frequency: number,
  duration: number,
  volume = 0.09,
  delay = 0,
  endFrequency?: number
) {
  const c = audioCtx();
  if (!c || c.state !== 'running') return;

  const start = c.currentTime + delay;
  const oscillator = c.createOscillator();
  const gain = c.createGain();

  oscillator.type = 'sine';

  oscillator.frequency.setValueAtTime(frequency, start);

  if (endFrequency) {
    oscillator.frequency.exponentialRampToValueAtTime(
      endFrequency,
      start + duration
    );
  }

  // Smooth attack and release.
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(
    volume,
    start + Math.min(0.035, duration * 0.2)
  );

  gain.gain.setValueAtTime(
    volume,
    start + duration * 0.55
  );

  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    start + duration
  );

  oscillator.connect(gain);
  gain.connect(c.destination);

  oscillator.start(start);
  oscillator.stop(start + duration + 0.03);
}

/**
 * Countdown warning thresholds.
 */
export const levels = (total: number) => ({
  caution: Math.max(10, Math.ceil(total * 0.25)),
  danger: Math.max(5, Math.ceil(total * 0.1)),
});

export type Stage = 'calm' | 'caution' | 'danger' | 'end';

export const stageFor = (
  left: number,
  total: number
): Stage => {
  const l = levels(total);

  return left <= 0
    ? 'end'
    : left <= l.danger
      ? 'danger'
      : left <= l.caution
        ? 'caution'
        : 'calm';
};

/**
 * Soft countdown sounds.
 */
export function playTick(left: number, total: number) {
  const stage = stageFor(left, total);

  if (stage === 'caution') {
    // Gentle, warm notification.
    tone(660, 0.16, 0.065);
  }

  else if (stage === 'danger') {
    // Subtle pitch progression.
    const remaining = levels(total).danger - left;
    const frequency = 720 + remaining * 32;

    tone(frequency, 0.13, 0.075);
  }

  else if (stage === 'end') {
    // One soft, pleasant completion tone.
    tone(784, 0.42, 0.085);
  }
}

/**
 * Persist sound preferences.
 */
export function useSoundPref(
  key: string,
  def: boolean
): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      const v = localStorage.getItem(key);
      return v === null ? def : v === '1';
    } catch {
      return def;
    }
  });

  const set = (v: boolean) => {
    setOn(v);

    try {
      localStorage.setItem(key, v ? '1' : '0');
    } catch {
      // Private browsing mode.
    }
  };

  return [on, set];
}

/**
 * Detect whether browser audio is unlocked.
 */
export function useAudioReady() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const check = () => {
      setReady(audioCtx()?.state === 'running');
    };

    check();

    const t = setInterval(check, 500);

    const unlock = () => {
      void unlockAudio().then(check);
    };

    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    return () => {
      clearInterval(t);
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  return ready;
}

/**
 * Play a sound when the countdown number decreases.
 */
export function useCountdownSound(
  left: number,
  total: number,
  active: boolean,
  enabled: boolean
) {
  const prev = useRef<number | null>(null);

  useEffect(() => {
    if (!active || !enabled) {
      prev.current = null;
      return;
    }

    const p = prev.current;
    prev.current = left;

    if (p === null || left >= p) return;

    playTick(left, total);
  }, [left, total, active, enabled]);
}

/**
 * Sound toggle.
 */
export function SoundToggle({
  on,
  set,
  compact,
}: {
  on: boolean;
  set: (v: boolean) => void;
  compact?: boolean;
}) {
  const ready = useAudioReady();
  const blocked = on && !ready;

  async function click() {
    if (!on) {
      set(true);

      if (await unlockAudio()) {
        tone(740, 0.15, 0.065);
      }
    } else if (blocked) {
      if (await unlockAudio()) {
        tone(740, 0.15, 0.065);
      }
    } else {
      set(false);
    }
  }

  const label = blocked
    ? 'Tap to enable sound'
    : on
      ? 'Sound on'
      : 'Sound off';

  return (
    <button
      type="button"
      className={`sound-btn${blocked ? ' blocked' : ''}${
        on && !blocked ? ' on' : ''
      }${compact ? ' compact' : ''}`}
      onClick={click}
      aria-pressed={on && !blocked}
      aria-label={label}
      title="Countdown sounds"
    >
      <Icon name={on ? 'volume' : 'mute'} size={18} />
      {!compact && <span>{label}</span>}
    </button>
  );
}
