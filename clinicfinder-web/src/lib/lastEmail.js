// The email of the last account that signed out on this device, so the sign-in page can show it again.
// Only the email is kept (never a password or a token). "Use another account" on the sign-in page forgets it.
const KEY = 'clinicfinder_last_email';

export function getLastEmail() {
  try { return localStorage.getItem(KEY) || ''; } catch { return ''; }
}

export function setLastEmail(email) {
  try { if (email) localStorage.setItem(KEY, String(email).trim().toLowerCase()); else localStorage.removeItem(KEY); } catch { /* storage unavailable */ }
}
