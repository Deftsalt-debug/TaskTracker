import { daysUntil, parseDay } from './dates.js';

export function filterTasks(tasks, scope, query, today) {
  const needle = query.toLowerCase().trim();
  return tasks.filter((task) => {
    if (scope !== 'All' && task.category === 'completed') return false;
    if (scope === 'Due today' || scope === 'Overdue') {
      const date = parseDay(task.due_date);
      if (!date) return false;
      const remaining = daysUntil(date, today);
      if (scope === 'Due today' ? remaining !== 0 : remaining >= 0) return false;
    }
    return `${task.title} ${task.description || ''}`.toLowerCase().includes(needle);
  });
}
