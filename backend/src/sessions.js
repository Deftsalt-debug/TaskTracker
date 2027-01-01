import { timestamp, wholeNumber } from './validation.js';
import { isBrowserRequest } from './auth.js';

/**
 * @param {import('express').Express} app
 * @param {import('./types').Database} db
 * @param {import('express').RequestHandler} auth
 */
export function addSessionRoutes(app, db, auth) {
  app.post('/api/pomodoro', auth, (req, res) => {
    /** @param {string} message @param {number} [code] */
    const fail = (message, code = 400) => res.status(code).json({ status: 'error', message });
    // A queued write may outlive the database even when the signing secret persists.
    if (isBrowserRequest(req) && req.body.timer_scope === undefined)
      return fail('Refresh this tab before saving a timer session.', 409);
    if (req.body.timer_scope !== undefined && req.body.timer_scope !== db.timerScope(req.userId))
      return fail('This timer belongs to another workspace', 409);
    const { task_id, session_type, started_at, ended_at, completed, notes, client_id } = req.body;
    if (!['work', 'short_break', 'long_break'].includes(session_type))
      return fail('Unknown session type');
    if (completed !== undefined && ![true, false, 0, 1].includes(completed))
      return fail('Invalid completion flag');
    const minutes = wholeNumber(req.body.duration_minutes, 1, 600);
    if (minutes === null) return fail('Duration must be a whole number from 1 to 600 minutes');
    const start = timestamp(started_at);
    const end = timestamp(ended_at);
    if (start === null || (ended_at != null && (end === null || end < start)))
      return fail('Provide ordered ISO timestamps with a time zone');
    if (notes != null && (typeof notes !== 'string' || notes.length > 1000))
      return fail('Keep notes under 1000 characters');
    if (
      client_id != null &&
      (typeof client_id !== 'string' || !/^[a-zA-Z0-9._:-]{1,100}$/.test(client_id))
    )
      return fail('Invalid session key');
    const linked = task_id != null && task_id !== '';
    const taskId = linked ? wholeNumber(task_id, 1, Number.MAX_SAFE_INTEGER) : null;
    if (linked && taskId === null) return fail('Task not found', 404);
    const done = completed === false || completed === 0 ? 0 : 1;
    const credit = taskId !== null && session_type === 'work' && done === 1;

    // Lock before checking the key. A repeated tab completion is a read, and a
    // failed task update rolls back the new history row as well.
    const result = db.transaction(() => {
      const previous =
        client_id == null
          ? null
          : db.get('SELECT * FROM pomodoro_sessions WHERE user_id = ? AND client_id = ?', [
              req.userId,
              client_id,
            ]);
      if (previous) {
        if (
          previous.started_at !== start ||
          previous.session_type !== session_type ||
          previous.completed !== done ||
          previous.duration_minutes !== minutes ||
          previous.ended_at !== end ||
          previous.notes !== (notes ?? null) ||
          (previous.task_id !== null && previous.task_id !== taskId)
        ) {
          return { error: 'The session key already belongs to a different record', code: 409 };
        }
        return { id: Number(previous.id), replay: true };
      }
      if (linked && !db.get('SELECT id FROM tasks WHERE id = ? AND user_id = ?', [taskId, req.userId])) {
        return { error: 'Task not found', code: 404 };
      }
      const { id } = db.run(
        `INSERT INTO pomodoro_sessions (user_id, task_id, session_type, duration_minutes, started_at, ended_at, completed, notes, client_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [req.userId, taskId, session_type, minutes, start, end, done, notes ?? null, client_id ?? null],
      );
      if (credit) {
        db.run(
          `UPDATE tasks SET completed_pomodoros = completed_pomodoros + 1,
           estimated_pomodoros = MAX(estimated_pomodoros, completed_pomodoros + 1), updated_at = ?
           WHERE id = ? AND user_id = ?`,
          [new Date().toISOString(), taskId, req.userId],
        );
      }
      return { id, replay: false };
    });
    if (result.error !== undefined) return fail(result.error, result.code);
    const task = credit
      ? db.get('SELECT * FROM tasks WHERE id = ? AND user_id = ?', [taskId, req.userId])
      : null;
    res.status(result.replay ? 200 : 201).json({
      status: 'success',
      message: 'Pomodoro session saved',
      session_id: result.id,
      task: task ? { ...task, is_completed: Boolean(task.is_completed) } : null,
    });
  });

  app.get('/api/pomodoro', auth, (req, res) => {
    const offset = wholeNumber(req.query.offset ?? 0, 0, Number.MAX_SAFE_INTEGER);
    if (offset === null) return res.status(400).json({ status: 'error', message: 'Invalid offset' });
    const sessions = db.all(
      `SELECT ps.id, ps.task_id, ps.session_type, ps.duration_minutes, ps.started_at, ps.ended_at, ps.completed,
              ps.notes, ps.created_at, t.title AS task_title, t.category AS task_category
       FROM pomodoro_sessions ps LEFT JOIN tasks t ON ps.task_id = t.id AND t.user_id = ps.user_id
       WHERE ps.user_id = ? ORDER BY ps.started_at DESC, ps.id DESC LIMIT 200 OFFSET ?`,
      [req.userId, offset],
    );
    const totals = db.get(
      `SELECT COUNT(*) AS total, COUNT(*) FILTER(WHERE session_type='work' AND completed=1) AS focus,
       COALESCE(SUM(duration_minutes) FILTER(WHERE session_type='work' AND completed=1),0) AS minutes,
       COUNT(*) FILTER(WHERE completed=1) AS completed,
       COALESCE(SUM(duration_minutes) FILTER(WHERE completed=1),0) AS all_minutes
       FROM pomodoro_sessions WHERE user_id=?`,
      [req.userId],
    );
    const data = sessions.map((s) => ({ ...s, completed: Boolean(s.completed) }));
    res.json({ status: 'success', data, count: data.length, totals });
  });
}
