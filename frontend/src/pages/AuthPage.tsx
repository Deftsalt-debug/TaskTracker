import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { FiArrowRight } from 'react-icons/fi';
import { Brand } from '../components/layout/Navbar';
import api, { errorMessage } from '../api/axiosInstance';
import { signIn } from '../auth';
import type { Login } from '../domain';

export default function AuthPage({ registering }: { registering: boolean }) {
  const [busy, setBusy] = useState<'form' | 'demo' | null>(null);
  const [error, setError] = useState('');
  async function enter(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy) return;
    const fields = event ? Object.fromEntries(new FormData(event.currentTarget)) : {};
    const body = { ...fields, supports_timer_scope: true };
    setBusy(event ? 'form' : 'demo');
    setError('');
    try {
      const endpoint = event ? (registering ? 'register' : 'login') : 'demo';
      const result = await api.post<{ data: Login }>('/auth/' + endpoint, body);
      signIn(result.data.data);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  }
  return (
    <main className="entry">
      <section className="signin">
        <Brand />
        <h1>{registering ? 'Create an account' : 'Sign in'}</h1>
        <form onSubmit={enter} onChange={() => setError('')}>
          {registering && (
            <label>
              Name
              <input name="name" required autoComplete="name" maxLength={100} />
            </label>
          )}
          <label>
            Email
            <input type="email" name="email" required maxLength={254} autoComplete="email" />
          </label>
          <label>
            Password
            <input
              type="password"
              name="password"
              required
              minLength={registering ? 8 : undefined}
              autoComplete={registering ? 'new-password' : 'current-password'}
            />
          </label>
          {registering && <small>At least 8 characters, up to 72 bytes.</small>}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={!!busy}>
            {busy === 'form' ? 'Connecting…' : registering ? 'Create account' : 'Sign in'}
            <FiArrowRight />
          </button>
        </form>
        <p>
          {registering ? 'Already have an account? ' : 'New here? '}
          <Link to={registering ? '/login' : '/register'}>
            {registering ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
        <div className="try">
          <button className="secondary" onClick={() => void enter()} disabled={!!busy}>
            {busy === 'demo' ? 'Preparing demo…' : 'Open demo workspace'}
          </button>
          <small>Explore a separate board with sample tasks.</small>
        </div>
      </section>
      <aside className="poster" aria-label="About TaskTrackr">
        <h2>
          One task.
          <br />
          <em>Twenty-five minutes.</em>
        </h2>
        <svg aria-hidden="true" viewBox="0 0 400 400">
          <circle cx="200" cy="200" r="185" fill="#efb989" />
          <path d="M200 200V15A185 185 0 0 1 292.5 360.2Z" fill="#e16140" />
          {Array.from({ length: 60 }, (_, i) => (
            <path
              key={i}
              transform={'rotate(' + i * 6 + ' 200 200)'}
              d={'M200 28v' + (i % 5 ? 9 : 23)}
              stroke="#213c34"
              strokeWidth={i % 5 ? 1 : 3}
            />
          ))}
          <path
            d="M128 177 200 200 318 109"
            stroke="#203b34"
            strokeWidth="10"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="200" cy="200" r="12" fill="#203b34" />
        </svg>
        <p>Move a card into focus. When the timer ends, the board records the session.</p>
      </aside>
    </main>
  );
}
