import { useId, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { config } from './config';
import { Icon } from './icons';

export const zone = (c?: string) => ({ ['--zone' as string]: c }) as CSSProperties;

/** The ApoQuiz mark: a stylised question mark. The favicon (public/favicon.svg) uses the same artwork. */
export function Logo({ size = 32 }: { size?: number }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="ApoQuiz logo" className="logo">
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5AA9FF" /><stop offset="1" stopColor="#153F85" /></linearGradient></defs>
      <rect width="32" height="32" rx="9" fill={`url(#${id})`} />
      <path d="M11.2 12.4c0-2.6 2-4.4 4.8-4.4s4.8 1.7 4.8 4.1c0 1.7-.9 2.7-2.3 3.6-1.4.9-2.1 1.7-2.1 3.2" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="16.4" cy="24" r="2" fill="#C5E0FF" />
      <path d="M25 5l.9 2.1L28 8l-2.1.9L25 11l-.9-2.1L22 8l2.1-.9z" fill="#fff" opacity=".9" />
    </svg>
  );
}

export function Brand({ light }: { light?: boolean }) {
  return <div className={`brand${light ? ' brand-light' : ''}`}><Logo /><span>{config.appName}</span></div>;
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'info' | 'success'; children: ReactNode }) {
  return <div className={`alert ${kind}`} role={kind === 'error' ? 'alert' : 'status'}><Icon name={kind === 'success' ? 'check' : 'alert'} size={18} /><span>{children}</span></div>;
}

export function Shell({ title, hint, back = '/', wide, children }: { title: string; hint?: string; back?: string | null; wide?: boolean; children: ReactNode }) {
  return (
    <div className="site">
      <header className="topbar"><Brand /></header>
      <main className={`page${wide ? ' wide' : ''}`}>
        <section className="card">
          {back && <Link className="back" to={back}><Icon name="left" size={16} />Back</Link>}
          <h1>{title}</h1>
          {hint && <p className="hint">{hint}</p>}
          {children}
        </section>
      </main>
    </div>
  );
}

export function Field({ label, note, error, children }: { label: string; note?: string; error?: string; children: ReactNode }) {
  return (
    <label className={`field${error ? ' invalid' : ''}`}>
      <span>{label}</span>
      {children}
      {error ? <small className="field-error" role="alert">{error}</small> : note && <small>{note}</small>}
    </label>
  );
}
