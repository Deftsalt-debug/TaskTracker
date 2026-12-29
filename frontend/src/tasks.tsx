import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Task } from './domain';
import api, { errorMessage } from './api/axiosInstance';

interface TaskList {
  tasks: Task[];
  loading: boolean;
  error: string;
  refresh: () => void;
  upsert: (task: Task) => void;
  remove: (id: number) => void;
}
const Context = createContext<TaskList | null>(null);

// Replaying an offline queue signals each successful save in every tab.
// Share one read per burst without deferring refresh forever on a slow replay.
export function onTasksStale(reload: () => void) {
  let scheduled: number | undefined;
  function schedule() {
    if (scheduled !== undefined) return;
    scheduled = window.setTimeout(() => {
      scheduled = undefined;
      reload();
    }, 200);
  }
  window.addEventListener('tasksStale', schedule);
  return () => {
    window.removeEventListener('tasksStale', schedule);
    window.clearTimeout(scheduled);
  };
}

export function TaskProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const version = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++version.current;
    try {
      const { data } = await api.get<{ data: Task[] }>('/tasks');
      if (version.current === id) {
        setTasks(data.data);
        setError('');
      }
    } catch (err) {
      if (version.current === id) setError(errorMessage(err, 'Could not load the board.'));
    } finally {
      if (version.current === id) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const unsubscribe = onTasksStale(refresh);
    return () => {
      version.current++;
      unsubscribe();
    };
  }, [refresh]);
  function upsert(task: Task) {
    version.current++;
    setTasks((list) =>
      list.some((t) => t.id === task.id)
        ? list.map((t) => (t.id === task.id ? task : t))
        : [task, ...list],
    );
  }
  function remove(id: number) {
    version.current++;
    setTasks((list) => list.filter((t) => t.id !== id));
  }
  return (
    <Context.Provider value={{ tasks, error, loading, refresh, upsert, remove }}>
      {children}
    </Context.Provider>
  );
}

export function useTasks() {
  const value = useContext(Context);
  if (!value) throw new Error('Missing task provider');
  return value;
}
