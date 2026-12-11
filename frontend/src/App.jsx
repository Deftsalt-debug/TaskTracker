import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
const TasksPage = React.lazy(() => import('./pages/TasksPage'));
const FocusPage = React.lazy(() => import('./pages/FocusPage'));
const HistoryPage = React.lazy(() => import('./pages/HistoryPage'));
import AuthPage from './pages/AuthPage';
import Navbar from './components/layout/Navbar';
import { getToken } from './auth';
import { TimerProvider } from './timer/TimerContext';

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(getToken()));

  // Signing in or out anywhere (including another tab) updates the routes below.
  useEffect(() => {
    const checkAuth = () => setIsAuthenticated(Boolean(getToken()));
    window.addEventListener('storage', checkAuth);
    window.addEventListener('authChange', checkAuth);
    return () => {
      window.removeEventListener('storage', checkAuth);
      window.removeEventListener('authChange', checkAuth);
    };
  }, []);

  return (
    <Router>
      <div className="min-h-screen bg-sageMist flex flex-col">
        <Toaster position="bottom-center" toastOptions={{ duration: 2500 }} />
        <Routes>
          <Route path="/login" element={isAuthenticated ? <Navigate to="/tasks" replace /> : <AuthPage mode="login" />} />
          <Route path="/register" element={isAuthenticated ? <Navigate to="/tasks" replace /> : <AuthPage mode="register" />} />
          <Route
            path="/*"
            element={
              isAuthenticated ? (
                <TimerProvider>
                <div className="flex flex-col h-dvh">
                  <Navbar />
                  <main className="flex-1 min-h-0 flex flex-col">
                    <React.Suspense fallback={<p role="status" className="p-6">Opening workspace…</p>}>
                    <Routes>
                      <Route path="/tasks" element={<div className="flex-1 px-3 sm:px-6 overflow-y-auto"><TasksPage /></div>} />
                      <Route path="/focus" element={<div className="flex-1 px-3 sm:px-6 overflow-y-auto"><FocusPage /></div>} />
                      <Route path="/history" element={<div className="flex-1 px-3 sm:px-6 overflow-y-auto"><HistoryPage /></div>} />
                      <Route path="*" element={<Navigate to="/tasks" replace />} />
                    </Routes>
                    </React.Suspense>
                  </main>

                </div>
                </TimerProvider>
              ) : (
                <Navigate to="/login" replace />
              )
            }
          />
        </Routes>
      </div>
    </Router>
  );
}

export default App;
