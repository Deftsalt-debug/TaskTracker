import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import toast from 'react-hot-toast';
import * as engine from './engine';
import { getToken } from '../auth';
import { flush, hasUnsaved, queue } from './pending';

interface Controls {
  timer: engine.Timer;
  remainingMs: number;
  progress: number;
  start: () => void;
  pause: () => void;
  reset: () => void;
  skip: () => void;
  goToPhase: (phase: engine.Phase) => void;
  selectTask: (id: number | null) => void;
  setDurations: (values: Partial<engine.Timer['durations']>) => void;
}
const Context = createContext<Controls | null>(null);

function load(key: string) {
  try {
    return engine.restoreTimer(JSON.parse(localStorage.getItem(key) ?? 'null'));
  } catch {
    return engine.initialTimer();
  }
}

function chime() {
  try {
    const audio = new AudioContext();
    [660, 880].forEach((frequency, i) => {
      const note = audio.createOscillator();
      const gain = audio.createGain();
      note.frequency.value = frequency;
      note.connect(gain);
      gain.connect(audio.destination);
      const at = audio.currentTime + i * 0.22;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.18, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
      note.start(at);
      note.stop(at + 0.55);
    });
    setTimeout(() => void audio.close(), 1500);
  } catch {
    /* The visible message also signals the phase change. */
  }
}

export function TimerProvider({
  userId,
  token,
  children,
}: {
  userId: number;
  token: string;
  children: ReactNode;
}) {
  const key = 'tasktrackr:timer:' + userId;
  const [timer, setTimer] = useState(() => load(key));
  const [now, setNow] = useState(Date.now);
  const active = useRef(timer);
  const [unsaved, setUnsaved] = useState(false);
  const retry = useCallback(() => {
    flush(userId, token)
      .then(setUnsaved)
      .catch(() => setUnsaved(true));
  }, [userId, token]);

  const commit = useCallback(
    (next: engine.Timer) => {
      if (getToken() !== token) return;
      active.current = next;
      setTimer(next);
      setNow(Date.now());
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        toast.error('Storage is full. Keep this tab open to keep time.');
      }
    },
    [key, token],
  );
  const finish = useCallback(
    (completed: boolean) => {
      if (getToken() !== token) return;
      const current = active.current;
      const { state, session } = engine.finish(current, Date.now(), { completed });
      if (session) {
        try {
          queue(userId, session);
        } catch {
          toast.error('Storage is full. Your session could not be recorded.');
        }
      }
      commit(state);
      if (session) retry();
      if (completed) {
        chime();
        toast.success(
          current.phase === 'work' ? 'Focus complete. Time for a break.' : 'Break complete.',
        );
      }
    },
    [commit, retry, userId, token],
  );

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === key) {
        active.current = load(key);
        setTimer(active.current);
        setNow(Date.now());
      }
      if (event.key?.startsWith('tasktrackr:pending:' + userId + ':') && !event.newValue) {
        setUnsaved(hasUnsaved(userId));
        window.dispatchEvent(new Event('tasksStale'));
      }
    }
    retry();
    window.addEventListener('online', retry);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('online', retry);
      window.removeEventListener('storage', sync);
    };
  }, [key, userId, retry]);

  useEffect(() => {
    if (timer.status !== 'running') return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (engine.isDue(active.current, time)) finish(true);
    };
    tick();
    const id = setInterval(tick, 500);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [timer.status, finish]);

  const remainingMs = engine.remainingMs(timer, now);
  useEffect(() => {
    document.title =
      timer.status === 'running'
        ? engine.formatClock(remainingMs) + ' · ' + engine.PHASE_LABELS[timer.phase] + ' · TaskTrackr'
        : 'TaskTrackr';
    return () => {
      document.title = 'TaskTrackr';
    };
  }, [timer.status, timer.phase, remainingMs]);

  const value: Controls = {
    timer,
    remainingMs,
    progress: engine.progress(timer, now),
    start: () => commit(engine.start(active.current, Date.now())),
    pause: () =>
      engine.isDue(active.current, Date.now())
        ? finish(true)
        : commit(engine.pause(active.current, Date.now())),
    reset: () => commit(engine.reset(active.current)),
    skip: () => finish(engine.isDue(active.current, Date.now())),
    selectTask: (id) => commit(engine.selectTask(active.current, id)),
    goToPhase: (phase) => commit(engine.goToPhase(active.current, phase)),
    setDurations: (values) => commit(engine.setDurations(active.current, values)),
  };
  return (
    <Context.Provider value={value}>
      {unsaved && (
        <div className="sync" role="alert">
          A session is waiting to sync. <button onClick={retry}>Retry now</button>
        </div>
      )}
      {children}
    </Context.Provider>
  );
}

export function useTimer() {
  const value = useContext(Context);
  if (!value) throw new Error('Missing timer provider');
  return value;
}
