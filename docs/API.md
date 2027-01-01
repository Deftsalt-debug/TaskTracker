# API reference

Send JSON to `/api`. The response status is `success` or `error`. Errors include a `message`.

All routes except the three under "Accounts" that create a session need an `Authorization: Bearer <token>` header and return `401` without a valid one.

## Accounts

| Method | Path | Body | Returns |
|---|---|---|---|
| `POST` | `/auth/register` | `name`, `email`, `password` (minimum 8 characters, maximum 72 UTF-8 bytes), `supports_timer_scope` in browsers | `201` with `data.user` and `data.token` |
| `POST` | `/auth/login` | `email`, `password`, `supports_timer_scope` in browsers | `data.user` and `data.token` |
| `POST` | `/auth/demo` | `supports_timer_scope` in browsers | `201` with a new throwaway user, sample data, and a token |
| `GET` | `/auth/me` | | `data.user` for the token |

Browser clients must include the JSON boolean `supports_timer_scope` set to `true` on all three POST routes. For example, the complete browser request body for `/auth/demo` is `{"supports_timer_scope":true}`. Older pages receive `409` with a prompt to refresh before the server creates an account or issues a token.

Refresh all tabs and sign in again after upgrading. The app uses one versioned browser storage key, `tasktrackr:auth:v2`, for the profile and token. It ignores previous `user` and `token` entries and leaves old numeric timers and unsent records in place.

For compatibility, the server applies browser requirements to requests containing `Origin` or `Sec-Fetch-Site`. These headers convey no authority. Non-browser integrations without those headers can keep their previous request bodies.

Each user profile includes a `timerScope` for browser storage. It pairs the database's 32 lowercase hexadecimal digits with the user ID, separated by a hyphen. It stays stable across sign-ins to that account and changes for a fresh database. Clients should store the value returned by the server and send it back unchanged.

Tokens are bound to the issuing database. Every protected route returns `401` for a token from another database or an older token that lacks the database identifier. Sign in again or start a new demo. Restarting with the same database and signing secret preserves current tokens until expiry.

Before replaying an offline queue, fetch `/auth/me` and check that the returned `timerScope` matches the original workspace. Leave unsent records with their original account if the check fails.

The three POST routes share a limit of 20 requests per 15 minutes per address (`429` beyond it).

## Tasks

A task has `id`, `title`, `description`, `category` (`upcoming`, `in_progress`, `priority`, `completed`), `priority_level` (`low`, `medium`, `high`), `due_date` (`YYYY-MM-DD` or null), `estimated_pomodoros`, `completed_pomodoros`, `is_completed`, `completed_at`, `created_at`, `updated_at`.

| Method | Path | Body | Returns |
|---|---|---|---|
| `GET` | `/tasks` | | `data`: the signed-in user's tasks, newest first |
| `POST` | `/tasks` | `title` (required) and any other editable field | `201` with the created task in `data` |
| `PUT` | `/tasks/:id` | any editable fields | the updated task in `data` |
| `DELETE` | `/tasks/:id` | | confirmation |

Setting `category` to `completed` sets `is_completed` and `completed_at`. Any other category clears them. A task that belongs to someone else, or does not exist, returns `404`.

## Focus sessions

| Method | Path | Body | Returns |
|---|---|---|---|
| `POST` | `/pomodoro` | `session_type` (`work`, `short_break`, `long_break`), `duration_minutes` (1–600), `started_at`, `timer_scope` in browsers, optional `ended_at`, `task_id`, `completed`, `notes`, `client_id` | `201` with `session_id`, and `task` when a task's count changed |
| `GET` | `/pomodoro` | | `data`: up to 200 sessions from an optional nonnegative `offset`, newest first, with `task_title` and `task_category`, plus `count` and `totals` |

A completed `work` session with a `task_id` adds one to that task's `completed_pomodoros`, raising `estimated_pomodoros` if needed.

Send the account's original `timerScope` as `timer_scope` in a session POST. A mismatch or a missing scope in a browser request returns `409` without saving the session. Non-browser integrations can omit the field, but should include it when retrying a queued save.

Use ordered ISO timestamps including the time zone. Supply a stable per-account `client_id` of 1–100 ASCII letters, digits, dots, underscores, colons or hyphens for safe retries. A replay returns 200 with the original ID. Reusing a key for different session data can return 409. Requests without a key always create a row.

`totals` covers every page. `total` counts all rows. `focus` and `minutes` count completed work sessions and their minutes. `completed` and `all_minutes` also include completed breaks. A skipped session only affects `total`.

## Other

`GET /health` (no `/api` prefix, no token) returns `{ "status": "ok" }`.
