import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { isBrowserRequest, issueToken, rateLimit, requireAuth } from './auth.js';
import { seedDemoData } from './demo.js';

import { readTaskFields, wholeNumber } from './validation.js';
import { addSessionRoutes } from './sessions.js';
export { readTaskFields };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** @param {import("express").Response} res @param {number} status @param {string} message */
const fail = (res, status, message) => res.status(status).json({ status: 'error', message });
/** @param {Record<string,unknown>} task */
const formatTask = (task) => ({ ...task, is_completed: Boolean(task.is_completed) });

/** @param {{db: import('./types').Database, secret: string, corsOrigin?: string, quiet?:boolean}} options */
export function createApp({ db, secret, corsOrigin = process.env.CORS_ORIGIN, quiet = false }) {
  const app = express();
  const auth = requireAuth(secret, db.namespace);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'same-origin');
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    next();
  });

  // By default only the local dev frontend may call the API from a browser.
  const origins = (corsOrigin || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((o) => o.trim());
  app.use(
    cors({
      origin: origins,
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.body === undefined) req.body = {};
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))
      return fail(res, 400, 'Expected a JSON object');
    next();
  });
  if (!quiet) {
    app.use((req, _res, next) => {
      console.log(`${req.method} ${req.path}`);
      next();
    });
  }

  app.get('/health', (_req, res) =>
    res.json({ status: 'ok', message: 'TaskTrackr backend is running' }),
  );

  // ---- Accounts -----------------------------------------------------------

  // An older tab would open a numeric timer immediately after sign-in.
  /** @type {import('express').RequestHandler} */
  const checkBrowser = (req, res, next) => {
    if (isBrowserRequest(req) && req.body.supports_timer_scope !== true)
      return fail(res, 409, 'Refresh this tab before signing in or creating a workspace.');
    next();
  };
  const authLimit = rateLimit();
  /** @typedef {Pick<import('./types').Credentials, 'id' | 'name' | 'email'>} Account */
  /** @param {Account} user */
  const publicUser = ({ id, name, email }) => ({ id, name, email, timerScope: db.timerScope(id) });
  /** @param {Account} account */
  const session = (account) => ({
    user: publicUser(account),
    token: issueToken(account.id, secret, db.namespace),
  });

  app.post('/api/auth/register', authLimit, checkBrowser, async (req, res) => {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!name || !email || !password) return fail(res, 400, 'Name, email and password are all required');
    if (name.length > 100) return fail(res, 400, 'Keep the name under 100 characters');
    if (email.length > 254 || !EMAIL.test(email)) return fail(res, 400, 'Enter a valid email address');
    // bcrypt ignores everything past 72 bytes, so a longer password would be silently weakened.
    if (password.length < 8 || Buffer.byteLength(password) > 72)
      return fail(res, 400, 'Use at least 8 characters and at most 72 UTF-8 bytes');
    if (db.get('SELECT id FROM users WHERE email = ?', [email]))
      return fail(res, 409, 'Email already registered');

    const hash = await bcrypt.hash(password, 10);
    const { id, changes } = db.run(
      'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING',
      [name, email, hash],
    );
    if (!changes) return fail(res, 409, 'Email already registered');
    res.status(201).json({
      status: 'success',
      message: 'Account created',
      data: session({ id, name, email }),
    });
  });

  app.post('/api/auth/login', authLimit, checkBrowser, async (req, res) => {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!email || !password) return fail(res, 400, 'Email and password are required');
    if (Buffer.byteLength(password) > 72 || email.length > 254)
      return fail(res, 401, 'Invalid email or password');
    const user = /** @type {import('./types').Credentials | undefined} */ (
      db.get('SELECT id, name, email, password_hash FROM users WHERE email = ?', [email])
    );
    // The same message for an unknown email and a wrong password, so the form cannot be used to list accounts.
    if (!user || !(await bcrypt.compare(password, user.password_hash)))
      return fail(res, 401, 'Invalid email or password');
    res.json({
      status: 'success',
      message: 'Login successful',
      data: session(user),
    });
  });

  // A throwaway account with sample data, so a visitor can look around without signing up.
  app.post('/api/auth/demo', authLimit, checkBrowser, async (_req, res) => {
    const email = `demo-${crypto.randomBytes(6).toString('hex')}@demo.tasktrackr`;
    const hash = await bcrypt.hash(crypto.randomBytes(18).toString('base64url'), 10);
    const id = db.transaction(() => {
      const created = db.run('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', [
        'Demo user',
        email,
        hash,
      ]);
      seedDemoData(db, created.id);
      return created.id;
    });
    res.status(201).json({
      status: 'success',
      message: 'Demo workspace created',
      data: session({ id, name: 'Demo user', email }),
    });
  });

  app.get('/api/auth/me', auth, (req, res) => {
    const user = /** @type {Account | undefined} */ (
      db.get('SELECT id, name, email FROM users WHERE id = ?', [req.userId])
    );
    if (!user) return fail(res, 401, 'Sign in to continue');
    res.json({ status: 'success', data: { user: publicUser(user) } });
  });

  // ---- Tasks: every query is scoped to the signed-in user ------------------

  app.get('/api/tasks', auth, (req, res) => {
    const tasks = db.all('SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at DESC, id DESC', [
      req.userId,
    ]);
    res.json({ status: 'success', data: tasks.map(formatTask) });
  });

  app.post('/api/tasks', auth, (req, res) => {
    const { values, error } = readTaskFields(req.body, { requireTitle: true });
    if (error !== undefined) return fail(res, 400, error);
    const category = values.category ?? 'upcoming';
    const done = category === 'completed';
    const { id } = db.run(
      `INSERT INTO tasks (user_id, title, description, category, due_date, priority_level, estimated_pomodoros, is_completed, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.userId,
        values.title ?? '',
        values.description ?? null,
        category,
        values.due_date ?? null,
        values.priority_level ?? 'medium',
        values.estimated_pomodoros ?? 1,
        done ? 1 : 0,
        done ? new Date().toISOString() : null,
      ],
    );
    res
      .status(201)
      .json({
        status: 'success',
        message: 'Task created',
        data: formatTask(
          db.get('SELECT * FROM tasks WHERE id = ? AND user_id = ?', [id, req.userId]) ?? {},
        ),
      });
  });

  app.put('/api/tasks/:id', auth, (req, res) => {
    const id = wholeNumber(req.params.id, 1, Number.MAX_SAFE_INTEGER);
    if (id === null) return fail(res, 400, 'Valid task ID is required');
    const { values, error } = readTaskFields(req.body, { requireTitle: false });
    if (error !== undefined) return fail(res, 400, error);

    const existing = db.get('SELECT completed_at FROM tasks WHERE id = ? AND user_id = ?', [
      id,
      req.userId,
    ]);
    if (!existing) return fail(res, 404, 'Task not found');
    // Moving a task into or out of Completed keeps its completion flag and timestamp in step.
    if (values.category !== undefined) {
      const done = values.category === 'completed';
      values.is_completed = done ? 1 : 0;
      values.completed_at = done ? String(existing.completed_at ?? new Date().toISOString()) : null;
    }
    const fields = Object.keys(values);
    if (fields.length === 0) return fail(res, 400, 'Nothing to update');

    // Column names come from readTaskFields' fixed list, never from the request.
    const assignments = [...fields.map((f) => `${f} = ?`), 'updated_at = ?'].join(', ');
    const { changes } = db.run(`UPDATE tasks SET ${assignments} WHERE id = ? AND user_id = ?`, [
      ...Object.values(values),
      new Date().toISOString(),
      id,
      req.userId,
    ]);
    if (changes === 0) return fail(res, 404, 'Task not found');
    res.json({
      status: 'success',
      message: 'Task updated',
      data: formatTask(
        db.get('SELECT * FROM tasks WHERE id = ? AND user_id = ?', [id, req.userId]) ?? {},
      ),
    });
  });

  app.delete('/api/tasks/:id', auth, (req, res) => {
    const id = wholeNumber(req.params.id, 1, Number.MAX_SAFE_INTEGER);
    if (id === null) return fail(res, 400, 'Valid task ID is required');
    const { changes } = db.run('DELETE FROM tasks WHERE id = ? AND user_id = ?', [id, req.userId]);
    if (changes === 0) return fail(res, 404, 'Task not found');
    res.json({ status: 'success', message: 'Task deleted' });
  });

  // ---- Pomodoro sessions ---------------------------------------------------

  addSessionRoutes(app, db, auth);

  // ---- The built frontend, when there is one ------------------------------
  // `npm run build` then `npm start` serves the whole app from this one port.
  const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'frontend', 'dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use((_req, res) => fail(res, 404, 'Endpoint not found'));
  /** @type {import('express').ErrorRequestHandler} */
  const handleError = (err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') return fail(res, 400, 'Request body is not valid JSON');
    if (err.type === 'entity.too.large') return fail(res, 413, 'Request body is too large');
    if (!quiet) console.error('Request failed', err.code ?? err.name);
    fail(res, 500, 'Internal server error');
  };
  app.use(handleError);

  return app;
}
