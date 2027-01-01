import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createApp, readTaskFields } from '../src/app.js';
import { issueToken, resolveSecret, verifyToken } from '../src/auth.js';
import { openDatabase } from '../src/db.js';

const SECRET = 'test-secret-test-secret-test-secret-1234';

/** Start the API on a free port against a fresh in-memory database. */
async function start(t) {
  const db = openDatabase(':memory:');
  const server = createApp({ db, secret: SECRET, quiet: true }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, { token, body, headers } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      ...(method !== 'GET' && body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return {
      status: res.status,
      json: res.status === 204 ? null : await res.json(),
      headers: res.headers,
      retryAfter: res.headers.get('Retry-After'),
    };
  };
  // Data-route tests need an account in their own database and a valid session.
  // Registration and login exercise real password hashing in the account tests.
  const seedUser = (name) => {
    const email = `${name}@example.com`;
    const { id } = db.run('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', [
      name,
      email,
      'unused-in-data-tests',
    ]);
    return { user: { id, name, email }, token: issueToken(id, SECRET, db.namespace) };
  };
  return { call, seedUser, db };
}

test('tokens: round trip, tamper, expiry, wrong secret or database', () => {
  const now = 1_000_000;
  const namespace = 'a'.repeat(32);
  const token = issueToken(42, SECRET, namespace, now);
  assert.equal(verifyToken(token, SECRET, namespace, now + 1000), 42);
  assert.equal(verifyToken(token, 'another-secret-another-secret-another', namespace, now), null);
  assert.equal(verifyToken(token, SECRET, 'b'.repeat(32), now), null);
  assert.equal(verifyToken(token, SECRET, namespace, now + 8 * 24 * 3600 * 1000), null, 'expired');
  const [payload, signature] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ uid: 1, namespace, exp: now + 9e9 })).toString('base64url');
  assert.equal(
    verifyToken(`${forged}.${signature}`, SECRET, namespace, now),
    null,
    'payload swapped under an old signature',
  );
  assert.equal(verifyToken(`${payload}.`, SECRET, namespace, now), null);
  assert.equal(verifyToken('7', SECRET, namespace, now), null, 'a bare user id is not a token');
  assert.equal(verifyToken(undefined, SECRET, namespace, now), null);
});

test('resolveSecret refuses to start in production without a real secret', () => {
  assert.throws(() => resolveSecret({ NODE_ENV: 'production' }));
  assert.throws(() => resolveSecret({ NODE_ENV: 'production', SESSION_SECRET: 'short' }));
  assert.equal(resolveSecret({ NODE_ENV: 'production', SESSION_SECRET: SECRET }), SECRET);
  assert.equal(resolveSecret({}).length, 64);
});

test('readTaskFields cleans good input and names the first problem', () => {
  assert.deepEqual(
    readTaskFields(
      { title: '  Write report ', category: 'priority', estimated_pomodoros: '4', bogus: 1 },
      { requireTitle: true },
    ).values,
    { title: 'Write report', category: 'priority', estimated_pomodoros: 4 },
  );
  assert.match(readTaskFields({}, { requireTitle: true }).error, /title/);
  assert.match(readTaskFields({ title: '   ' }, { requireTitle: false }).error, /title/);
  assert.match(readTaskFields({ category: 'done' }, { requireTitle: false }).error, /Category/);
  assert.match(readTaskFields({ due_date: 'tomorrow' }, { requireTitle: false }).error, /Due date/);
  assert.match(
    readTaskFields({ estimated_pomodoros: 2.5 }, { requireTitle: false }).error,
    /whole number/,
  );
  assert.deepEqual(readTaskFields({ due_date: '', description: '  ' }, { requireTitle: false }).values, {
    due_date: null,
    description: null,
  });
});

