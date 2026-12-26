import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The door of the app on Vercel. It runs on the server ahead of every file, so without the password nothing of
 * the app is sent. The password (APP_PASSWORD) and the key that signs the cookie (APP_SECRET) are settings of
 * the Vercel project and never part of the code. A new password or key asks everybody again.
 */
export const config = { runtime: 'nodejs' };

const COOKIE = 'chronomech';
const DAYS = 30;
/** Every wrong answer costs time, so that guessing is slow. */
const PAUSE = 800;
/** After this many tries in a minute, one visitor has to wait. Each running server counts for itself. */
const TRIES = 10;
const MINUTE = 60_000;
const tries = new Map<string, number[]>();

export default async function middleware(request: Request): Promise<Response> {
  const password = process.env.APP_PASSWORD;
  const secret = process.env.APP_SECRET;
  // A door that is not set up stays shut.
  if (!password || !secret) return page('This address is not set up yet.', 503);
  const sign = (text: string) => createHmac('sha256', `${secret}\n${password}`).update(text).digest('hex');
  if (request.method === 'POST') {
    const who = request.headers.get('x-real-ip') ?? '';
    const lately = (tries.get(who) ?? []).filter((at) => at > Date.now() - MINUTE);
    if (lately.length >= TRIES) return page('Too many tries. Wait a minute.', 429);
    // Counted before the answer is looked at, so that asking many times at once does not help.
    if (tries.size > 1000) tries.clear();
    tries.set(who, [...lately, Date.now()]);
    const given = await answer(request);
    if (given === undefined || !same(sign(`given ${given}`), sign(`given ${password}`))) {
      await new Promise((done) => setTimeout(done, PAUSE));
      return page('That is not the password. Try again.', 401);
    }
    tries.delete(who);
    const until = String(Date.now() + DAYS * 86_400_000);
    return new Response(null, {
      status: 303,
      headers: {
        location: '/',
        'cache-control': 'no-store',
        'set-cookie': `${COOKIE}=${until}.${sign(until)}; Path=/; Max-Age=${DAYS * 86_400}; HttpOnly; Secure; SameSite=Lax`,
      },
    });
  }
  const [until = '', signed = ''] = cookie(request).split('.');
  if (same(signed, sign(until)) && Number(until) > Date.now()) {
    // This header tells Vercel to go on to the file.
    return new Response(null, { headers: { 'x-middleware-next': '1' } });
  }
  return page('', 401);
}

async function answer(request: Request): Promise<string | undefined> {
  try {
    const given = (await request.formData()).get('password');
    return typeof given === 'string' ? given : undefined;
  } catch {
    return undefined;
  }
}

function cookie(request: Request): string {
  const all = (request.headers.get('cookie') ?? '').split(';').map((one) => one.trim());
  return all.find((one) => one.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? '';
}

/** Compares in the same time whatever is given. */
function same(a: string, b: string): boolean {
  const [one, two] = [Buffer.from(a), Buffer.from(b)];
  return one.length === two.length && timingSafeEqual(one, two);
}

/** The script keeps what is after the # of a shared link, which is the design, while the password is asked. */
const page = (problem: string, status: number) =>
  new Response(
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Chronomech</title>
    <meta name="robots" content="noindex" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; display: grid; place-items: center; min-height: 100vh; padding: 16px; background: #ede5da; color: #2e2620; font: 15px/22px system-ui, sans-serif; }
      form { width: 100%; max-width: 340px; padding: 28px; background: #fdfaf5; border: 1px solid #dccfbd; border-radius: 8px; }
      h1 { margin: 0 0 4px; font: 500 22px/30px Jost, system-ui, sans-serif; }
      p { margin: 0 0 20px; color: #6b5d50; }
      label { display: block; margin-bottom: 6px; }
      input, button { width: 100%; height: 40px; border-radius: 6px; font: inherit; }
      input { padding: 0 12px; border: 1px solid #b9a78f; background: #fff; color: inherit; }
      button { margin-top: 16px; border: 0; background: #0f7a83; color: #fff; cursor: pointer; }
      button:hover { background: #0c666e; }
      :focus-visible { outline: 2px solid #0f7a83; outline-offset: 2px; }
      .wrong { margin: 8px 0 0; color: #a3431f; }
    </style>
  </head>
  <body>
    <form method="post" action="/">
      <h1>Chronomech</h1>
      <p>Design gearboxes, watches and clocks.</p>
      <label for="password">Password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required autofocus />
      ${problem && `<p class="wrong" role="alert">${problem}</p>`}
      <button>Open</button>
    </form>
    <script>
      document.forms[0].action = '/' + location.hash;
      document.forms[0].onsubmit = () => { document.querySelector('button').textContent = 'Opening…'; };
    </script>
  </body>
</html>
`,
    {
      status,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'content-security-policy': "frame-ancestors 'none'",
        'referrer-policy': 'no-referrer',
      },
    },
  );
