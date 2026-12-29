// When the API answers 503 SERVER_BUSY, a page load waits the Retry-After seconds and tries once more;
// a change (POST…) is never repeated automatically.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { http } from '../../src/services/http';

const busy = () => new Response(JSON.stringify({ success: false, error: { code: 'SERVER_BUSY', message: 'ClinicFinder is very busy right now. Please try again in a few seconds.' } }), {
  status: 503, headers: { 'Content-Type': 'application/problem+json', 'Retry-After': '2' },
});
const ok = () => new Response(JSON.stringify({ fine: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('server busy (503)', () => {
  it('a GET waits Retry-After, then tries once more', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValueOnce(busy()).mockResolvedValueOnce(ok());
    vi.stubGlobal('fetch', fetch);
    const result = http.get('/busy-once');
    await vi.advanceTimersByTimeAsync(1500);
    expect(fetch).toHaveBeenCalledTimes(1);          // still waiting (2 s + up to 1 s)
    await vi.advanceTimersByTimeAsync(2000);
    await expect(result).resolves.toEqual({ fine: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('a GET that is still busy after one retry shows the message', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockImplementation(async () => busy());
    vi.stubGlobal('fetch', fetch);
    const result = http.get('/busy-twice');
    const check = expect(result).rejects.toMatchObject({ status: 503, code: 'SERVER_BUSY' });
    await vi.advanceTimersByTimeAsync(4000);
    await check;
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('a POST is not repeated', async () => {
    const fetch = vi.fn().mockImplementation(async () => busy());
    vi.stubGlobal('fetch', fetch);
    await expect(http.post('/appointments', { a: 1 })).rejects.toMatchObject({ status: 503 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
