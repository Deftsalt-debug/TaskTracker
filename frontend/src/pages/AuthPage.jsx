import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FaEnvelope, FaLock, FaSpinner, FaUser } from 'react-icons/fa';
import axiosInstance, { errorMessage } from '../api/axiosInstance';
import { dayKey } from '../lib/history';
import { signIn } from '../auth';
import { DEFAULT_DURATIONS } from '../timer/engine';

function Field({ id, label, icon: Icon, hint, ...input }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gunmetal mb-1.5">{label}</label>
      <div className="relative">
        <Icon className="absolute left-4 top-1/2 -translate-y-1/2 text-smoke" aria-hidden="true" />
        <input
          id={id}
          name={id}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className="w-full pl-11 pr-4 py-3 border border-gray-300 rounded-lg bg-white text-gunmetal placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-completed focus:border-transparent transition-shadow"
          {...input}
        />
      </div>
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-smoke">{hint}</p>}
    </div>
  );
}

/** Sign in, create an account, or step straight into a seeded demo workspace. */
const AuthPage = ({ mode }) => {
  const registering = mode === 'register';
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(null); // 'form' | 'demo' | null
  const [error, setError] = useState('');

  const change = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    if (registering && form.password.length < 8) {
      setError('Use a password of at least 8 characters.');
      return;
    }
    setBusy('form');
    try {
      const body = registering ? form : { email: form.email, password: form.password };
      const response = await axiosInstance.post(registering ? '/auth/register' : '/auth/login', body);
      signIn(response.data.data);
      toast.success(registering ? `Welcome, ${response.data.data.user.name}!` : 'Welcome back!');
    } catch (err) {
      setError(errorMessage(err, registering ? 'Could not create the account.' : 'Could not sign in.'));
      setBusy(null);
    }
  };

  const tryDemo = async () => {
    setBusy('demo');
    setError('');
    try {
      const response = await axiosInstance.post('/auth/demo', { today: dayKey(Date.now()) });
      signIn(response.data.data);
    } catch (err) {
      setError(errorMessage(err, 'Could not start the demo.'));
      setBusy(null);
    }
  };

  return (
    <main className="account">
      <aside className="account-dial">
        <p className="wordmark">TaskTrackr</p>
        <div className="dial-face" aria-hidden="true">
          <svg viewBox="0 0 320 320">
            <circle cx="160" cy="160" r="150" fill="none" stroke="currentColor" strokeWidth="0.6" />
            {Array.from({ length: 60 }, (_, i) => (
              <line key={i} x1="160" y1="17" x2="160" y2={i % 5 ? 27 : 39}
                transform={`rotate(${6 * i} 160 160)`} stroke={i < DEFAULT_DURATIONS.work ? '#ffe28e' : '#87b7a7'} strokeWidth={i % 5 ? 2 : 5} />
            ))}
          </svg>
          <div><b>{DEFAULT_DURATIONS.work}:00</b><span>Focus</span></div>
        </div>
        <p className="account-note">One task at a time.<br />Start with a {DEFAULT_DURATIONS.short_break}-minute break after your first session.</p>
      </aside>
      <section className="account-fields">
        <h1 className="text-3xl font-bold text-gunmetal">{registering ? 'Create an account' : 'Sign in'}</h1>
        <form onSubmit={submit} className="space-y-4 mt-7">
          {registering && (
            <Field id="name" label="Name" icon={FaUser} type="text" required maxLength={100} autoComplete="name" placeholder="Your name" value={form.name} onChange={change} />
          )}
          <Field id="email" label="Email" icon={FaEnvelope} type="email" required autoComplete="email" placeholder="you@example.com" value={form.email} onChange={change} />
          <Field
            id="password"
            label="Password"
            icon={FaLock}
            type="password"
            required
            minLength={registering ? 8 : undefined}
            autoComplete={registering ? 'new-password' : 'current-password'}
            placeholder={registering ? 'At least 8 characters' : 'Your password'}
            hint={registering ? 'At least 8 characters.' : undefined}
            value={form.password}
            onChange={change}
          />

          {error && <p role="alert" className="text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

          <button
            type="submit"
            disabled={busy !== null}
            className="w-full bg-completed text-white py-3 rounded-lg font-semibold hover:bg-primary-700 active:scale-[0.99] transition disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-completed"
          >
            {busy === 'form' && <FaSpinner className="animate-spin" aria-hidden="true" />}
            {registering ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <div className="flex items-center gap-3 my-5 text-sm text-smoke">
          <span className="h-px flex-1 bg-gray-200" />or<span className="h-px flex-1 bg-gray-200" />
        </div>

        <button
          type="button"
          onClick={tryDemo}
          disabled={busy !== null}
          className="w-full border-2 border-gunmetal text-gunmetal py-3 rounded-lg font-semibold hover:bg-gunmetal hover:text-white transition-colors disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-gunmetal"
        >
          {busy === 'demo' && <FaSpinner className="animate-spin" aria-hidden="true" />}
          Open demo workspace
        </button>
        <p className="mt-2 text-xs text-smoke text-center">Try the board and timer with sample tasks.</p>

        <p className="mt-7 text-sm text-smoke text-center">
          {registering ? 'Already have an account? ' : 'New here? '}
          <Link to={registering ? '/login' : '/register'} className="text-completed font-semibold hover:underline">
            {registering ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
      </section>
    </main>
  );
};

export default AuthPage;
