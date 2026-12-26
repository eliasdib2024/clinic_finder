import { describe, it, expect } from 'vitest';
import { safeExternalUrl } from '../../src/lib/safe-url';

describe('safeExternalUrl', () => {
  it('keeps http and https links', () => {
    expect(safeExternalUrl('https://clinic.example/a?b=1')).toBe('https://clinic.example/a?b=1');
    expect(safeExternalUrl(' http://clinic.example ')).toBe('http://clinic.example/');
  });
  it('drops links that would run script or are not web pages', () => {
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,<script>alert(1)</script>',
      'vbscript:x', 'file:///etc/passwd', '//evil.example', 'clinic.example', '', null, undefined, 42]) {
      expect(safeExternalUrl(bad), String(bad)).toBeNull();
    }
  });
});
