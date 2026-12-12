// Use local calendar boundaries, including on clock-change weekends.
export function dayKey(timestamp) {
  if (timestamp == null) return '';
  const d = new Date(timestamp);
  if (!Number.isFinite(d.getTime())) return '';
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
    .map(part => String(part).padStart(2, '0')).join('-');
}

export function groupDays(entries, field) {
  const groups = new Map();
  for (const row of entries) {
    const day = dayKey(row[field]);
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(row);
  }
  for (const group of groups.values()) {
    group.sort((a, b) => new Date(b[field]) - new Date(a[field]));
  }
  return new Map([...groups].sort(([a], [b]) => b.localeCompare(a)));
}

export function focusWeek(sessionsByDay, today = new Date()) {
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + i);
    const key = dayKey(day);
    const minutes = (sessionsByDay.get(key) || []).reduce((sum, row) =>
      row.completed && row.session_type === 'work' ? sum + Number(row.duration_minutes) : sum, 0);
    return { day, key, minutes };
  });
}

export function duration(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return rest + ' min';
  return hours + 'h' + (rest ? ' ' + rest + 'm' : '');
}
