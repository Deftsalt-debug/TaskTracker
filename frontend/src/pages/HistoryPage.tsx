import { useEffect, useRef, useState } from 'react';
import { FiCheck, FiCoffee, FiClock } from 'react-icons/fi';
import { PHASE_LABELS, type Phase } from '../timer/engine';
import { parseDay } from '../lib/dates';
import { useTasks } from '../tasks';
import api, { errorMessage } from '../api/axiosInstance';

type Entry = {
  id: number;
  started_at: string;
  completed: boolean;
  task_title: string | null;
  session_type: Phase;
  duration_minutes: number;
  notes: string | null;
};
type History = {
  data: Entry[];
  totals: { total: number; focus: number; minutes: number; all_minutes: number; completed: number };
};
const minuteLabel = (n: number) => (n < 60 ? n + 'm' : Math.floor(n / 60) + 'h ' + (n % 60) + 'm');
const format = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

// Older API versions accepted arbitrary timestamps. Keep those rows readable.
function historyTime(value: string) {
  const time = new Date(value);
  return Number.isFinite(time.getTime()) ? format.format(time) : 'Date unavailable';
}

export default function HistoryPage() {
  const [log, setLog] = useState<History | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [showTasks, setShowTasks] = useState(false);
  const { tasks, error: taskError, refresh } = useTasks();
  const sequence = useRef(0);
  async function load(offset = 0) {
    const id = ++sequence.current;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.get<History>('/pomodoro', { params: { offset } });
      if (sequence.current === id)
        setLog((old) => (offset && old ? { ...data, data: [...old.data, ...data.data] } : data));
    } catch (err) {
      if (sequence.current === id) setError(errorMessage(err, 'Could not load history.'));
    } finally {
      if (sequence.current === id) setBusy(false);
    }
  }
  useEffect(() => {
    const reload = () => void load();
    reload();
    window.addEventListener('tasksStale', reload);
    return () => {
      sequence.current++;
      window.removeEventListener('tasksStale', reload);
    };
  }, []);
  const done = tasks
    .filter((t) => t.is_completed)
    .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));
  const average = done.length
    ? (done.reduce((sum, t) => sum + t.completed_pomodoros, 0) / done.length).toFixed(1)
    : '—';
  return (
    <section className="history">
      <h1>History</h1>
      {(error || taskError) && (
        <p role="alert">
          {error || taskError}{' '}
          <button
            onClick={() => {
              refresh();
              void load();
            }}
          >
            Try again
          </button>
        </p>
      )}
      {!log && busy && <p role="status">Loading history…</p>}
      {log && (
        <>
          <dl className="totals">
            <div>
              <dt>Focus sessions</dt>
              <dd>{log.totals.focus}</dd>
            </div>
            <div>
              <dt>Focus time</dt>
              <dd>{minuteLabel(log.totals.minutes)}</dd>
            </div>
            <div>
              <dt>Tasks done</dt>
              <dd>{taskError ? '—' : done.length}</dd>
            </div>
            <div>
              <dt>Avg. sessions per task</dt>
              <dd>{taskError ? '—' : average}</dd>
            </div>
          </dl>
          <div className="history-toggle">
            <button aria-pressed={!showTasks} onClick={() => setShowTasks(false)}>
              Sessions ({log.totals.total})
            </button>
            <button aria-pressed={showTasks} onClick={() => setShowTasks(true)}>
              Completed tasks ({done.length})
            </button>
          </div>
          <h2 className="sr">{showTasks ? 'Completed tasks' : 'Sessions'}</h2>
          {showTasks ? (
            <>
              {!done.length && !taskError && <p>Move a task to Completed to see it here.</p>}
              {done.map((task) => (
                <article className="entry-row" key={task.id}>
                  <FiCheck />
                  <div>
                    <h3>{task.title}</h3>
                    {task.description && <p>{task.description}</p>}
                    <small>
                      {task.completed_pomodoros} / {task.estimated_pomodoros} sessions{' '}
                      {task.due_date && ' · Due ' + parseDay(task.due_date)?.toLocaleDateString()}
                    </small>
                  </div>
                  <time>{task.completed_at && historyTime(task.completed_at)}</time>
                </article>
              ))}
            </>
          ) : (
            <>
              {log.totals.total ? (
                <p className="history-note">
                  {log.totals.completed} completed · {minuteLabel(log.totals.all_minutes)} including
                  breaks
                </p>
              ) : (
                <p>Finish a timer to see your sessions here.</p>
              )}
              {log.data.map((row) => (
                <article className="entry-row" key={row.id}>
                  {row.session_type === 'work' ? <FiClock /> : <FiCoffee />}
                  <div>
                    <h3>{row.task_title || PHASE_LABELS[row.session_type]}</h3>
                    <small>
                      {row.task_title && PHASE_LABELS[row.session_type] + ' · '}
                      {row.completed ? 'Completed' : 'Skipped'} · {row.duration_minutes} min
                    </small>
                    {row.notes && <p>{row.notes}</p>}
                  </div>
                  <time>{historyTime(row.started_at)}</time>
                </article>
              ))}
              {log.totals.total > log.data.length && (
                <button disabled={busy} className="secondary" onClick={() => void load(log.data.length)}>
                  {busy ? 'Loading…' : 'Load older sessions'}
                </button>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
