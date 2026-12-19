import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { getToken, getUser } from './auth';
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
  useEffect(() => {
    const change = () => setSession(account());
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === 'token' || event.key === 'user') change();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('authChange', change);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('authChange', change);
    };
  }, []);
  return (
    <BrowserRouter>
      <Toaster position="bottom-center" toastOptions={{ duration: 2600 }} />
      {session ? (
        <TaskProvider key={session.token}>
          <TimerProvider userId={session.user.id} token={session.token}>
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
