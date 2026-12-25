import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

/**
 * What a build needs to live at an address of its own on the web. VITE_HOME says where that is, for example
 * VITE_HOME=https://example.org/chronomech/. Without it the build still runs under any address, and in a frame.
 */
export function homeOf(given = ''): string {
  if (given.trim() === '') return '';
  const url = new URL(given.trim());
  if (!/^https?:$/.test(url.protocol)) throw new Error(`VITE_HOME has to start with https://, not ${given}`);
  url.hash = '';
  // A folder ends in a slash, so that files beside the page are found.
  if (!/(\/|\.html?)$/.test(url.pathname)) url.pathname += '/';
  return url.href;
}

const quoted = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

export function home(address: string): Plugin {
  return {
    name: 'chronomech-home',
    transformIndexHtml(html) {
      if (!address) return html;
      const at = (file: string) => quoted(new URL(file, address).href);
      return {
        // Programs that show a preview of a link do not know what a relative address counts from.
        html: html.replaceAll(/content="[^"]*preview\.jpg"/g, `content="${at('preview.jpg')}"`),
        tags: [
          { tag: 'link', attrs: { rel: 'canonical', href: address }, injectTo: 'head' },
          { tag: 'meta', attrs: { property: 'og:url', content: address }, injectTo: 'head' },
        ],
      };
    },
    generateBundle(_, bundle) {
      this.emitFile({ type: 'asset', fileName: '404.html', source: lost(address) });
      if (!address) return;
      const files = Object.keys(bundle).filter((name) => name.startsWith('assets/'));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker(files.sort()) });
    },
  };
}

/** Many hosts show this page for an address that does not exist. A design in the address is not lost by it. */
const lost = (address: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Chronomech: page not found</title>
    <meta name="robots" content="noindex" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { margin: 0; display: grid; place-items: center; min-height: 100vh; background: #ede5da; color: #2e2620; font: 16px/24px system-ui, sans-serif; text-align: center; }
      a { color: #0f7a83; }
    </style>
  </head>
  <body>
    <p>There is no page at this address.<br /><a id="home" href="${quoted(address || '/')}">Open Chronomech</a></p>
    <script>
      document.getElementById('home').href += location.hash;
    </script>
  </body>
</html>
`;

/**
 * Keeps the app for when there is no network. The page itself always comes from the network when there is one,
 * so nobody is stuck with an old version, and the files that it loads have names that change with what is in them.
 */
const worker = (files: string[]) => `const CACHE = 'chronomech-${createHash('sha256')
  .update(files.join())
  .digest('hex')
  .slice(0, 12)}';
const FILES = ${JSON.stringify(files)};
const HERE = new URL('./', self.location).href;

self.addEventListener('install', (e) => {
  const fresh = ['./', ...FILES].map((file) => new Request(file, { cache: 'reload' }));
  e.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(fresh)));
});

// This happens once no page uses the older version any more.
self.addEventListener('activate', (e) => {
  const old = (name) => name.startsWith('chronomech-') && name !== CACHE;
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter(old).map((name) => caches.delete(name)))));
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(HERE)) return;
  const kept = (what) => caches.open(CACHE).then((cache) => cache.match(what));
  if (request.mode === 'navigate') {
    e.respondWith(fetch(request).catch(async (error) => (await kept('./')) ?? Promise.reject(error)));
  } else if (FILES.includes(request.url.slice(HERE.length))) {
    e.respondWith(kept(request).then((found) => found ?? fetch(request)));
  }
});
`;
