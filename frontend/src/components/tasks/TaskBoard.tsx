import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { FiPlus, FiSearch, FiX, FiCalendar, FiColumns } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { LANES, lanes, type Task, type TaskDraft, type Lane } from '../../domain';
import { isOpen } from '../../lib/agenda';
import { useTasks } from '../../tasks';
import { useTimer } from '../../timer/TimerContext';
import api, { errorMessage } from '../../api/axiosInstance';
import Agenda, { useToday } from './Agenda';
import TaskColumn from './TaskColumn';
import { useKeyboardMove } from './useKeyboardMove';
import TaskCard, { type Actions } from './TaskCard';
import TaskModal from './TaskModal';

export default function TaskBoard() {
  const navigate = useNavigate();
  const today = useToday();
  const [parameters, setParameters] = useSearchParams();
  const scheduled = parameters.get('view') === 'agenda';
  const { tasks, upsert, remove } = useTasks();
  const { selectTask, timer } = useTimer();
  const [active, setActive] = useState<Task | null>(null);
  const [editing, setEditing] = useState<TaskDraft | null>(null);
  const [pending, setPending] = useState(new Set<number>());
  const [query, setQuery] = useState('');
  const [lane, setLane] = useState<Lane | 'all'>('all');
  const search = useRef<HTMLInputElement>(null);
  const create = useCallback(() => {
    setEditing({ category: scheduled || lane === 'all' ? 'upcoming' : lane });
  }, [scheduled, lane]);
  const retryFocus = useRef<{ id: number; next: HTMLButtonElement } | null>(null);
  useLayoutEffect(() => {
    const retry = retryFocus.current;
    if (!retry || pending.has(retry.id)) return;
    retryFocus.current = null;
    // Restore a failed completion only while focus is still where the list moved it.
    if (document.activeElement === retry.next) {
      document.getElementById('agenda-complete-' + retry.id)?.focus();
    }
  }, [pending]);
  const savedAgendaTask = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (editing || savedAgendaTask.current === null) return;
    const editButton = document.getElementById('agenda-edit-' + savedAgendaTask.current);
    savedAgendaTask.current = null;
    // A due date change can remount the row in a different group.
    if (document.activeElement === document.body) (editButton ?? search.current)?.focus();
  }, [editing]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const keyboard = useKeyboardMove(pending, change);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        editing ||
        active ||
        keyboard.selection ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        (event.target instanceof HTMLElement &&
          event.target.closest('input,textarea,select,[contenteditable]'))
      )
        return;
      if (event.key === '/') {
        event.preventDefault();
        search.current?.focus();
      }
      if (event.key.toLowerCase() === 'n') {
        event.preventDefault();
        create();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [editing, active, keyboard.selection, create]);
  const needle = query.toLowerCase().trim();
  const visible = tasks.filter(
    (task) =>
      (scheduled ? isOpen(task) : lane === 'all' || task.category === lane) &&
      (!needle || (task.title + ' ' + (task.description ?? '')).toLowerCase().includes(needle)),
  );
  async function change(task: Task, destination?: Lane, focusTarget?: HTMLButtonElement | null) {
    if (pending.has(task.id) || task.category === destination) return;
    setPending((ids) => new Set(ids).add(task.id));
    try {
      if (destination) {
        upsert({ ...task, category: destination, is_completed: destination === 'completed' });
        const { data } = await api.put<{ data: Task }>('/tasks/' + task.id, {
          category: destination,
        });
        upsert(data.data);
        if (scheduled && destination === 'completed') toast.success('Task completed');
        else if (lane !== 'all') toast.success('Moved to ' + LANES[destination]);
      } else {
        await api.delete('/tasks/' + task.id);
        if (timer.taskId === task.id) selectTask(null);
        remove(task.id);
        toast.success('Task deleted');
      }
    } catch (error) {
      if (focusTarget && document.activeElement === focusTarget) {
        retryFocus.current = { id: task.id, next: focusTarget };
      }
      if (destination) upsert(task);
      toast.error(errorMessage(error));
    } finally {
      setPending((ids) => {
        const next = new Set(ids);
        next.delete(task.id);
        return next;
      });
    }
  }

  const actions: Actions = {
    keyboard,
    edit: setEditing,
    move: change,
    remove: (task) => change(task),
    focus: (task) => {
      selectTask(task.id);
      if (timer.phase !== 'work') toast('Selected for your next focus session.');
      navigate('/focus');
    },
  };
  return (
    <>
      <header className="board-tools">
        <div>
          <p className="dateline">
            {today.toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })}
          </p>
          <div className="task-title">
            <h1>My tasks</h1>
            <div className="task-views" role="group" aria-label="Task view">
              <button
                aria-pressed={!scheduled}
                onClick={() => {
                  if (scheduled) setParameters({});
                }}
              >
                <FiColumns />
                Board
              </button>
              <button
                aria-pressed={scheduled}
                onClick={() => {
                  keyboard.cancel();
                  if (!scheduled) setParameters({ view: 'agenda' });
                }}
              >
                <FiCalendar />
                Agenda
              </button>
            </div>
          </div>
        </div>
        <div className="search">
          <FiSearch />
          <input
            ref={search}
            type="search"
            aria-label="Search tasks"
            value={query}
            placeholder="Search tasks"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setQuery('');
                e.currentTarget.blur();
              }
            }}
          />
          {query ? (
            <button
              className="icon"
              onClick={() => {
                setQuery('');
                search.current?.focus();
              }}
              aria-label="Clear search"
            >
              <FiX />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
        </div>
        <button className="primary" onClick={create}>
          <FiPlus /> New task <kbd>N</kbd>
        </button>
      </header>
      {!scheduled && (
        <div
          className={'lane-filters' + (lane === 'all' ? '' : ' filtered')}
          role="group"
          aria-label="Filter by column"
        >
          <button aria-pressed={lane === 'all'} onClick={() => setLane('all')}>
            All
          </button>
          {lanes.map((k) => (
            <button key={k} aria-pressed={lane === k} onClick={() => setLane(k)}>
              {LANES[k]}
            </button>
          ))}
        </div>
      )}
      {needle && (
        <p role="status" className="matches">
          {visible.length} of {scheduled ? tasks.filter(isOpen).length : tasks.length}{' '}
          {scheduled ? 'open tasks' : 'tasks'}
        </p>
      )}
      {scheduled ? (
        <Agenda
          tasks={visible}
          today={today}
          actions={actions}
          complete={(task, next) => change(task, 'completed', next)}
          pending={pending}
          filtered={!!needle}
          add={create}
          clear={() => {
            setQuery('');
            search.current?.focus();
          }}
        />
      ) : (
        <>
          <span className="sr" id="move-instructions">
            Press Space or Enter to pick up. Arrows select a column. Space or Enter drops. Escape
            cancels.
          </span>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={(event) => {
              keyboard.cancel();
              setActive(tasks.find((t) => t.id === event.active.id) ?? null);
            }}
            onDragCancel={() => setActive(null)}
            onDragEnd={({ over }) => {
              if (over && active && lanes.includes(over.id as Lane))
                void change(active, over.id as Lane);
              setActive(null);
            }}
          >
            <div className={'board' + (lane === 'all' ? '' : ' single')}>
              {lanes
                .filter((k) => lane === 'all' || lane === k)
                .map((k) => (
                  <TaskColumn
                    key={k}
                    lane={k}
                    tasks={visible.filter((t) => t.category === k)}
                    filtered={!!needle}
                    actions={actions}
                    pending={pending}
                    add={() => setEditing({ category: k })}
                  />
                ))}
            </div>
            <DragOverlay dropAnimation={null}>
              {active && <TaskCard task={active} actions={actions} pending={false} overlay />}
            </DragOverlay>
          </DndContext>
        </>
      )}
      {editing && (
        <TaskModal
          task={editing}
          onClose={() => setEditing(null)}
          onSave={(saved) => {
            if (scheduled) savedAgendaTask.current = saved.id;
            upsert(saved);
            if (!scheduled && lane !== 'all') setLane(saved.category);
            setQuery('');
            setEditing(null);
            toast.success(editing.id ? 'Task updated' : 'Task created');
          }}
        />
      )}
    </>
  );
}
