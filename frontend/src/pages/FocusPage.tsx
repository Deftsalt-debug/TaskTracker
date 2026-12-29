import { memo, useEffect, useState } from 'react';
import { FiPlay, FiPause, FiRotateCcw, FiSkipForward, FiSliders } from 'react-icons/fi';
import { useTasks } from '../tasks';
import { useClock, useTimer } from '../timer/TimerContext';
import { DURATION_LIMITS, LONG_BREAK_EVERY, PHASES, PHASE_LABELS, formatClock } from '../timer/engine';

const TickMarks = memo(function TickMarks() {
  return Array.from({ length: 60 }, (_, i) => (
    <path
      key={i}
      transform={'rotate(' + i * 6 + ' 180 180)'}
      d={'M180 18v' + (i % 5 ? 8 : 15)}
      stroke={i % 5 ? '#aaa8a1' : 'var(--ink)'}
      strokeWidth={i % 5 ? 1 : 2}
    />
  ));
});

function Clock() {
  const { progress } = useClock();
  return (
    <svg aria-hidden="true" className="face" viewBox="0 0 360 360">
      <circle cx="180" cy="180" r="168" fill="var(--paper)" stroke="var(--line)" />
      <TickMarks />
      <circle cx="180" cy="180" r="138" fill="none" stroke="var(--line)" strokeWidth="6" />
      <circle
        transform="rotate(-90 180 180)"
        cx="180"
        cy="180"
        r="138"
        fill="none"
        stroke="currentColor"
        strokeWidth="6"
        pathLength="1"
        strokeDasharray="1"
        strokeDashoffset={progress}
        strokeLinecap="round"
      />
      <circle
        transform={'rotate(' + -360 * progress + ' 180 180)'}
        cx="180"
        cy="42"
        r="7"
        fill="currentColor"
      />
    </svg>
  );
}

function Countdown() {
  const { remainingMs } = useClock();
  return (
    <strong role="timer" aria-live="off">
      {formatClock(remainingMs)}
    </strong>
  );
}

export default function FocusPage() {
  const { timer, start, pause, reset, skip, goToPhase, selectTask, setDurations } = useTimer();
  const { tasks, error, refresh } = useTasks();
  const [settings, setSettings] = useState(false);
  const running = timer.status === 'running';
  const toggle = running ? pause : start;
  const task = tasks.find((t) => t.id === timer.taskId);
  const untilBreak = LONG_BREAK_EVERY - (timer.completedWork % LONG_BREAK_EVERY);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.code !== 'Space' ||
        event.repeat ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        (event.target instanceof HTMLElement &&
          event.target.closest('button,input,select,textarea,a,[contenteditable]'))
      )
        return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  return (
    <section className="timer-layout">
      <div className="clock-panel">
        <h1 className="sr">Focus timer</h1>
        <div className="modes" role="group" aria-label="Timer phase">
          {PHASES.map((phase) => (
            <button
              key={phase}
              aria-pressed={timer.phase === phase}
              onClick={() => {
                if (timer.phase !== phase) goToPhase(phase);
              }}
            >
              {PHASE_LABELS[phase]}
            </button>
          ))}
        </div>
        <div className={'clock ' + timer.phase}>
          <Clock />
          <div className="clock-content">
            <span className="dateline">
              {timer.status === 'paused' ? 'Paused' : PHASE_LABELS[timer.phase]}
            </span>
            <Countdown />
            <p>
              {timer.phase === 'work'
                ? (task?.title ?? 'No task selected')
                : 'Step away from the screen'}
            </p>
          </div>
        </div>
        <div className="controls">
          <button className="icon" aria-label="Reset timer" title="Reset timer" onClick={reset}>
            <FiRotateCcw />
          </button>
          <button className="primary" onClick={toggle}>
            {running ? <FiPause /> : <FiPlay />}
            {running ? 'Pause' : timer.status === 'paused' ? 'Resume' : 'Start'}
          </button>
          <button className="icon" aria-label="Skip phase" title="Skip phase" onClick={skip}>
            <FiSkipForward />
          </button>
        </div>
        <p className="keyhint">
          <kbd>Space</kbd> to start or pause
        </p>
      </div>
      <div className="focus-detail">
        <h2>{timer.phase === 'work' ? 'Working on' : 'Next focus'}</h2>
        {error ? (
          <p role="alert">
            {error} <button onClick={refresh}>Retry</button>
          </p>
        ) : (
          <select
            value={task?.id ?? ''}
            aria-label="Working on"
            onChange={(e) => selectTask(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">No task selected</option>
            {tasks
              .filter((t) => !t.is_completed || t.id === timer.taskId)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.completed_pomodoros}/{t.estimated_pomodoros})
                </option>
              ))}
          </select>
        )}
        {task && (
          <p>
            {task.completed_pomodoros} of {task.estimated_pomodoros} sessions logged on this task.
          </p>
        )}
        <div className="cycle">
          <div aria-hidden="true">
            {Array.from({ length: LONG_BREAK_EVERY }, (_, i) => (
              <i key={i} className={i < timer.completedWork % LONG_BREAK_EVERY ? 'filled' : ''} />
            ))}
          </div>
          <strong>{timer.completedWork} finished</strong>
          <span>Long break in {untilBreak}</span>
        </div>
        <button className="lengths" onClick={() => setSettings(!settings)} aria-expanded={settings}>
          <FiSliders /> Session lengths
        </button>
        {settings && (
          <fieldset>
            <legend>Minutes per phase</legend>
            {PHASES.map((phase) => (
              <label key={phase}>
                {PHASE_LABELS[phase]}
                <input
                  type="number"
                  min={DURATION_LIMITS.min}
                  max={DURATION_LIMITS.max}
                  defaultValue={timer.durations[phase]}
                  inputMode="numeric"
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                  onBlur={(event) => {
                    const n = event.target.valueAsNumber;
                    if (Number.isInteger(n) && n >= DURATION_LIMITS.min && n <= DURATION_LIMITS.max)
                      setDurations({ [phase]: n });
                    else event.target.value = String(timer.durations[phase]);
                  }}
                />
              </label>
            ))}
            <small>Use 1–120 minutes. An active timer keeps its original length.</small>
          </fieldset>
        )}
      </div>
    </section>
  );
}
