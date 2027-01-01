import type { Login, Profile } from './domain';

// Store the pair atomically without changing the keys watched by older tabs.
export const SESSION_KEY = 'tasktrackr:auth:v2';

function validProfile(user: Profile) {
  return (
    Number.isSafeInteger(user?.id) &&
    typeof user.name === 'string' &&
    typeof user.email === 'string' &&
    typeof user.timerScope === 'string' &&
    /^[a-f0-9]{32}-[1-9]\d*$/.test(user.timerScope) &&
    user.timerScope.endsWith('-' + user.id)
  );
}

export function getSession(): Login | null {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null');
    if (typeof session?.token !== 'string' || !session.token || !validProfile(session.user)) return null;
    return session;
  } catch {
    return null;
  }
}

export function getToken() {
  return getSession()?.token ?? null;
}

export function signIn(session: Login) {
  if (!validProfile(session.user)) throw new Error('Missing workspace identity');
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  window.dispatchEvent(new Event('authChange'));
}

export function signOut() {
  localStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new Event('authChange'));
}
