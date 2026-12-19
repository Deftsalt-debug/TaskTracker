import { useTasks } from '../../tasks';
import { lanes, LANES } from '../../domain';
import { isSameLocalDay } from '../../lib/dates';

export default function DashboardFooter() {
  const { tasks, loading, error } = useTasks();
  if (loading || error) return null;
  const stats = lanes.map((lane) => ({
    label: LANES[lane],
    count: tasks.filter((t) => t.category === lane).length,
  }));
  const today = tasks.filter((t) => t.completed_at && isSameLocalDay(t.completed_at)).length;
  const rate = tasks.length ? Math.round((100 * stats[3].count) / tasks.length) : 0;
  return (
    <footer className="wrap stats" aria-label="Task totals">
      <strong>{tasks.length} tasks</strong>
      {stats.map((s) => (
        <span key={s.label}>
          {s.label} <b>{s.count}</b>
        </span>
      ))}
      <span>
        Done today <b>{today}</b>
      </span>
      <span>
        <progress aria-label="Board completion" value={rate} max="100" /> {rate}% complete
      </span>
    </footer>
  );
}