test('register and login: validation, duplicate, wrong password', async (t) => {
  const { call } = await start(t);
  const good = { name: 'Asha', email: 'Asha@Example.com', password: 'correct-horse' };
  assert.equal(
    (await call('POST', '/api/auth/register', { body: { ...good, password: 'short' } })).status,
    400,
  );
  assert.equal(
    (await call('POST', '/api/auth/register', { body: { ...good, email: 'not-an-email' } })).status,
    400,
  );

  const created = await call('POST', '/api/auth/register', { body: good });
  assert.equal(created.status, 201);
  assert.equal(created.json.data.user.email, 'asha@example.com');
  assert.match(created.json.data.user.timerScope, /^[a-f0-9]{32}-1$/);
  const session = await call('GET', '/api/auth/me', { token: created.json.data.token });
  assert.equal(session.status, 200);
  assert.deepEqual(session.json.data.user, created.json.data.user);
  assert.equal(created.json.data.user.password_hash, undefined);
  assert.equal(
    (await call('POST', '/api/auth/register', { body: { ...good, email: 'ASHA@example.com' } })).status,
    409,
  );

  const wrong = await call('POST', '/api/auth/login', {
    body: { email: good.email, password: 'wrong-password' },
  });
  const unknown = await call('POST', '/api/auth/login', {
    body: { email: 'nobody@example.com', password: 'wrong-password' },
  });
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.json, unknown.json, 'no hint about which accounts exist');

  const login = await call('POST', '/api/auth/login', {
    body: { email: 'asha@example.com', password: good.password },
  });
  assert.equal(login.status, 200);
  assert.equal(login.json.data.user.timerScope, created.json.data.user.timerScope);
  const me = await call('GET', '/api/auth/me', { token: login.json.data.token });
  assert.equal(me.json.data.user.name, 'Asha');
});

test('every data route needs a valid token issued for this database', async (t) => {
  const first = await start(t);
  const { call, seedUser } = await start(t);
  const registered = await first.call('POST', '/api/auth/register', {
    body: { name: 'reader', email: 'reader@example.com', password: 'temporary-api-test' },
  });
  assert.equal(registered.status, 201);
  const { token, user } = registered.json.data;
  const local = seedUser('reader');
  assert.equal(user.id, local.user.id);
  assert.equal((await first.call('GET', '/api/tasks', { token })).status, 200);
  // Earlier releases signed only the account number and expiry.
  const claims = { uid: user.id, exp: Date.now() + 60_000 };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const legacy = payload + '.' + createHmac('sha256', SECRET).update(payload).digest('base64url');
  const credentials = { missing: undefined, bare: '1', stale: token, legacy };
  for (const [method, path] of [
    ['GET', '/api/tasks'],
    ['POST', '/api/tasks'],
    ['PUT', '/api/tasks/1'],
    ['DELETE', '/api/tasks/1'],
    ['GET', '/api/pomodoro'],
    ['POST', '/api/pomodoro'],
    ['GET', '/api/auth/me'],
  ]) {
    const body = method === 'GET' ? undefined : {};
    for (const [kind, credential] of Object.entries(credentials)) {
      const response = await call(method, path, { token: credential, body });
      assert.equal(response.status, 401, `${method} ${path} with a ${kind} token`);
    }
  }
});

test('task lifecycle, with completion kept in step with the column', async (t) => {
  const { call, seedUser } = await start(t);
  const { token } = seedUser('asha');

  assert.equal((await call('POST', '/api/tasks', { token, body: { title: ' ' } })).status, 400);
  const created = await call('POST', '/api/tasks', {
    token,
    body: { title: 'Draft essay', category: 'priority', estimated_pomodoros: 3, due_date: '2026-12-01' },
  });
  assert.equal(created.status, 201);
  const id = created.json.data.id;
  assert.equal(created.json.data.is_completed, false);

  const done = await call('PUT', `/api/tasks/${id}`, { token, body: { category: 'completed' } });
  assert.equal(done.json.data.is_completed, true);
  assert.ok(done.json.data.completed_at);

  const reopened = await call('PUT', `/api/tasks/${id}`, {
    token,
    body: { category: 'in_progress', completed_pomodoros: 2 },
  });
  assert.equal(reopened.json.data.is_completed, false);
  assert.equal(reopened.json.data.completed_at, null);
  assert.equal(reopened.json.data.completed_pomodoros, 2);

  assert.equal(
    (await call('PUT', `/api/tasks/${id}`, { token, body: { category: 'nonsense' } })).status,
    400,
  );
  assert.equal(
    (await call('PUT', `/api/tasks/${id}`, { token, body: { user_id: 99 } })).status,
    400,
    'nothing recognised to update',
  );
  assert.equal((await call('GET', '/api/tasks', { token })).json.data.length, 1);
  assert.equal((await call('DELETE', `/api/tasks/${id}`, { token })).status, 200);
  assert.equal((await call('DELETE', `/api/tasks/${id}`, { token })).status, 404);
});

