import type { Login, Profile } from './domain';

export function getToken() {
  try {
    return localStorage.getItem('token');
  } catch {
    return null;
  }
}

export function getUser(): Profile | null {
  try {
    const user = JSON.parse(localStorage.getItem('user') ?? 'null');
    return user && Number.isSafeInteger(user.id) && typeof user.name === 'string' ? user : null;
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
