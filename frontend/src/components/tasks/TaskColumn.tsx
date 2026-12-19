import { useDroppable } from '@dnd-kit/core';
import { FiPlus } from 'react-icons/fi';
import { LANES, type Task, type Lane } from '../../domain';
import TaskCard, { type Actions } from './TaskCard';

type Props = {
  lane: Lane;
  tasks: Task[];
  filtered: boolean;
  pending: Set<number>;
  actions: Actions;
  add: () => void;
};
export default function TaskColumn({ lane, tasks, filtered, add, actions, pending }: Props) {
  const { setNodeRef, isOver } = useDroppable({ id: lane });
  const target = isOver || actions.keyboard.selection?.destination === lane;
  return (
    <section
      ref={setNodeRef}
      className={'lane ' + lane + (target ? ' over' : '')}
      aria-labelledby={'lane-' + lane}
    >
      <header>
        <h2 id={'lane-' + lane}>{LANES[lane]}</h2>
        <span>{tasks.length}</span>
        <button className="icon" aria-label={'Add a task to ' + LANES[lane]} onClick={add}>
          <FiPlus />
        </button>
      </header>
      {tasks.map((task) => (
        <TaskCard key={task.id} task={task} actions={actions} pending={pending.has(task.id)} />
      ))}
      {!tasks.length &&
        (filtered ? (
          <p className="empty">No matches</p>
        ) : (
          <button className="empty" onClick={add}>
            <FiPlus /> Add task
          </button>
        ))}
    </section>
  );
}
