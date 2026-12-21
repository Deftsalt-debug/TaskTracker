import { useEffect, useState } from 'react';
import { FiCheck, FiPlay, FiPlus } from 'react-icons/fi';
import { LANES, type Task } from '../../domain';
import { agenda } from '../../lib/agenda';
import type { Actions } from './TaskCard';

type Props = {
  tasks: Task[];
  today: Date;
  actions: Actions;
  complete: (task: Task, focusTarget: HTMLButtonElement | null) => void;
  pending: Set<number>;
  filtered: boolean;
  clear: () => void;
  add: () => void;
};

// Keep dates correct after sleep or midnight without a minute-by-minute poll.
export function useToday() {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    let handle: number;
    function update() {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      setToday(now);
      window.clearTimeout(handle);
      handle = window.setTimeout(update, next.getTime() - now.getTime() + 50);
    }
    update();
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearTimeout(handle);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return today;
}

function dayLabel(date: Date | null, days: number | null, today: Date) {
  if (!date) return 'No due date';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  });
}

export default function Agenda({
  tasks,
  today,
  actions,
  complete,
  pending,
  filtered,
  clear,
  add,
}: Props) {
  const groups = agenda(tasks, today);
  if (!groups.length)
    return (
      <div className="agenda-empty">
        <h2>{filtered ? 'No open tasks match' : 'No open tasks'}</h2>
        <button className="secondary" onClick={filtered ? clear : add}>
          {!filtered && <FiPlus />}
          {filtered ? 'Clear search' : 'Add a task'}
        </button>
      </div>
    );
  return (
    <div className="agenda">
      {groups.map(({ date, days, key, tasks: items, sessions }) => {
        const late = days !== null && days < 0;
        return (
          <section
            key={key}
            className={'day-group' + (late ? ' late' : '')}
            aria-labelledby={'day-' + key}
          >
            <header>
              <h2 id={'day-' + key}>
                {date ? <time dateTime={key}>{dayLabel(date, days, today)}</time> : 'No due date'}
              </h2>
              {date && (
                <span>
                  {late
                    ? 'Overdue'
                    : date.toLocaleDateString(
                        undefined,
                        (days ?? 0) < 2 ? { month: 'short', day: 'numeric' } : { weekday: 'long' },
                      )}
                </span>
              )}
            </header>
            <div>
              {items.map((task) => {
                const saving = pending.has(task.id);
                const estimated = task.estimated_pomodoros;
                return (
                  <article
                    aria-label={task.title}
                    key={task.id}
                    aria-busy={saving}
                    className="agenda-row"
                  >
                    <button
                      className="agenda-check"
                      id={'agenda-complete-' + task.id}
                      aria-label={'Complete ' + task.title}
                      title="Complete task"
                      disabled={saving}
                      onClick={(e) => {
                        // Keep keyboard users in the same part of the list on optimistic moves.
                        const buttons = [
                          ...document.querySelectorAll<HTMLButtonElement>('.agenda-check:enabled'),
                        ];
                        const index = buttons.indexOf(e.currentTarget);
                        const next =
                          buttons[index + 1] ??
                          buttons[index - 1] ??
                          document.querySelector<HTMLButtonElement>(
                            '.task-views button[aria-pressed=true]',
                          );
                        next?.focus({ preventScroll: true });
                        complete(task, next);
                      }}
                    >
                      <FiCheck />
                    </button>
                    <div className="agenda-description">
                      <h3>
                        <button
                          disabled={saving}
                          id={'agenda-edit-' + task.id}
                          onClick={() => actions.edit(task)}
                          aria-label={'Edit ' + task.title}
                        >
                          {task.title}
                        </button>
                      </h3>
                      <div className="meta">
                        <span className={'priority ' + task.priority_level}>
                          {task.priority_level}
                        </span>
                        <span>{LANES[task.category]}</span>
                        {estimated > 0 && (
                          <span>
                            {task.completed_pomodoros} / {estimated} sessions
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      className="agenda-focus"
                      disabled={saving}
                      onClick={() => actions.focus(task)}
                    >
                      <FiPlay />
                      Focus
                    </button>
                  </article>
                );
              })}
              {items.length > 1 && sessions > 0 && (
                <p className="day-load">
                  {sessions} estimated {sessions === 1 ? 'session' : 'sessions'} left
                </p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
