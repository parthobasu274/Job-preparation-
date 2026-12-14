const CACHE_VERSION = 'jobprep-bd-v4';
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const ASSET_CACHE = `${CACHE_VERSION}-assets`;
const FONT_CACHE = `${CACHE_VERSION}-fonts`;

const CORE_SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

const CORE_SHELL_PATH_SET = new Set(CORE_SHELL_URLS);

function isFontRequest(url) {
  return (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com' ||
    url.hostname === 'fonts.maateen.me' ||
    /\.(?:woff2?|ttf|otf|eot)(?:\?|$)/i.test(url.pathname)
  );
}

function isFontCssRequest(url, request) {
  return (
    url.hostname === 'fonts.googleapis.com' ||
    request.destination === 'style' ||
    /\.css(?:\?|$)/i.test(url.pathname)
  );
}

function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/assets/') ||
    /\.(?:js|mjs|css|png|jpg|jpeg|svg|webp|ico|json|webmanifest|woff2?|ttf|otf|eot)(?:\?|$)/i.test(
      url.pathname
    )
  );
}

async function fetchWithTimeout(input, init, timeoutMs) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timerId = null;
  try {
    if (controller && timeoutMs > 0) {
      timerId = setTimeout(() => controller.abort(), timeoutMs);
    }
    return await fetch(input, {
      ...(init || {}),
      ...(controller ? { signal: controller.signal } : {}),
    });
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

async function fetchAndStore(cacheName, urlString, fetchOptions) {
  try {
    const url = new URL(urlString, self.location.origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

    const cache = await caches.open(cacheName);
    let response = null;

    try {
      response = await fetchWithTimeout(
        url.href,
        {
          mode: url.origin === self.location.origin ? 'same-origin' : 'cors',
          ...(fetchOptions || {}),
        },
        8000
      );
    } catch {
      if (url.origin !== self.location.origin) {
        response = await fetchWithTimeout(
          url.href,
          { mode: 'no-cors', ...(fetchOptions || {}) },
          8000
        );
      }
    }

    if (response && (response.ok || response.type === 'opaque')) {
      await cache.put(url.href, response.clone());
      return response;
    }
  } catch {
    // Ignore individual network failures so remaining assets still cache cleanly
  }
  return null;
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
      // Ignore malformed URLs
    }
  }
  return Array.from(urls);
}

