import type { Login, Profile } from './domain';

export function getToken() {
  try {
    return localStorage.getItem('token');
  } catch {
    return null;
  }
}

// A cached profile from before scoped storage can still have a valid session.
export function validScope(user: Profile) {
  return typeof user.timerScope === 'string' && /^[a-f0-9]{32}-[1-9]\d*$/.test(user.timerScope)
    && user.timerScope.endsWith('-' + user.id);
}

export function getUser(): Profile | null {
  try {
    const user = JSON.parse(localStorage.getItem('user') ?? 'null');
    if (!user || !Number.isSafeInteger(user.id) || typeof user.name !== 'string') return null;
    if (!validScope(user)) delete user.timerScope;
    return user;
  } catch {
    return null;
  }
}

export function signIn({ user, token }: Login) {
  localStorage.setItem('user', JSON.stringify(user));
  localStorage.setItem('token', token);
  window.dispatchEvent(new Event('authChange'));
}

export function signOut() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.dispatchEvent(new Event('authChange'));
}
