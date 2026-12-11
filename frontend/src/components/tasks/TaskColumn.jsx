import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { AnimatePresence, motion } from 'framer-motion';
import { FaPlus } from 'react-icons/fa';
import TaskCard from './TaskCard';

const emptyHint = {
  priority: 'Add a priority task',
  upcoming: 'Add an upcoming task',
  in_progress: 'Add work in progress',
  completed: 'Add a completed task',
};

/** One column of the board, and a drop target for dragged cards. */
const TaskColumn = ({ id, label, color, tasks, filtered, onAddTask, onEditTask, onDeleteTask, onFocusTask, onToggle }) => {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <section
      ref={setNodeRef}
      aria-labelledby={`column-${id}`}
      className={`lane flex flex-col transition-colors ${isOver ? 'bg-white/70 ring-2 ring-completed' : ''}`}
    >
      <header className="lane-title flex items-center gap-2">
        <span className={`w-1.5 h-5 rounded-sm ${color}`} aria-hidden="true" />
        <h3 id={`column-${id}`} className="font-bold text-gunmetal">{label}</h3>
        <span className="text-xs font-semibold text-gunmetal bg-white/80 px-2 py-0.5 rounded-full tabular-nums" aria-label={`${tasks.length} tasks`}>{tasks.length}</span>
        <button
          type="button"
          onClick={onAddTask}
          aria-label={`Add a task to ${label}`}
          className="ml-auto grid place-items-center w-11 h-11 rounded-lg text-gunmetal hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-completed transition-colors"
        >
          <FaPlus size={12} aria-hidden="true" />
        </button>
      </header>

      <div className={`relative flex-col gap-2.5 ${filtered && tasks.length === 0 ? 'hidden sm:flex sm:min-h-[80px]' : 'flex min-h-[120px]'}`}>
        <AnimatePresence initial={false} mode="popLayout">
          {tasks.map((task) => (
            <motion.div key={task.id} layout initial={{ y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.18 }}>
              <TaskCard task={task} onEdit={onEditTask} onDelete={onDeleteTask} onFocus={onFocusTask} onToggle={onToggle} />
            </motion.div>
          ))}
        </AnimatePresence>

        {tasks.length === 0 && filtered && <p className="p-3 text-sm text-gunmetal">No matching tasks</p>}
        {tasks.length === 0 && !filtered && (
          <button
            type="button"
            onClick={onAddTask}
            className="flex-1 grid place-items-center rounded-xl border-2 border-dashed border-smoke/40 text-sm text-smoke px-3 py-8 hover:border-completed hover:text-completed transition-colors"
          >
            {emptyHint[id]}
          </button>
        )}
      </div>
    </section>
  );
};

export default TaskColumn;
