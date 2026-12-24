// Every error message clinicfinder-api can send must have a French and an Arabic translation.
// The test reads the API's source and is skipped when the API folder isn't found: E2E_API_DIR, else the folder
// next to this one named clinicfinder-api, else api.
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setCurrentLang } from '../../src/lib/i18n';
import { txApi } from '../../src/services/api/authApi';
import { SUPPORT_EMAIL } from '../../src/lib/constants';

const API_DIR = process.env.E2E_API_DIR || ['../clinicfinder-api', '../api'].find((d) => existsSync(join(d, 'src'))) || '../clinicfinder-api';
const API_SRC = join(resolve(API_DIR), 'src');
const SKIP_DIRS = ['generated', 'emails', 'pdf', 'loggers'];   // emails and PDFs carry their own translations
const NOT_MESSAGES = ['Clinic data © OpenStreetMap contributors (ODbL)'];

function apiMessages() {
  const files = [];
  (function walk(d) {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) { if (!SKIP_DIRS.includes(f)) walk(p); } else if (p.endsWith('.js')) files.push(p);
    }
  })(API_SRC);
  const found = new Set();
  for (const f of files) {
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      if (/^\s*(\/\/|\/?\*)/.test(line)) continue;                             // comments
      const code = line.replace(/\s\/\/.*$/, '');
      if (/\b(log|logger|console)\.\w+\(|\.child\(|^\s*import /.test(code)) continue;
      for (const m of code.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
        const s = m[2].replace(/\\'/g, "'");
        if (/^[A-Z][a-z]/.test(s) && / /.test(s) && /[.!?)]$/.test(s) && !NOT_MESSAGES.includes(s)) found.add(s);
      }
    }
    // notFound('Thing') → "Thing not found"
    for (const m of readFileSync(f, 'utf8').matchAll(/notFound\('([^']+)'(?:,[^)]*)?\)/g)) found.add(`${m[1]} not found`);
  }
  return [...found];
}

// What a message looks like when the API sends it: sample values for the parts that change
const SAMPLES = [
  ['${config.supportEmail}', SUPPORT_EMAIL], ['${MAX_NAME[kind]}', '150'], ['${max}', '50'], ['${waitSeconds}', '42'],
  ['${from}', 'completed'], ['${status}', 'approved'], ['${when(date, fromDbTime(clash.time))}', '@@when:2027-01-05T10:00@@'],
  ["${names}${inUse.length > 5 ? '…' : ''}", 'Hamra, Verdun'], ['${list}', 'Penicillin'], ["${c.found.join(', ')}", 'Penicillin'],
  ['${label}', 'languages'], ['${label.slice(0, -1)}', 'language'], ['${field}', 'Medication'], ['${MAX_PAGE}', '10000'],
];
const asSent = (m) => SAMPLES.reduce((s, [a, b]) => s.replace(a, b), m);

describe.skipIf(!existsSync(API_SRC))('API messages are translated (French and Arabic)', () => {
  const messages = existsSync(API_SRC) ? apiMessages().map(asSent) : [];
  it('finds the API messages', () => expect(messages.length).toBeGreaterThan(150));
  for (const lang of ['fr', 'ar']) {
    it(lang, () => {
      setCurrentLang(lang);
      const english = (m) => m.replace(/^(.+) not found$/, '$1 not found.');
      const untranslated = messages.filter((m) => m.includes('${') || txApi(m) === english(m));
      setCurrentLang('en');
      expect(untranslated).toEqual([]);
    });
  }
});
