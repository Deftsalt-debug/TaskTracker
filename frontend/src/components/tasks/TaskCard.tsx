import { useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { FiPlay, FiCheck, FiTrash2, FiCalendar, FiEdit2, FiMove, FiRotateCcw } from 'react-icons/fi';
import { LANES, lanes, type Lane, type Task } from '../../domain';
import type { useKeyboardMove } from './useKeyboardMove';
import { describeDue } from '../../lib/dates';

export interface Actions {
  keyboard: ReturnType<typeof useKeyboardMove>;
  edit: (task: Task) => void;
  focus: (task: Task) => void;
  move: (task: Task, lane: Lane) => void;
  remove: (task: Task) => void;
}
type Props = { task: Task; actions: Actions; pending: boolean; overlay?: boolean };

export default function TaskCard({ task, actions, pending, overlay = false }: Props) {
  const [confirming, setConfirming] = useState(false);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: overlay ? 'preview-' + task.id : task.id,
    disabled: overlay || pending,
  });
  const { keyboard } = actions;
  const destination = keyboard.selection?.id === task.id ? keyboard.selection.destination : null;
  const done = task.category === 'completed';
  const due = !done && describeDue(task.due_date);
  const { completed_pomodoros: count, estimated_pomodoros: estimate, title } = task;
  return (
    <article
      inert={overlay}
      ref={setNodeRef}
      aria-label={title}
      className={'card' + (overlay ? ' ghost' : '') + (isDragging ? ' moving' : '')}
      aria-busy={pending}
    >
      <div className="card-head">
        <button
          aria-label={(done ? 'Reopen ' : 'Complete ') + title}
          className="check"
          onClick={() => actions.move(task, done ? 'in_progress' : 'completed')}
          disabled={pending}
        >
          {done ? <FiCheck /> : null}
        </button>
        <h3>
          <button onClick={() => actions.edit(task)} disabled={pending}>
            {title}
          </button>
        </h3>
        {!overlay && (
          <button
            className="grip"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            id={'grip-' + task.id}
            aria-describedby="move-instructions"
            aria-pressed={isDragging || !!destination}
            disabled={pending}
            onKeyDown={(event) => {
              if (!isDragging) keyboard.onKey(event, task);
            }}
            onBlur={() => {
              if (destination) keyboard.cancel();
            }}
            onClick={(event) => {
              if (event.detail === 0 && !isDragging) keyboard.toggle(task);
            }}
            aria-label={'Drag ' + title}
          >
            <svg viewBox="0 0 12 18" aria-hidden="true">
              {[3, 9, 15].map((y) => (
                <g key={y}>
                  <circle cx="3" cy={y} r="1.45" />
                  <circle cx="9" cy={y} r="1.45" />
                </g>
              ))}
            </svg>
          </button>
        )}
      </div>
      {destination && (
        <p className="move-hint" role="status">
          Move to <strong>{LANES[destination]}</strong>. Arrows to change, Space to drop, Esc to cancel.
        </p>
      )}
      {!done && (
        <>
          {task.description && <p className="description">{task.description}</p>}
          <div className="meta">
            <span className={'priority ' + task.priority_level}>{task.priority_level}</span>
            {due && (
              <span className={due.tone}>
                <FiCalendar />
                {due.label}
              </span>
            )}
          </div>
          {estimate > 0 && (
            <div className="meter">
              <progress value={Math.min(estimate, count)} max={estimate} aria-label="Focus sessions" />
              <span>
                {count} / {estimate}
              </span>
            </div>
          )}
        </>
      )}
      {!overlay && (
        <div className="actions">
          {confirming ? (
            <>
              <span>Delete task?</span>
              <button autoFocus className="plain" onClick={() => setConfirming(false)}>
                Keep
              </button>
              <button className="danger" disabled={pending} onClick={() => actions.remove(task)}>
                Delete
              </button>
            </>
          ) : (
            <>
              {done ? (
                <button
                  className="card-focus"
                  disabled={pending}
                  onClick={() => actions.move(task, 'in_progress')}
                >
                  <FiRotateCcw /> Reopen
                </button>
              ) : (
                <button className="card-focus" disabled={pending} onClick={() => actions.focus(task)}>
                  <FiPlay /> Focus
                </button>
              )}
              <label className="move icon" title="Move task">
                <FiMove />
                <select
                  aria-label={'Move ' + title}
                  value={task.category}
                  disabled={pending}
                  onChange={(e) => actions.move(task, e.target.value as Lane)}
                >
                  {lanes.map((k) => (
                    <option key={k} value={k}>
                      {LANES[k]}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="icon"
                aria-label={'Edit ' + title}
                title="Edit"
                disabled={pending}
                onClick={() => actions.edit(task)}
              >
                <FiEdit2 />
              </button>
              <button
                className="icon delete"
                aria-label={'Delete ' + title}
                title="Delete"
                disabled={pending}
                onClick={() => setConfirming(true)}
              >
                <FiTrash2 />
              </button>
            </>
          )}
        </div>
      )}
    </article>
  );
}
