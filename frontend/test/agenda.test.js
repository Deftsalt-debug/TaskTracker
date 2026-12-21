import test from 'node:test';
import assert from 'node:assert/strict';
import { agenda, remainingSessions } from '../src/lib/agenda.ts';
const make = (id, due_date, priority_level = 'medium') => ({
  id,
  due_date,
  priority_level,
  category: 'upcoming',
  is_completed: false,
  estimated_pomodoros: 3,
  completed_pomodoros: 1,
});
test('date groups keep undated tasks, omit completed work and never mutate the board', () => {
  const tasks = [
    make(1, null),
    make(2, '2026-03-09'),
    make(3, '2026-03-08'),
    make(4, '2026-03-09', 'high'),
    { ...make(5, '2026-03-07'), is_completed: true },
    make(6, '2026-03-07'),
    make(7, '2026-02-29'),
    { ...make(8, '2026-03-07'), category: 'completed' },
    make(9, '2026-03-09', 'high'),
  ];
  const before = structuredClone(tasks);
  const sorted = agenda(tasks, new Date(2026, 2, 8, 22));
  assert.deepEqual(
    sorted.map((g) => g.tasks.map((t) => t.id)),
    [[6], [3], [4, 9, 2], [1, 7]],
  );
  assert.deepEqual(
    sorted.map((g) => g.days),
    [-1, 0, 1, null],
  );
  assert.deepEqual(tasks, before);
});
test('finished estimates never create negative work or hide a task', () => {
  const tasks = [
    make(1, null),
    { ...make(2, null), estimated_pomodoros: 0 },
    { ...make(3, null), completed_pomodoros: 5 },
  ];
  assert.deepEqual(tasks.map(remainingSessions), [2, 0, 0]);
  assert.equal(agenda(tasks, new Date())[0].sessions, 2);
  assert.deepEqual(agenda([], new Date()), []);
});
