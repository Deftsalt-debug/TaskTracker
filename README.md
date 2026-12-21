# TaskTrackr

Plan work on a four-column board or by due date and log focus time against a task. The React app and Express API run locally with Node’s built-in SQLite.

![TaskTrackr board with demo tasks in Priority, Upcoming, In progress and Completed](docs/screenshots/board.jpg)

## Run locally

Use Node 24 or Node 22.13+ on the 22.x line. From the repository root, run

```sh
npm run setup
npm run dev
```

Open [localhost:5173](http://localhost:5173). **Open demo workspace** creates a separate account with sample data in the same database. Demo rows persist. Use `DATABASE_PATH=:memory: npm run dev` for a disposable run.

Open [Agenda](docs/screenshots/agenda.jpg) to see open tasks in due-date order. Tasks due on the same day appear by priority with a shared estimate of remaining focus sessions. Undated work comes last. Select a title to edit its date, check it off to complete it or choose **Focus**. Use **Board** to reopen completed tasks. The Agenda address keeps your view on reload and leaves search text out of the URL.

Press **N** to create a task or **/** to search. Drag by the dotted handle or choose a column from the move control. With the handle focused, press **Space**, use the arrows to select a column, then **Space** to drop or **Esc** to cancel. **Focus** selects a task. On the [timer](docs/screenshots/focus.jpg), Space starts or pauses a session. The fourth completed focus session earns a long break.

The timer follows its deadline across tabs and reloads. Length edits apply to the next phase. Session saves retry on reconnect, page load or **Retry now**. [History](docs/screenshots/history.jpg) separates completed focus minutes from breaks and skips. A deleted task leaves its session history intact.

## Operate and verify

`npm run build && npm start` serves the app and API at [127.0.0.1:8080](http://127.0.0.1:8080). Set `HOST` and `PORT` to change the listener. In dev, Vite proxies `/api` to `VITE_API_TARGET` or the default listener. `CORS_ORIGIN` accepts a comma-separated allowlist.

- Back up `backend/data/tasktrackr.db` or your `DATABASE_PATH` before upgrading. Startup adds the session retry key and indexes. The older unscoped browser timer is left untouched. Each user starts a fresh timer.
- Set a persistent random `SESSION_SECRET` of at least 32 characters with `NODE_ENV=production`. Development uses a temporary key by default. Tokens last seven days. Serve over HTTPS on a trusted origin because scripts on the origin can read the token and pending sessions in local storage.
- The sign-in limiter is per process. Review demo retention and proxy settings before a public deployment.

```sh
npm run verify
npx playwright install chromium
npm run test:browser
```

Verification runs lint, strict TypeScript checks, API and timer tests, then the production build. Playwright checks the built app and accessibility with an in-memory database. Start a fresh server for each full pass to stay within the account rate limit. CI runs verification on Node 22 and 24 and browser tests on 24.

[API](docs/API.md) · [Audit and upgrade notes](AUDIT.md) · [Original React workshop](docs/workshop/WORKSHOP.md)
