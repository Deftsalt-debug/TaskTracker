import test from 'node:test';
import assert from 'node:assert/strict';
import { filterTasks } from '../src/lib/taskFilters.js';

const tasks = [
  { title: 'Read', due_date: '2026-10-01' },
  { title: 'Set up', due_date: '2026-10-02', description: 'Compiler' },
  { title: 'Build', category: 'completed', due_date: '2026-10-02' },
  { title: 'Inbox' },
];
const now = new Date(2026, 9, 2, 0, 1);

test('date scopes exclude completed and undated cards', () => {
  assert.deepEqual(filterTasks(tasks, 'Due today', '', now), [tasks[1]]);
  assert.deepEqual(filterTasks(tasks, 'Overdue', '', now), [tasks[0]]);
  assert.equal(filterTasks(tasks, 'Open', '', now).length, 3);
  assert.equal(filterTasks(tasks, 'All', '', now).length, 4);
});
test('search composes with scope, including across midnight', () => {
  assert.deepEqual(filterTasks(tasks, 'Open', ' compiler ', now), [tasks[1]]);
  assert.deepEqual(filterTasks(tasks, 'Overdue', 'COMPILER', new Date(2026, 9, 3)), [tasks[1]]);
});