function extractFontUrlsFromCss(cssText, baseUrl) {
  const urls = new Set();
  const urlRegex = /url\((['"]?)([^'")]+)\1\)/gi;
  let match;
  while ((match = urlRegex.exec(cssText)) !== null) {
    const raw = match[2];
    if (!raw || raw.startsWith('data:')) continue;
    try {
      const resolved = new URL(raw, baseUrl);
      urls.add(resolved.href);
    } catch {
      // Ignore invalid font URL
    }
  }
  return Array.from(urls);
}

async function precacheAppShellAndBundles() {
  // 1. Pre-cache core shell URLs (/, /index.html, /manifest.json, icons)
  await Promise.all(
    CORE_SHELL_URLS.map((path) => fetchAndStore(SHELL_CACHE, path))
  );

  // 2. Fetch fresh index.html and extract all bundled /assets/* JS/CSS + external font CSS
  try {
    const indexRes = await fetchWithTimeout('/index.html', { cache: 'reload' }, 6000);
    if (indexRes && indexRes.ok) {
      const shellCache = await caches.open(SHELL_CACHE);
      await shellCache.put('/index.html', indexRes.clone());
      await shellCache.put('/', indexRes.clone());

      const html = await indexRes.text();
      const assetUrls = extractAssetUrlsFromHtml(html);

      await Promise.all(
        assetUrls.map(async (assetUrl) => {
          const parsed = new URL(assetUrl);
          if (isFontRequest(parsed)) {
            const cssRes = await fetchAndStore(FONT_CACHE, assetUrl);
            if (cssRes && cssRes.ok) {
              const cssText = await cssRes.clone().text();
              const fontFileUrls = extractFontUrlsFromCss(cssText, assetUrl);
              await Promise.all(
                fontFileUrls.map((fUrl) => fetchAndStore(FONT_CACHE, fUrl))
              );
            }
          } else if (
            parsed.origin === self.location.origin &&
            CORE_SHELL_PATH_SET.has(parsed.pathname)
          ) {
            await fetchAndStore(SHELL_CACHE, assetUrl);
          } else {
            await fetchAndStore(ASSET_CACHE, assetUrl);
          }
        })
      );
    }
  } catch {
    // Offline during install; keep existing cached shell intact
  }
}

async function refreshShellInBackground() {
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const res = await fetchWithTimeout('/index.html', { cache: 'no-cache' }, 4000);
    if (res && res.ok) {
      const shellCache = await caches.open(SHELL_CACHE);
      await shellCache.put('/index.html', res.clone());
      await shellCache.put('/', res.clone());

      const html = await res.text();
      const assetUrls = extractAssetUrlsFromHtml(html);
      await Promise.all(
        assetUrls.map(async (assetUrl) => {
          const parsed = new URL(assetUrl);
          if (parsed.origin !== self.location.origin) return;
          const cache = await caches.open(
            CORE_SHELL_PATH_SET.has(parsed.pathname) ? SHELL_CACHE : ASSET_CACHE
          );
          const existing = await cache.match(assetUrl, { ignoreSearch: true });
          if (!existing) {
            await fetchAndStore(
              CORE_SHELL_PATH_SET.has(parsed.pathname) ? SHELL_CACHE : ASSET_CACHE,
              assetUrl
            );
          }
        })
      );
    }
  } catch {
    // Quietly ignore background refresh failures when offline
  }
}

async function findCachedShell() {
  const shellCache = await caches.open(SHELL_CACHE);
  return (
    (await shellCache.match('/index.html', { ignoreSearch: true })) ||
    (await shellCache.match('/', { ignoreSearch: true })) ||
    (await caches.match('/index.html', { ignoreSearch: true })) ||
    (await caches.match('/', { ignoreSearch: true }))
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    precacheAppShellAndBundles().then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const allowedCaches = new Set([SHELL_CACHE, ASSET_CACHE, FONT_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (!allowedCaches.has(key)) {
              return caches.delete(key);
            }
            return Promise.resolve(false);
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'CACHE_URLS' || !Array.isArray(data.urls)) return;

  const task = Promise.all(
    data.urls.map(async (rawUrl) => {
      if (typeof rawUrl !== 'string') return;
      try {
        const parsed = new URL(rawUrl, self.location.origin);
        let targetCache = ASSET_CACHE;
        if (isFontRequest(parsed)) {
          targetCache = FONT_CACHE;
        } else if (
          parsed.origin === self.location.origin &&
          CORE_SHELL_PATH_SET.has(parsed.pathname)
        ) {
          targetCache = SHELL_CACHE;
        }
        await fetchAndStore(targetCache, parsed.href);
      } catch {
        // Ignore bad URL
      }
    })
  );

  event.waitUntil(
    task.then(() => {
      if (event.ports && event.ports[0]) {
        event.ports[0].postMessage({ ok: true });
      }
    })
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.hostname === 'generativelanguage.googleapis.com') return;

  // 1. Navigation requests: Instant Cache-First / Stale-While-Revalidate for 0ms offline cold launch
  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(
      (async () => {
        const cachedShell = await findCachedShell();
        if (cachedShell) {
          event.waitUntil(refreshShellInBackground());
          return cachedShell;
        }

        // First visit (no cached shell yet): strict 1.5s network timeout with cache fallback
        try {
          const networkResponse = await fetchWithTimeout(request, undefined, 1500);
          if (networkResponse && networkResponse.ok) {
            const shellCache = await caches.open(SHELL_CACHE);
            shellCache.put('/index.html', networkResponse.clone());
            shellCache.put('/', networkResponse.clone());
            return networkResponse;
          }
        } catch {
          // Timeout or offline — fall through to final cache check
        }

        const fallbackShell = await findCachedShell();
        if (fallbackShell) return fallbackShell;

        return new Response('Offline — cached app shell unavailable.', {
          status: 503,
          statusText: 'Offline',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })()
    );
    return;
  }

  // 2. External Fonts & Font Files: Cache-First with non-blocking 200 OK CSS fallback when offline
  if (isFontRequest(url)) {
    event.respondWith(
      (async () => {
        const fontCache = await caches.open(FONT_CACHE);
        const cached =
          (await fontCache.match(request, { ignoreSearch: true })) ||
          (await caches.match(request, { ignoreSearch: true }));

        if (cached) {
          event.waitUntil(
            fetchWithTimeout(request, undefined, 5000)
              .then((response) => {
                if (response && (response.ok || response.type === 'opaque')) {
                  return fontCache.put(request, response.clone());
                }
                return undefined;
              })
              .catch(() => undefined)
          );
          return cached;
        }

        try {
          const netRes = await fetchWithTimeout(request, undefined, 3000);
          if (netRes && (netRes.ok || netRes.type === 'opaque')) {
            await fontCache.put(request, netRes.clone());
            return netRes;
          }
        } catch {
          // Offline / blocked external font request
        }

        if (isFontCssRequest(url, request)) {
          return new Response('', {
            status: 200,
            headers: { 'Content-Type': 'text/css; charset=utf-8' },
          });
        }

        return new Response('', { status: 200 });
      })()
    );
    return;
  }

  // 3. Same-origin /assets/* (JS, CSS, SVG, PNG, WOFF2) & static assets: Cache-First
  if (url.origin === self.location.origin || isStaticAsset(url)) {
    event.respondWith(
      (async () => {
        const targetCacheName =
          url.origin === self.location.origin && CORE_SHELL_PATH_SET.has(url.pathname)
            ? SHELL_CACHE
            : ASSET_CACHE;
        const targetCache = await caches.open(targetCacheName);
        const cached =
          (await targetCache.match(request, { ignoreSearch: true })) ||
          (await caches.match(request, { ignoreSearch: true }));

        if (cached) {
          event.waitUntil(
            fetchWithTimeout(request, undefined, 5000)
              .then((response) => {
                if (response && (response.ok || response.type === 'opaque')) {
                  return targetCache.put(request, response.clone());
                }
                return undefined;
              })
              .catch(() => undefined)
          );
          return cached;
        }

        try {
          const netRes = await fetchWithTimeout(request, undefined, 5000);
          if (netRes && (netRes.ok || netRes.type === 'opaque')) {
            await targetCache.put(request, netRes.clone());
            return netRes;
          }
        } catch {
          // Offline and not in cache
        }

        return Response.error();
      })()
    );
  }
});
