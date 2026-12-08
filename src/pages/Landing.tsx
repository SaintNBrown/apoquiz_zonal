import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Brand } from '../ui';
import { Icon } from '../icons';
import { config } from '../config';

const roles = [
  { to: '/join/audience', icon: 'eye', name: 'Audience', desc: 'Answer along, earn audience points, and cheer.' },
  { to: '/join/moderator', icon: 'shield', name: 'Moderator', desc: 'Run the rounds, reveal answers and mark scores.' },
  { to: '/join/screen', icon: 'monitor', name: 'Big screen', desc: 'Open the projector display for the venue.' },
];

export default function Landing() {
  const [open, setOpen] = useState(false);
  return (
    <div className="site">
      <section className="hero">
        <div className="hero-inner"><Brand light /><h1>{config.eventTitle}</h1><p>Live scoring, timed rounds and a big-screen show. Choose how you’re taking part.</p></div>
      </section>
      <main className="page wide pull">
        <div className="roles">
          <div className={`role-group${open ? ' open' : ''}`}>
            <button type="button" className="role-card" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              <span className="role-icon"><Icon name="users" size={22} /></span>
              <span className="role-text"><strong>Join as a team</strong><span>Compete for your zone, or on your own as a participant.</span></span>
              <Icon name={open ? 'up' : 'down'} size={18} />
            </button>
            {open && (
              <div className="role-sub">
                <Link to="/join/team" className="sub-card"><Icon name="pin" size={20} /><span><strong>As a zone team</strong><small>Your zone competes together. Use your zone’s team code.</small></span><Icon name="right" size={16} /></Link>
                <Link to="/join/participant" className="sub-card"><Icon name="star" size={20} /><span><strong>As a participant</strong><small>You compete as an individual. Use your participant code.</small></span><Icon name="right" size={16} /></Link>
              </div>
            )}
          </div>
          {roles.map((r) => (
            <Link key={r.to} to={r.to} className="role-card">
              <span className="role-icon"><Icon name={r.icon} size={22} /></span>
              <span className="role-text"><strong>{r.name}</strong><span>{r.desc}</span></span>
              <Icon name="right" size={18} />
            </Link>
          ))}
        </div>
        <p className="foot-note">Event organisers manage zones, participants and sessions in <Link to="/admin">Admin</Link>.</p>
      </main>
    </div>
  );
}
