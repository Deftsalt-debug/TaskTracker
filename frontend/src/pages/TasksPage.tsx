import { useTasks } from '../tasks';
import TaskBoard from '../components/tasks/TaskBoard';

export default function TasksPage() {
  const { loading, error, refresh } = useTasks();
  if (loading) return <p role="status">Loading tasks…</p>;
  if (error)
    return (
      <section className="notice">
        <h1>Tasks unavailable</h1>
        <p role="alert">{error}</p>
        <button className="secondary" onClick={refresh}>
          Try again
        </button>
      </section>
    );
  return <TaskBoard />;
}
