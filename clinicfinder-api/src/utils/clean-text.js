// clean-text.js – removes invisible characters from text the API receives, before validation.
//
//  • C0/C1 control characters (except tab and line breaks) – never typed by people, can break logs,
//    emails and PDFs.
//  • Bidirectional override / isolate controls (U+202A–U+202E, U+2066–U+2069) – used to disguise text
//    ("Trojan Source"-style spoofing: a name that displays differently from what it contains).
//    Normal Arabic, French and English typing never needs them; the website adds direction with dir="auto".
//  • Zero-width non-joiner and joiner are KEPT (they are part of correct Arabic / Persian spelling).
//
// This is not the XSS defence: HTML is never built by concatenating user text (React and the email
// templates escape on output). It keeps stored text clean and honest.
// eslint-disable-next-line no-control-regex
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

const SKIP_KEY = /password/i;   // passwords are compared exactly as typed

export function cleanText(value, key = '') {
  if (typeof value === 'string') return SKIP_KEY.test(key) ? value : value.replace(INVISIBLE, '');
  if (Array.isArray(value)) return value.map((v) => cleanText(v, key));
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, cleanText(v, k)]));
  }
  return value;
}
