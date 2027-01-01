import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { getToken, getUser, signIn, signOut, validScope } from './auth';
import api from './api/axiosInstance';
import type { Login } from './domain';
import { TaskProvider } from './tasks';
import { TimerProvider } from './timer/TimerContext';
import Navbar from './components/layout/Navbar';
import DashboardFooter from './components/layout/DashboardFooter';
import AuthPage from './pages/AuthPage';
import TasksPage from './pages/TasksPage';
import FocusPage from './pages/FocusPage';
import HistoryPage from './pages/HistoryPage';

function account() {
  const user = getUser(),
    token = getToken();
  return user && token ? { user, token } : null;
}

export default function App() {
  const [session, setSession] = useState(account);
  const [attempt, setAttempt] = useState(0);
  const [verifiedAttempt, setVerifiedAttempt] = useState<'checking' | 'offline' | number>('checking');
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  // A cached scope is enough to keep time offline. Check it against the API
  // before opening a saved workspace online or replaying any queued records.
  useEffect(() => {
    if (!session) return;
    let active = true;
    const { user: cached, token } = session;
    api.get<{ data: Pick<Login, 'user'> }>('/auth/me', {
      headers: { Authorization: 'Bearer ' + token },
    })
      .then(({ data }) => {
        if (!active || getToken() !== token) return;
        const user = data.data?.user;
        if (
          !user ||
          !validScope(user) ||
          user.id !== cached.id ||
          user.email !== cached.email ||
          (cached.timerScope && cached.timerScope !== user.timerScope)
        ) {
          return signOut();
        }
        if (!cached.timerScope) return signIn({ user, token });
        setVerifiedAttempt(attempt);
      })
      .catch((error) => {
        if (!active || getToken() !== token) return;
        if (error.response?.status === 401) signOut();
        else setVerifiedAttempt('offline');
      });
    return () => {
      active = false;
    };
  }, [session, attempt]);

  useEffect(() => {
    const change = () => {
      setVerifiedAttempt('checking');
      setSession(account());
    };
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === 'token' || event.key === 'user') change();
    };
    window.addEventListener('online', retry);
    window.addEventListener('storage', onStorage);
    window.addEventListener('authChange', change);
    return () => {
      window.removeEventListener('online', retry);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('authChange', change);
    };
  }, [retry]);
  const scope = session?.user.timerScope;
  const ready = scope && verifiedAttempt !== 'checking';
  if (session && !ready) {
    const failed = verifiedAttempt === 'offline';
    return (
      <main className="wrap">
        <p role="status">{failed ? 'Connect to restore your workspace.' : 'Restoring your workspace…'}</p>
        {failed && <button onClick={() => { setVerifiedAttempt('checking'); retry(); }}>Retry</button>}
        <button onClick={signOut}>Sign out</button>
      </main>
    );
  }
  return (
    <BrowserRouter>
      <Toaster position="bottom-center" toastOptions={{ duration: 2600 }} />
      {session && ready ? (
        <TaskProvider key={session.token}>
          <TimerProvider
            key={scope}
            scope={scope}
            token={session.token}
            verifiedAttempt={verifiedAttempt}
            retry={retry}
          >
            <Navbar user={session.user} />
            <main className="workspace wrap">
              <Routes>
                <Route path="/tasks" element={<TasksPage />} />
                <Route path="/focus" element={<FocusPage />} />
                <Route path="/history" element={<HistoryPage />} />
                <Route path="*" element={<Navigate to="/tasks" replace />} />
              </Routes>
            </main>
            <DashboardFooter />
          </TimerProvider>
        </TaskProvider>
      ) : (
        <Routes>
          <Route path="/login" element={<AuthPage key="login" registering={false} />} />
          <Route path="/register" element={<AuthPage key="register" registering />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      )}
    </BrowserRouter>
  );
}
