import test from 'node:test';
import assert from 'node:assert/strict';
import { seedDemoData } from '../src/demo.js';

test('the demo has open work due today and yesterday on either side of UTC midnight', () => {
  for (const [today, expected] of [['2026-01-01', '2026-01-01'], ['2025-12-31', '2025-12-31'], ['garbage', '2025-12-31'], ['2090-02-20', '2025-12-31']]) {
    const open = [];
    const db = { run(sql, params) {
      if (sql.includes('INSERT INTO tasks') && !params[8]) open.push(params[4]);
      return {id: 1};
    }};
    seedDemoData(db, 1, Date.parse('2025-12-31T23:00:00Z'), today);
    assert.ok(open.includes(expected));
    assert.ok(open.includes(new Date(Date.parse(expected)-86400000).toISOString().slice(0,10)));
  }
});