test("one user cannot read, change, delete or log time against another user's tasks", async (t) => {
  const { call, seedUser } = await start(t);
  const asha = seedUser('asha');
  const ravi = seedUser('ravi');
  const task = (await call('POST', '/api/tasks', { token: asha.token, body: { title: 'Private plan' } }))
    .json.data;

  // Passing someone else's user_id, as the old API allowed, changes nothing.
  assert.deepEqual(
    (await call('GET', `/api/tasks?user_id=${asha.user.id}`, { token: ravi.token })).json.data,
    [],
  );
  assert.equal(
    (await call('PUT', `/api/tasks/${task.id}`, { token: ravi.token, body: { title: 'Hijacked' } }))
      .status,
    404,
  );
  assert.equal((await call('DELETE', `/api/tasks/${task.id}`, { token: ravi.token })).status, 404);
  const session = {
    task_id: task.id,
    session_type: 'work',
    duration_minutes: 25,
    started_at: new Date().toISOString(),
  };
  assert.equal((await call('POST', '/api/pomodoro', { token: ravi.token, body: session })).status, 404);

  assert.equal(
    (await call('GET', '/api/tasks', { token: asha.token })).json.data[0].title,
    'Private plan',
  );
  assert.equal((await call('POST', '/api/pomodoro', { token: asha.token, body: session })).status, 201);
  assert.equal(
    (await call('GET', '/api/pomodoro', { token: asha.token })).json.data[0].task_title,
    'Private plan',
  );
  assert.equal((await call('GET', '/api/pomodoro', { token: ravi.token })).json.count, 0);
});

test('pomodoro validation and malformed JSON', async (t) => {
  const { call, seedUser } = await start(t);
  const { token } = seedUser('asha');
  const ok = { session_type: 'work', duration_minutes: 25, started_at: new Date().toISOString() };
  assert.equal(
    (await call('POST', '/api/pomodoro', { token, body: { ...ok, session_type: 'nap' } })).status,
    400,
  );
  assert.equal(
    (await call('POST', '/api/pomodoro', { token, body: { ...ok, duration_minutes: 0 } })).status,
    400,
  );
  assert.equal(
    (await call('POST', '/api/pomodoro', { token, body: { ...ok, started_at: 'whenever' } })).status,
    400,
  );
  assert.equal((await call('POST', '/api/pomodoro', { token, body: ok })).status, 201);
  assert.equal((await call('GET', '/api/nope')).status, 404);
});

test('demo workspace: a signed-in throwaway account with seeded tasks and sessions', async (t) => {
  const { call } = await start(t);
  const demo = await call('POST', '/api/auth/demo');
  assert.equal(demo.status, 201);
  const { token } = demo.json.data;
  const tasks = (await call('GET', '/api/tasks', { token })).json.data;
  assert.equal(tasks.length, 10);
  for (const category of ['priority', 'upcoming', 'in_progress', 'completed']) {
    assert.ok(
      tasks.some((task) => task.category === category),
      `has a ${category} task`,
    );
  }
  assert.ok(
    tasks
      .filter((task) => task.category === 'completed')
      .every((task) => task.is_completed && task.completed_at),
  );
  const sessions = (await call('GET', '/api/pomodoro', { token })).json;
  assert.equal(
    sessions.count,
    tasks.reduce((sum, task) => sum + task.completed_pomodoros, 0),
  );

  const other = await call('POST', '/api/auth/demo');
  assert.notEqual(
    other.json.data.user.id,
    demo.json.data.user.id,
    'each visitor gets their own workspace',
  );
});

