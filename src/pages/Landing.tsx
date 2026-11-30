import { Link } from 'react-router-dom';
import { Brand } from '../ui';
import { Icon } from '../icons';
import { config } from '../config';

const roles = [
  { to: '/join/team', icon: 'users', name: 'Team member', desc: 'Join your zone’s team and answer for your zone.' },
  { to: '/join/audience', icon: 'eye', name: 'Audience', desc: 'Answer along, earn audience points, and cheer.' },
  { to: '/join/moderator', icon: 'shield', name: 'Moderator', desc: 'Run the rounds, reveal answers and mark scores.' },
  { to: '/join/screen', icon: 'monitor', name: 'Big screen', desc: 'Open the projector display for the venue.' },
];

export default function Landing() {
  return (
    <div className="site">
      <section className="hero">
        <div className="hero-inner"><Brand light /><h1>{config.eventTitle}</h1><p>Live scoring, timed rounds and a big-screen show for every zone. Choose how you’re taking part.</p></div>
      </section>
      <main className="page wide pull">
        <div className="roles">
          {roles.map((r) => (
            <Link key={r.to} to={r.to} className="role-card">
              <span className="role-icon"><Icon name={r.icon} size={22} /></span>
              <span className="role-text"><strong>{r.name}</strong><span>{r.desc}</span></span>
              <Icon name="right" size={18} />
            </Link>
          ))}
        </div>
        <p className="foot-note">Event organisers manage zones and questions in <Link to="/admin">Admin</Link>.</p>
      </main>
    </div>
  );
}
