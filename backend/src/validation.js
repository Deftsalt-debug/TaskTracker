const CATEGORIES = ['upcoming', 'in_progress', 'priority', 'completed'];
const PRIORITIES = ['low', 'medium', 'high'];

/** @param {unknown} value @param {number} min @param {number} max */
export function wholeNumber(value, min, max) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : null;
}

/** @param {unknown} value */
export function validDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const instant = Date.parse(value);
  return Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === value;
}

/** @param {unknown} value */
export function timestamp(value) {
  if (
    typeof value !== 'string' ||
    !validDay(value.slice(0, 10)) ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
  )
    return null;
  const instant = Date.parse(value);
  return Number.isFinite(instant) ? new Date(instant).toISOString() : null;
}

/**
 * @param {Record<string, unknown>} body
 * @param {{requireTitle: boolean}} options
 * @returns {{values: import('./types').Edit, error?: never}|{error: string, values?: never}}
 */
export function readTaskFields(body, { requireTitle }) {
  /** @type {import('./types').Edit} */
  const values = {};
  if (body.title !== undefined || requireTitle) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) return { error: 'A task needs a title' };
    if (title.length > 200) return { error: 'Use at most 200 characters for the title' };
    values.title = title;
  }
  if (body.description !== undefined) {
    if (body.description !== null && typeof body.description !== 'string')
      return { error: 'Description must be text' };
    const description = (body.description || '').trim();
    if (description.length > 2000) return { error: 'Use at most 2000 characters for the description' };
    values.description = description || null;
  }
  if (body.category !== undefined) {
    if (typeof body.category !== 'string' || !CATEGORIES.includes(body.category))
      return { error: 'Category must be one of: ' + CATEGORIES.join(', ') };
    values.category = body.category;
  }
  if (body.priority_level !== undefined) {
    if (typeof body.priority_level !== 'string' || !PRIORITIES.includes(body.priority_level))
      return { error: 'Priority must be one of: ' + PRIORITIES.join(', ') };
    values.priority_level = body.priority_level;
  }
  if (body.due_date !== undefined) {
    if (body.due_date !== null && body.due_date !== '' && !validDay(body.due_date))
      return { error: 'Due date must be a real calendar day (YYYY-MM-DD)' };
    values.due_date = body.due_date ? String(body.due_date) : null;
  }
  for (const field of /** @type {const} */ (['estimated_pomodoros', 'completed_pomodoros'])) {
    if (body[field] === undefined) continue;
    const max = field === 'estimated_pomodoros' ? 50 : 500;
    const n = wholeNumber(body[field], 0, max);
    if (n === null) return { error: field + ' must be a whole number from 0 to ' + max };
    values[field] = n;
  }
  return { values };
}