test('a finished focus session counts towards its task; breaks and skipped sessions do not', async (t) => {
  const { call, seedUser } = await start(t);
  const { token } = seedUser('asha');
  const task = (
    await call('POST', '/api/tasks', { token, body: { title: 'Essay', estimated_pomodoros: 1 } })
  ).json.data;
  const base = { task_id: task.id, duration_minutes: 25, started_at: new Date().toISOString() };

  const first = await call('POST', '/api/pomodoro', { token, body: { ...base, session_type: 'work' } });
  assert.equal(first.json.task.completed_pomodoros, 1);
  assert.equal(first.json.task.estimated_pomodoros, 1);
  const second = await call('POST', '/api/pomodoro', { token, body: { ...base, session_type: 'work' } });
  assert.equal(second.json.task.completed_pomodoros, 2);
  assert.equal(second.json.task.estimated_pomodoros, 2, 'the estimate grows instead of reading 2 / 1');

  assert.equal(
    (
      await call('POST', '/api/pomodoro', {
        token,
        body: { ...base, session_type: 'work', completed: false },
      })
    ).json.task,
    null,
  );
  assert.equal(
    (await call('POST', '/api/pomodoro', { token, body: { ...base, session_type: 'short_break' } })).json
      .task,
    null,
  );
  assert.equal((await call('GET', '/api/tasks', { token })).json.data[0].completed_pomodoros, 2);
});

test('dates must exist and numeric fields reject coercion', () => {
  for (const due_date of ['2026-02-29', '2026-04-31', '2026-13-12', ['2026-03-01']]) {
    assert.match(readTaskFields({ due_date }, { requireTitle: false }).error, /Due date/);
  }
  for (const value of [null, false, '', [], 1.5, '1e1']) {
    assert.ok(readTaskFields({ estimated_pomodoros: value }, { requireTitle: false }).error);
  }
  assert.equal(
    readTaskFields({ due_date: '2028-02-29' }, { requireTitle: false }).values.due_date,
    '2028-02-29',
  );
});

test('concurrent registration returns one account and a conflict', async (t) => {
  const { call } = await start(t);
  const create = () =>
    call('POST', '/api/auth/register', {
      body: { name: 'Jaya', email: 'jaya@example.com', password: 'correct-horse' },
    });
  const results = await Promise.all([create(), create()]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
});

test('repeat saves credit a task once and scope keys to an account', async (t) => {
  const { call, seedUser } = await start(t);
  const { token } = seedUser('ravi');
  const task = (
    await call('POST', '/api/tasks', { token, body: { title: 'Session test', category: 'completed' } })
  ).json.data;
  const edited = (
    await call('PUT', '/api/tasks/' + task.id, {
      token,
      body: { title: 'Revised', category: 'completed' },
    })
  ).json.data;
  assert.equal(edited.completed_at, task.completed_at);
  const body = {
    client_id: 'work-123',
    task_id: task.id,
    duration_minutes: 25,
    session_type: 'work',
    started_at: '2026-01-01T12:00:00+05:30',
  };
  const save = () => call('POST', '/api/pomodoro', { token, body });
  const results = await Promise.all([save(), save()]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 201]);
  assert.equal(results[0].json.session_id, results[1].json.session_id);
  assert.equal(results[1].json.task.completed_pomodoros, 1);
  assert.equal(
    (await call('POST', '/api/pomodoro', { token, body: { ...body, duration_minutes: 26 } })).status,
    409,
  );
  assert.equal((await call('GET', '/api/pomodoro', { token })).json.count, 1);
  const other = seedUser('jo');
  assert.equal(
    (await call('POST', '/api/pomodoro', { token: other.token, body: { ...body, task_id: null } }))
      .status,
    201,
  );
});

