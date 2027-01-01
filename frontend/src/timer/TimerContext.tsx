import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import toast from 'react-hot-toast';
import * as engine from './engine';
import { getToken } from '../auth';
import { flush, hasUnsaved, pendingPrefix, queue } from './pending';

interface Controls {
  timer: engine.Timer;
  start: () => void;
  pause: () => void;
  reset: () => void;
  skip: () => void;
  goToPhase: (phase: engine.Phase) => void;
  selectTask: (id: number | null) => void;
  setDurations: (values: Partial<engine.Timer['durations']>) => void;
}
const Context = createContext<Controls | null>(null);
const ClockContext = createContext<{ remainingMs: number; progress: number } | null>(null);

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
  scope,
  token,
  verifiedAttempt,
  retry,
  children,
}: {
  scope: string;
  token: string;
  verifiedAttempt: number | 'offline';
  retry: () => void;
  children: ReactNode;
}) {
  const key = 'tasktrackr:timer:' + scope;
  const [timer, setTimer] = useState(() => load(key));
  const [now, setNow] = useState(Date.now);
  const active = useRef(timer);
  const [unsaved, setUnsaved] = useState(false);
  useEffect(() => {
    if (verifiedAttempt === 'offline') {
      setUnsaved(hasUnsaved(scope));
      return;
    }
    flush(scope, token)
      .then(setUnsaved)
      .catch(() => setUnsaved(true));
  }, [scope, token, verifiedAttempt]);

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
          queue(scope, session);
          if (verifiedAttempt === 'offline') setUnsaved(true);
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
    [commit, retry, scope, token, verifiedAttempt],
  );

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === key) {
        active.current = load(key);
        setTimer(active.current);
        setNow(Date.now());
      }
      if (event.key?.startsWith(pendingPrefix(scope)) && !event.newValue) {
        setUnsaved(hasUnsaved(scope));
        window.dispatchEvent(new Event('tasksStale'));
      }
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key, scope]);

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
  const title =
    timer.status === 'running'
      ? engine.formatClock(remainingMs) + ' · ' + engine.PHASE_LABELS[timer.phase] + ' · TaskTrackr'
      : 'TaskTrackr';
  useEffect(() => {
    document.title = title;
  }, [title]);
  useEffect(() => {
    return () => {
      document.title = 'TaskTrackr';
    };
  }, []);

  // Only clock displays need each tick. Keep the board's date and due labels
  // current if a running session crosses local midnight.
  const localDay = new Date(now).toDateString();
  const controls = useMemo<Controls>(
    () => ({
      timer,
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
    }),
    [timer, commit, finish, localDay],
  );
  return (
    <Context.Provider value={controls}>
      {unsaved && (
        <div className="sync" role="alert">
          A session is waiting to sync. <button onClick={retry}>Retry now</button>
        </div>
      )}
      <ClockContext.Provider value={{ remainingMs, progress: engine.progress(timer, now) }}>
        {children}
      </ClockContext.Provider>
    </Context.Provider>
  );
}

export function useTimer() {
  const value = useContext(Context);
  if (!value) throw new Error('Missing timer provider');
  return value;
}

export function useClock() {
  const value = useContext(ClockContext);
  if (!value) throw new Error('Missing timer provider');
  return value;
}
