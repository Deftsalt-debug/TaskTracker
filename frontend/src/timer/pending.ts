import axios from 'axios';
import { getToken } from '../auth';
import api from '../api/axiosInstance';
import type { Session } from './engine';

const pending = new Set<string>();
export const pendingPrefix = (scope: string) => 'tasktrackr:pending:' + scope + ':';

export function hasUnsaved(scope: string) {
  return Object.keys(localStorage).some((key) => key.startsWith(pendingPrefix(scope)));
}

export function queue(scope: string, session: Session) {
  const key = pendingPrefix(scope) + session.phase + '-' + session.startedAt;
  const body = {
    timer_scope: scope,
    client_id: session.phase + '-' + session.startedAt,
    task_id: session.taskId,
    session_type: session.phase,
    duration_minutes: session.minutes,
    completed: session.completed,
    started_at: new Date(session.startedAt).toISOString(),
    ended_at: new Date(session.endedAt).toISOString(),
  };
  localStorage.setItem(key, JSON.stringify(body));
}

export async function flush(scope: string, token: string) {
  if (getToken() !== token) return false;

  for (const key of Object.keys(localStorage).filter((key) => key.startsWith(pendingPrefix(scope)))) {
    if (pending.has(key) || getToken() !== token) continue;
    pending.add(key);
    try {
      const data = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (data?.timer_scope !== scope) continue;
      const config = { headers: { Authorization: 'Bearer ' + token } };
      try {
        await api.post('/pomodoro', data, config);
      } catch (error) {
        // Keep completed time when the task disappeared before reconnecting.
        if (!axios.isAxiosError(error) || error.response?.status !== 404 || !data.task_id) throw error;
        await api.post('/pomodoro', { ...data, task_id: null }, config);
      }
      localStorage.removeItem(key);
      if (getToken() === token) window.dispatchEvent(new Event('tasksStale'));
    } catch {
      // Keep the record in storage until a retry succeeds in this or another tab.
    } finally {
      pending.delete(key);
    }
  }
  return hasUnsaved(scope);
}
