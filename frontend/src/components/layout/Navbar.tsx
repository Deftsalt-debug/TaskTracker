import { NavLink, Link } from 'react-router-dom';
import { FiClock, FiColumns, FiLogOut, FiList } from 'react-icons/fi';
import { signOut } from '../../auth';
import { useClock, useTimer } from '../../timer/TimerContext';
import { formatClock, PHASE_LABELS } from '../../timer/engine';
import type { Profile } from '../../domain';

export function Brand() {
  return (
    <span className="brand">
      <img width="32" height="32" src="/favicon.svg" alt="" />
      TaskTrackr
    </span>
  );
}

function TimerLink() {
  const { timer } = useTimer();
  const { remainingMs } = useClock();
  if (timer.status === 'idle') return null;
  const time = formatClock(remainingMs);
  return (
    <Link
      to="/focus"
      className="running"
      aria-label={PHASE_LABELS[timer.phase] + ' timer, ' + time + ' left'}
    >
      {timer.status === 'paused' ? 'Paused ' : ''}
      {time}
    </Link>
  );
}

export default function Navbar({ user }: { user: Profile }) {
  return (
    <header className="sitebar">
      <div className="wrap bar">
        <Link to="/tasks">
          <Brand />
        </Link>
        <nav aria-label="Workspace">
          <NavLink to="/tasks">
            <FiColumns /> Tasks
          </NavLink>
          <NavLink to="/focus">
            <FiClock /> Focus
          </NavLink>
          <NavLink to="/history">
            <FiList /> History
          </NavLink>
        </nav>
        <div className="account">
          <TimerLink />
          <span className="username">{user.name}</span>
          <button className="icon" title="Sign out" aria-label="Sign out" onClick={signOut}>
            <FiLogOut />
          </button>
        </div>
      </div>
    </header>
  );
}
