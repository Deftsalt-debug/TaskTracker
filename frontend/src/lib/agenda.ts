import type { Task } from '../domain';
import { daysUntil, parseDay } from './dates.ts';
export function isOpen(task: Task) {
  return !task.is_completed && task.category !== 'completed';
}

export function remainingSessions(task: Task) {
  return Math.max(0, task.estimated_pomodoros - task.completed_pomodoros);
}

type Group = {
  key: string;
  date: Date | null;
  days: number | null;
  tasks: Task[];
  sessions: number;
};
const weight = { high: 0, medium: 1, low: 2 };
export function agenda(tasks: Task[], today: Date) {
  const groups = new Map<string, Group>();
  for (const task of tasks) {
    if (!isOpen(task)) continue;
    const date = parseDay(task.due_date);
    const key = date && task.due_date ? task.due_date : 'undated';
    let group = groups.get(key);
    if (!group) {
      group = { key, date, days: date ? daysUntil(date, today) : null, tasks: [], sessions: 0 };
      groups.set(key, group);
    }
    group.tasks.push(task);
    group.sessions += remainingSessions(task);
  }
  for (const group of groups.values()) {
    group.tasks.sort((a, b) => weight[a.priority_level] - weight[b.priority_level]);
  }
  return Array.from(groups.values()).sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity));
}
