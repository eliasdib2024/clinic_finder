// safe-url.js – links built from data (a clinic's website, imported OpenStreetMap links) only ever open
// http(s) pages. A "javascript:" or "data:" address would run script in the page when clicked (XSS),
// so it is dropped and no link is shown. React escapes text, but it does not check where a link goes.
export function safeExternalUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch { return null; }
}
