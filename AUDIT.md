# TaskTrackr audit

At `10f3ef7`, the React/Vite board used Express, signed bearer sessions and Node SQLite. Four columns, task editing and search, demo workspaces, focus/break cycles, history, shortcuts and the original workshop materials are worth keeping. I reviewed the tracked source, tests, workshop examples, documentation and dependency metadata. The original 10 API and 13 date/timer tests and production build passed. I viewed login, board, focus and history at 320, 375, 810 and 1440 px using in-memory demo data.

## Findings

- The timer used one storage key across all accounts. Two tabs could each log the same completion. A length change during a running session changed its progress denominator and recorded duration. A rejected save lost the session.
- Session creation and task credit were separate writes. A registration race could reject outside Express 4’s error path. Completing a task twice rewrote its timestamp. Date validation accepted impossible calendar dates and number coercion accepted booleans. History counted breaks as focus and truncated totals to 200 rows.
- Board, footer and timer loaded separate task copies. An edit could erase a zero estimate. A search with no results offered an empty-state button that opened a new task. On a phone the initial toast covered the navigation, the last columns required a long scroll and the keyboard drag step assumed a horizontal board. The custom dialog did not contain focus. Long history lists staggered for seconds.
- The frontend lockfile flagged both React Router packages in npm audit. No lint, type check or browser tests were in CI. The README overstated history and push coverage. There is no project license file. Verify permission before redistributing the historical workshop solutions or adding a license.

## Plan

1. Add typed boundaries, upgrade affected dependencies and make API failures predictable. Use an additive SQLite migration, transactions, per-user request identifiers and history aggregates. Keep existing databases and requests without identifiers working.
2. Scope timer and pending saves to an account, retain the active duration, coordinate tabs and retry interrupted writes. Never infer ownership for the old unscoped timer. Its local value stays untouched. Start with a fresh timer after upgrading.
3. Rebuild the interface around the four lanes, a quiet timer and a readable history. Preserve pointer, keyboard and touch paths. Share a single task list, use a native dialog and provide direct movement without dragging. Replace redundant styling and animation dependencies with CSS and reduced-motion support.
4. Test API behavior, timer recovery, keyboard navigation, narrow viewports, CRUD and failed saves. Run lint, types, tests, production build and browser flows on every branch. Keep the original workshop as historical material and refresh the product screenshots.

Signed tokens still live in browser storage, readable by scripts on the origin. Use a trusted origin and a persistent production secret. A real deployment, its data retention policy and a change to cookie authentication need separate review. The demo creates an isolated account in the selected database.
