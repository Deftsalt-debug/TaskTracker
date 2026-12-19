import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { FiPlus, FiSearch, FiX } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { LANES, lanes, type Task, type TaskDraft, type Lane } from '../../domain';
import { useTasks } from '../../tasks';
import { useTimer } from '../../timer/TimerContext';
import api, { errorMessage } from '../../api/axiosInstance';
import TaskColumn from './TaskColumn';
import TaskCard, { type Actions } from './TaskCard';
import TaskModal from './TaskModal';

const coordinates: KeyboardCoordinateGetter = (event, { context, currentCoordinates }) => {
  const { droppableRects, over, collisionRect } = context;
  if (!over || !collisionRect || !event.code.startsWith('Arrow')) return;
  const direction = ['ArrowLeft', 'ArrowUp'].includes(event.code) ? -1 : 1;
  const next = droppableRects.get(lanes[lanes.indexOf(over.id as Lane) + direction]);
  if (!next) return;
  return {
    x: currentCoordinates.x + next.left - collisionRect.left + (next.width - collisionRect.width) / 2,
    y: currentCoordinates.y + next.top - collisionRect.top + (next.height - collisionRect.height) / 2,
  };
};

export default function TaskBoard() {
  const navigate = useNavigate();
  const { tasks, upsert, remove } = useTasks();
  const { selectTask, timer } = useTimer();
  const [active, setActive] = useState<Task | null>(null);
  const [editing, setEditing] = useState<TaskDraft | null>(null);
  const [pending, setPending] = useState(new Set<number>());
  const [query, setQuery] = useState('');
  const [lane, setLane] = useState<Lane | 'all'>('all');
  const search = useRef<HTMLInputElement>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: coordinates }),
  );
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        editing ||
        active ||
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
        setEditing({ category: lane === 'all' ? 'upcoming' : lane });
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [editing, active, lane]);
  const needle = query.toLowerCase().trim();
  const visible = tasks.filter(
    (task) =>
      (lane === 'all' || task.category === lane) &&
      (!needle || (task.title + ' ' + (task.description ?? '')).toLowerCase().includes(needle)),
  );
  async function change(task: Task, destination?: Lane) {
    if (pending.has(task.id) || task.category === destination) return;
    setPending((ids) => new Set(ids).add(task.id));
    try {
      if (destination) {
        upsert({ ...task, category: destination, is_completed: destination === 'completed' });
        const { data } = await api.put<{ data: Task }>('/tasks/' + task.id, { category: destination });
        upsert(data.data);
        if (lane !== 'all') toast.success('Moved to ' + LANES[destination]);
      } else {
        await api.delete('/tasks/' + task.id);
        if (timer.taskId === task.id) selectTask(null);
        remove(task.id);
        toast.success('Task deleted');
      }
    } catch (error) {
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
    edit: setEditing,
    move: change,
    remove: (task) => change(task),
    focus: (task) => {
      selectTask(task.id);
      if (timer.phase !== 'work') toast('Selected for your next focus session.');
      navigate('/focus');
    },
  };
  function create() {
    setEditing({ category: lane === 'all' ? 'upcoming' : lane });
  }
  return (
    <>
      <header className="board-tools">
        <div>
          <p className="dateline">
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })}
          </p>
          <h1>My tasks</h1>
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
      {needle && (
        <p role="status" className="matches">
          {visible.length} of {tasks.length} tasks
        </p>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={(event) => setActive(tasks.find((t) => t.id === event.active.id) ?? null)}
        onDragCancel={() => setActive(null)}
        onDragEnd={({ over }) => {
          if (over && active && lanes.includes(over.id as Lane)) void change(active, over.id as Lane);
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
      {editing && (
        <TaskModal
          task={editing}
          onClose={() => setEditing(null)}
          onSave={(saved) => {
            upsert(saved);
            if (lane !== 'all') setLane(saved.category);
            setQuery('');
            setEditing(null);
            toast.success(editing.id ? 'Task updated' : 'Task created');
          }}
        />
      )}
    </>
  );
}