test('an interrupted transaction does not leave a history row', async (t) => {
  const { call, seedUser, db } = await start(t);
  const { token } = seedUser('ravi');
  const task = (await call('POST', '/api/tasks', { token, body: { title: 'Transaction' } })).json.data;
  db.run("CREATE TRIGGER fail_credit BEFORE UPDATE ON tasks BEGIN SELECT RAISE(ABORT, 'fixture'); END");
  const body = {
    task_id: task.id,
    duration_minutes: 25,
    session_type: 'work',
    started_at: new Date().toISOString(),
  };
  assert.equal((await call('POST', '/api/pomodoro', { token, body })).status, 500);
  assert.equal((await call('GET', '/api/pomodoro', { token })).json.count, 0);
});

test('history totals cover every page and distinguish breaks and skips', async (t) => {
  const { call, seedUser, db } = await start(t);
  const { token, user } = seedUser('mina');
  for (let i = 0; i < 202; i++) {
    db.run(
      'INSERT INTO pomodoro_sessions (user_id,session_type,duration_minutes,started_at,completed) VALUES (?,?,25,?,?)',
      [user.id, i === 0 ? 'short_break' : 'work', '2026-01-01T10:00:00Z', i === 1 ? 0 : 1],
    );
  }
  const page = (await call('GET', '/api/pomodoro', { token })).json;
  assert.deepEqual(page.totals, {
    focus: 200,
    minutes: 5000,
    total: 202,
    completed: 201,
    all_minutes: 5025,
  });
  assert.equal(page.count, 200);
  const tail = (await call('GET', '/api/pomodoro?offset=200', { token })).json;
  assert.deepEqual(
    tail.data.map((s) => s.id),
    [2, 1],
  );
  assert.equal((await call('GET', '/api/pomodoro?offset=-1', { token })).status, 400);
});

test('malformed session input cannot record time', async (t) => {
  const { call, seedUser } = await start(t);
  const { token } = seedUser('ani');
  const valid = { duration_minutes: 10, session_type: 'work', started_at: '2026-05-12T12:00:00Z' };
  for (const patch of [
    { completed: 'false' },
    { ended_at: '2026-05-11T12:00:00Z' },
    { client_id: [] },
    { duration_minutes: true },
    { started_at: '2026-02-30T01:00:00Z' },
  ]) {
    assert.equal(
      (await call('POST', '/api/pomodoro', { token, body: { ...valid, ...patch } })).status,
      400,
    );
  }
  assert.equal((await call('GET', '/api/pomodoro', { token })).json.count, 0);
});

