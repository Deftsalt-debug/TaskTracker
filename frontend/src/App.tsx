import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { SESSION_KEY, getSession, getToken, signOut } from './auth';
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

export default function App() {
  const [session, setSession] = useState(getSession);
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
          user.id !== cached.id ||
          user.email !== cached.email ||
          cached.timerScope !== user.timerScope
        ) {
          return signOut();
        }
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
      setSession(getSession());
    };
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === SESSION_KEY) change();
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
  if (session && verifiedAttempt === 'checking') {
    return (
      <main className="wrap">
        <p role="status">Restoring your workspace…</p>
        <button onClick={signOut}>Sign out</button>
      </main>
    );
  }
  return (
    <BrowserRouter>
      <Toaster position="bottom-center" toastOptions={{ duration: 2600 }} />
      {session && scope && verifiedAttempt !== 'checking' ? (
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
