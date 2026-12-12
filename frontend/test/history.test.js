import test from 'node:test';
import assert from 'node:assert/strict';
import {dayKey, groupDays, focusWeek, duration} from '../src/lib/history.js';

test('groups local timestamps newest first and keeps undated tasks', () => {
  const a = new Date(2025,11,31,23,55), b = new Date(2026,0,1,0,3);
  const rows = [{t:null},{t:a},{t:b},{t:new Date(+b + 1000)}];
  const days = groupDays(rows,'t');
  assert.deepEqual([...days.keys()],['2026-01-01','2025-12-31','']);
  assert.equal(days.get(dayKey(b))[0],rows[3]);
  assert.equal(rows[0].t,null);
});
test('focus includes only finished work in the last seven local days', () => {
  const today = new Date(2026,0,3,23,30);
  const row = {t:today,completed:1,session_type:'work',duration_minutes:25};
  const week = focusWeek(groupDays([row,{...row,session_type:'short_break'},
    {...row,completed:0},{...row,t:new Date(2025,11,27)},{...row,t:new Date(2025,11,28)}],'t'),today);
  assert.deepEqual(week.map(day => day.minutes),[25,0,0,0,0,0,25]);
  assert.equal(duration(60),'1h');
  assert.equal(duration(75),'1h 15m');
  assert.equal(duration(0),'0 min');
});