test('existing SQLite rows survive a repeatable migration', async (t) => {
  const { DatabaseSync } = await import('node:sqlite');
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const folder = mkdtempSync(join(tmpdir(), 'tasktrackr-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const file = join(folder, 'old.sqlite');
  const previous = new DatabaseSync(file);
  previous.exec(`CREATE TABLE pomodoro_sessions(id INTEGER PRIMARY KEY,user_id INTEGER,task_id INTEGER,started_at TEXT);
    INSERT INTO pomodoro_sessions VALUES (1,9,NULL,'2026-03-01T11:00:00Z');`);
  previous.close();
  let scope, token;
  for (let i = 0; i < 2; i++) {
    const db = openDatabase(file);
    const row = db.get('SELECT user_id, client_id FROM pomodoro_sessions WHERE id = 1');
    assert.equal(row.user_id, 9);
    assert.equal(row.client_id, null);
    if (i === 0) {
      scope = db.timerScope(9);
      token = issueToken(9, SECRET, db.namespace);
    }
    assert.equal(db.timerScope(9), scope);
    assert.notEqual(db.timerScope(10), scope);
    assert.equal(verifyToken(token, SECRET, db.namespace), 9);
    db.close();
  }
});

test('account routes share a retry window and a rejected demo creates no data', async (t) => {
  const { call, db } = await start(t);
  for (let i = 0; i < 20; i++) {
    const path = i % 2 ? '/api/auth/register' : '/api/auth/login';
    const response = await call('POST', path, { body: {} });
    assert.equal(response.status, 400);
    assert.equal(response.retryAfter, null);
  }
  const denied = await call('POST', '/api/auth/demo');
  assert.equal(denied.status, 429);
  assert.match(denied.json.message, /Too many attempts/);
  assert.ok(Number(denied.retryAfter) > 0 && Number(denied.retryAfter) <= 900);
  assert.equal(db.get('SELECT COUNT(*) AS total FROM users').total, 0);
  assert.equal((await call('GET', '/health')).status, 200);
});

test('an offline save for another database cannot be credited under a reused ID', async (t) => {
  const first = await start(t);
  const second = await start(t);
  const { user } = first.seedUser('reader');
  const { token } = second.seedUser('reader');
  const body = {
    session_type: 'work',
    duration_minutes: 25,
    started_at: '2026-03-01T11:00:00Z',
    timer_scope: first.db.timerScope(user.id),
  };
  assert.equal((await second.call('POST', '/api/pomodoro', { token, body })).status, 409);
  assert.equal(second.db.get('SELECT COUNT(*) AS n FROM pomodoro_sessions').n, 0);
});

test('older browser tabs must refresh before creating or opening an account', async (t) => {
  const { call, db } = await start(t);
  const body = { name: 'Reader', email: 'reader@example.test', password: 'temporary-api-test' };
  const headers = { Origin: 'http://localhost:5173' };
  const preflight = await call('OPTIONS', '/api/auth/register', {
    headers: {
      ...headers,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'Content-Type, Authorization',
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), headers.Origin);
  assert.match(preflight.headers.get('Access-Control-Allow-Headers'), /Authorization/);
  const expectRefresh = (response) => {
    assert.equal(response.status, 409);
    assert.match(response.json.message, /refresh/i);
    assert.equal(response.json.data, undefined);
  };
  expectRefresh(await call('POST', '/api/auth/demo', { headers }));
  expectRefresh(await call('POST', '/api/auth/register', { headers, body }));
  assert.equal(db.get('SELECT COUNT(*) AS n FROM users').n, 0);

  const current = { headers, body: { ...body, supports_timer_scope: true } };
  const created = await call('POST', '/api/auth/register', current);
  assert.equal(created.status, 201);
  assert.equal(created.headers.get('Access-Control-Allow-Origin'), headers.Origin);
  expectRefresh(await call('POST', '/api/auth/login', { headers, body }));
  const login = await call('POST', '/api/auth/login', current);
  assert.equal(login.status, 200);
  assert.deepEqual(login.json.data.user, created.json.data.user);
  assert.equal((await call('POST', '/api/auth/demo', {
    headers, body: { supports_timer_scope: true },
  })).status, 201);
});

test('browser replays need the original scope and non-browser saves remain compatible', async (t) => {
  const { call, db, seedUser } = await start(t);
  const { token, user } = seedUser('reader');
  const body = {
    client_id: 'work-1000',
    session_type: 'work',
    duration_minutes: 25,
    started_at: '2026-03-01T11:00:00Z',
  };
  const save = (headers, record) => call('POST', '/api/pomodoro', { token, headers, body: record });
  for (const headers of [{ Origin: 'http://localhost:5173' }, { Origin: 'null' }, { 'Sec-Fetch-Site': 'same-origin' }]) {
    assert.equal((await save(headers, body)).status, 409);
    assert.equal((await save(headers, { ...body, timer_scope: db.timerScope(user.id + 1) })).status, 409);
    assert.equal(db.get('SELECT COUNT(*) AS n FROM pomodoro_sessions').n, 0);
  }
  const scoped = { ...body, timer_scope: db.timerScope(user.id) };
  assert.equal((await save({ Origin: 'http://localhost:5173' }, scoped)).status, 201);
  assert.equal((await save({}, { ...body, client_id: 'integration-1000' })).status, 201);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM pomodoro_sessions').n, 2);
});
