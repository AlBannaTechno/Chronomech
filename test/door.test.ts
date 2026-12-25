import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import door from '../middleware.ts';

const AT = 'https://example.org/';
const ask = (path = '', cookie = '') => door(new Request(AT + path, { headers: { cookie } }));
const say = (password: string, from = 'a') =>
  door(
    new Request(AT, {
      method: 'POST',
      body: new URLSearchParams({ password }),
      headers: { 'x-real-ip': from },
    }),
  );
const passes = (answer: Response) => answer.headers.get('x-middleware-next') === '1';
const cookieOf = (answer: Response) => (answer.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

describe('the door on the web', () => {
  beforeEach(() => {
    vi.stubEnv('APP_PASSWORD', 'open sesame');
    vi.stubEnv('APP_SECRET', 'a key for this test');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('sends nothing of the app without the password, whatever is asked for', async () => {
    for (const path of ['', 'index.html', 'assets/index.js', 'sw.js', 'preview.jpg', '404.html']) {
      const answer = await ask(path);
      expect(passes(answer)).toBe(false);
      expect(answer.status).toBe(401);
      expect(await answer.text()).toContain('type="password"');
    }
  });

  it('refuses a wrong password and never shows the right one', async () => {
    for (const wrong of ['', 'Open sesame', 'open sesame ']) {
      const answer = await say(wrong);
      expect(answer.status).toBe(401);
      expect(answer.headers.get('set-cookie')).toBeNull();
      expect(await answer.text()).not.toContain('open sesame');
    }
  });

  it('lets in with the right password, and remembers it', async () => {
    const answer = await say('open sesame');
    expect(answer.status).toBe(303);
    expect(answer.headers.get('set-cookie')).toMatch(/HttpOnly; Secure/);
    expect(passes(await ask('assets/index.js', `other=1; ${cookieOf(answer)}`))).toBe(true);
  });

  it('refuses a cookie that is made up, changed, too old or from an earlier password', async () => {
    const good = cookieOf(await say('open sesame'));
    const later = good.replace(/=(\d+)/, (_, until) => `=${Number(until) + 1}`);
    for (const bad of ['chronomech=', 'chronomech=9999999999999.', later])
      expect(passes(await ask('', bad))).toBe(false);
    vi.useFakeTimers({ now: Date.now() + 31 * 86_400_000, toFake: ['Date'] });
    expect(passes(await ask('', good))).toBe(false);
    vi.useRealTimers();
    vi.stubEnv('APP_PASSWORD', 'another');
    expect(passes(await ask('', good))).toBe(false);
  });

  it('makes a visitor who keeps guessing wait, and nobody else', async () => {
    await Promise.all(Array.from({ length: 10 }, (_, i) => say(`guess ${i}`, 'b')));
    expect((await say('open sesame', 'b')).status).toBe(429);
    expect((await say('open sesame', 'c')).status).toBe(303);
    vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ['Date'] });
    expect((await say('open sesame', 'b')).status).toBe(303);
  });

  it('stays shut while no password is set', async () => {
    vi.stubEnv('APP_PASSWORD', '');
    expect((await ask()).status).toBe(503);
    expect((await say('')).status).toBe(503);
  });
});
