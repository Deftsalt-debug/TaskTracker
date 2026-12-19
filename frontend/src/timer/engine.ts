export const PHASES = ['work', 'short_break', 'long_break'] as const;
export type Phase = (typeof PHASES)[number];
export const PHASE_LABELS = { work: 'Focus', short_break: 'Short break', long_break: 'Long break' };
export const DEFAULT_DURATIONS = { work: 25, short_break: 5, long_break: 15 };
export const DURATION_LIMITS = { min: 1, max: 120 };
export const LONG_BREAK_EVERY = 4;

type Durations = Record<Phase, number>;
export interface Timer {
  phase: Phase;
  status: 'idle' | 'running' | 'paused';
  endsAt: number | null;
  remainingMs: number;
  startedAt: number | null;
  completedWork: number;
  taskId: number | null;
  durations: Durations;
  activeMinutes: number;
}
export interface Session {
  phase: Phase;
  taskId: number | null;
  startedAt: number;
  endedAt: number;
  minutes: number;
  completed: boolean;
}

export function initialTimer(durations: Durations = DEFAULT_DURATIONS): Timer {
  return {
    phase: 'work',
    status: 'idle',
    endsAt: null,
    remainingMs: durations.work * 60000,
    startedAt: null,
    completedWork: 0,
    taskId: null,
    durations: { ...durations },
    activeMinutes: durations.work,
  };
}

export function remainingMs(state: Timer, now: number) {
  return state.status === 'running' && state.endsAt !== null
    ? Math.max(0, Math.min(state.activeMinutes * 60000, state.endsAt - now))
    : state.remainingMs;
}

export function progress(state: Timer, now: number) {
  return Math.max(0, Math.min(1, 1 - remainingMs(state, now) / (state.activeMinutes * 60000)));
}

export function isDue(state: Timer, now: number) {
  return state.status === 'running' && state.endsAt !== null && now >= state.endsAt;
}

export function start(state: Timer, now: number): Timer {
  if (state.status === 'running') return state;
  return {
    ...state,
    status: 'running',
    endsAt: now + state.remainingMs,
    startedAt: state.startedAt ?? now,
  };
}

export function pause(state: Timer, now: number): Timer {
  if (state.status !== 'running') return state;
  return { ...state, status: 'paused', remainingMs: remainingMs(state, now), endsAt: null };
}

export function goToPhase(state: Timer, phase: Phase): Timer {
  const minutes = state.durations[phase];
  return {
    ...state,
    phase,
    status: 'idle',
    endsAt: null,
    remainingMs: minutes * 60000,
    startedAt: null,
    activeMinutes: minutes,
  };
}

export const reset = (state: Timer) => goToPhase(state, state.phase);

export function nextPhase(phase: Phase, completedWork: number): Phase {
  if (phase !== 'work') return 'work';
  return completedWork > 0 && completedWork % LONG_BREAK_EVERY === 0 ? 'long_break' : 'short_break';
}

export function finish(state: Timer, now: number, { completed = true } = {}) {
  const completedWork = state.completedWork + Number(state.phase === 'work' && completed);
  const elapsed = state.activeMinutes - remainingMs(state, now) / 60000;
  const session: Session | null =
    state.startedAt === null
      ? null
      : {
          phase: state.phase,
          taskId: state.phase === 'work' ? state.taskId : null,
          startedAt: state.startedAt,
          endedAt: Math.max(
            state.startedAt,
            completed && state.endsAt !== null ? Math.min(now, state.endsAt) : now,
          ),
          minutes: completed ? state.activeMinutes : Math.max(1, Math.round(elapsed)),
          completed,
        };
  return {
    state: goToPhase({ ...state, completedWork }, nextPhase(state.phase, completedWork)),
    session,
  };
}

export const selectTask = (state: Timer, taskId: number | null): Timer => ({ ...state, taskId });

export function setDurations(state: Timer, patch: Partial<Record<Phase, number | string>>): Timer {
  const durations = { ...state.durations };
  for (const phase of PHASES) {
    const raw = patch[phase];
    if ((typeof raw !== 'string' && typeof raw !== 'number') || raw === '') continue;
    const value = Math.round(Number(raw));
    if (Number.isFinite(value))
      durations[phase] = Math.min(DURATION_LIMITS.max, Math.max(DURATION_LIMITS.min, value));
  }
  const next = { ...state, durations };
  return state.status === 'idle' ? reset(next) : next;
}

export function restoreTimer(input: unknown): Timer {
  const fresh = initialTimer();
  if (!input || typeof input !== 'object') return fresh;
  const saved = input as Partial<Timer>;
  const durations = setDurations(fresh, saved.durations ?? {}).durations;
  const phase = saved.phase && PHASES.includes(saved.phase) ? saved.phase : 'work';
  const valid = (value: unknown): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;
  const base = goToPhase(
    {
      ...fresh,
      durations,
      completedWork: valid(saved.completedWork) ? saved.completedWork : 0,
      taskId: valid(saved.taskId) && saved.taskId > 0 ? saved.taskId : null,
    },
    phase,
  );
  if ((saved.status !== 'running' && saved.status !== 'paused') || !valid(saved.startedAt)) return base;
  const activeMinutes =
    valid(saved.activeMinutes) && saved.activeMinutes > 0 && saved.activeMinutes <= 120
      ? saved.activeMinutes
      : durations[phase];
  if (!valid(saved.remainingMs) || saved.remainingMs > activeMinutes * 60000) return base;
  if (saved.status === 'running' && (!valid(saved.endsAt) || saved.endsAt < saved.startedAt))
    return base;
  return {
    ...base,
    status: saved.status,
    remainingMs: saved.remainingMs,
    activeMinutes,
    startedAt: saved.startedAt,
    endsAt: saved.status === 'running' ? (saved.endsAt ?? null) : null,
  };
}

export function formatClock(ms: number) {
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}
