const CACHE_NAME = 'job-prep-v3';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './pwa-192x192.png',
  './pwa-512x512.png',
  './pwa-maskable-512x512.png',
  './apple-touch-icon.png',
];

function isFontRequest(url) {
  return (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com' ||
    url.hostname === 'fonts.maateen.me' ||
    /\.(?:woff2?|ttf|otf|eot)(?:\?|$)/i.test(url.pathname)
  );
}

function extractAssetUrlsFromHtml(htmlText) {
  const urls = new Set();
  const attrRegex = /(?:src|href)=["']([^"']+)["']/gi;
  let match;
  while ((match = attrRegex.exec(htmlText)) !== null) {
    const raw = match[1];
    if (!raw || raw.startsWith('data:') || raw.startsWith('mailto:') || raw.startsWith('#')) {
      continue;
    }
    try {
      const resolved = new URL(raw, self.location.origin);
      if (resolved.origin === self.location.origin || isFontRequest(resolved)) {
        urls.add(resolved.href);
      }
    } catch {
      // Ignore invalid URLs
    }
  }
  return Array.from(urls);
}

async function safeCacheOne(cache, urlStr) {
  try {
    const url = new URL(urlStr, self.location.origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

    let res = null;
    try {
      res = await fetch(url.href, {
        mode: url.origin === self.location.origin ? 'same-origin' : 'cors',
      });
    } catch {
      if (url.origin !== self.location.origin) {
        res = await fetch(url.href, { mode: 'no-cors' });
      }
    }

    if (res && (res.ok || res.type === 'opaque')) {
      await cache.put(url.href, res.clone());
      return res;
    }
  } catch {
    // Ignore individual failure so install never aborts
  }
  return null;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE_NAME);
        for (const path of PRECACHE_URLS) {
          await safeCacheOne(cache, path);
        }

        // Also opportunistically cache assets referenced by index.html
        try {
          const indexRes = await fetch('./index.html', { cache: 'reload' });
          if (indexRes && indexRes.ok) {
            await cache.put('./index.html', indexRes.clone());
            await cache.put('./', indexRes.clone());
            const html = await indexRes.text();
            const discovered = extractAssetUrlsFromHtml(html);
            for (const assetUrl of discovered) {
              await safeCacheOne(cache, assetUrl);
            }
          }
        } catch {
          // Ignore if offline during install
        }
      } catch {
        // Never fail SW install
      } finally {
        await self.skipWaiting();
      }
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(
          keys.map((key) => {
            if (key !== CACHE_NAME) {
              return caches.delete(key);
            }
            return Promise.resolve(false);
          })
        );
      } catch {
        // Ignore cleanup errors
      } finally {
        await self.clients.claim();
      }
    })()
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'CACHE_URLS' || !Array.isArray(data.urls)) return;

  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE_NAME);
        for (const rawUrl of data.urls) {
          if (typeof rawUrl === 'string') {
            await safeCacheOne(cache, rawUrl);
          }
        }
      } catch {
        // Ignore
      } finally {
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage({ ok: true });
        }
      }
    })()
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Never intercept Gemini API calls — go straight to network
  if (url.hostname === 'generativelanguage.googleapis.com') return;

  // 1. Navigation requests: Instant Cache-First with background refresh + safe 503 fallback
  if (event.request.mode === 'navigate' || event.request.destination === 'document') {
    event.respondWith(
      (async () => {
        try {
          const cached =
            (await caches.match(event.request, { ignoreSearch: true })) ||
            (await caches.match('./index.html', { ignoreSearch: true })) ||
            (await caches.match('/index.html', { ignoreSearch: true })) ||
            (await caches.match('/', { ignoreSearch: true }));

          if (cached) {
            event.waitUntil(
              fetch(event.request)
                .then(async (netRes) => {
                  if (netRes && netRes.ok) {
                    const cache = await caches.open(CACHE_NAME);
                    await cache.put('./index.html', netRes.clone());
                    await cache.put('/', netRes.clone());
                  }
                })
                .catch(() => {})
            );
            return cached;
          }

          const netRes = await fetch(event.request);
          if (netRes && netRes.ok) {
            try {
              const cache = await caches.open(CACHE_NAME);
              await cache.put(event.request, netRes.clone());
              await cache.put('./index.html', netRes.clone());
              await cache.put('/', netRes.clone());
            } catch {
              // Ignore cache write errors
            }
          }
          if (netRes) return netRes;
        } catch {
          // Network failed; try cached shell one last time before 503 fallback
          try {
            const fallback =
              (await caches.match('./index.html', { ignoreSearch: true })) ||
              (await caches.match('/', { ignoreSearch: true }));
            if (fallback) return fallback;
          } catch {
            // Ignore
          }
        }

        return new Response('Offline - please connect once to cache.', {
          status: 503,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      })()
    );
    return;
  }

  // 2. External Fonts (Google Fonts / Kalpurush CDN): Cache-First with non-blocking 200 OK CSS fallback
  if (isFontRequest(url)) {
    event.respondWith(
      (async () => {
        try {
          const cached = await caches.match(event.request, { ignoreSearch: true });
          if (cached) return cached;

          const netRes = await fetch(event.request);
          if (netRes && (netRes.ok || netRes.type === 'opaque')) {
            try {
              const cache = await caches.open(CACHE_NAME);
              await cache.put(event.request, netRes.clone());
            } catch {
              // Ignore cache write errors
            }
            return netRes;
          }
        } catch {
          // Offline or blocked font request
        }

        return new Response('', {
          status: 200,
          headers: { 'Content-Type': 'text/css; charset=utf-8' },
        });
      })()
    );
    return;
  }

  // 3. Same-Origin Static Assets (JS, CSS, SVG, PNG, Fonts): Cache-First, never reject
  if (url.origin === self.location.origin) {
    event.respondWith(
      (async () => {
        try {
          const cached = await caches.match(event.request, { ignoreSearch: true });
          if (cached) return cached;

          const netRes = await fetch(event.request);
          if (netRes && netRes.ok) {
            try {
              const cache = await caches.open(CACHE_NAME);
              await cache.put(event.request, netRes.clone());
            } catch {
              // Ignore cache write errors
            }
          }
          if (netRes) return netRes;
        } catch {
          // Offline and uncached
        }

        const isCss = /\.css(?:\?|$)/i.test(url.pathname);
        return new Response('', {
          status: isCss ? 200 : 504,
          statusText: isCss ? 'OK' : 'Offline',
          headers: {
            'Content-Type': isCss
              ? 'text/css; charset=utf-8'
              : 'text/plain; charset=utf-8',
          },
        });
      })()
    );
  }
});
