const CACHE_VERSION = 'jobprep-bd-v3';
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

function isFontRequest(url) {
  return (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com' ||
    url.hostname === 'fonts.maateen.me' ||
    /\.(?:woff2?|ttf|otf|eot)(?:\?|$)/i.test(url.pathname)
  );
}

function isStaticAsset(url) {
  return /\.(?:js|mjs|css|png|jpg|jpeg|svg|webp|ico|json|webmanifest)(?:\?|$)/i.test(
    url.pathname
  );
}

async function fetchAndStore(cacheName, urlString) {
  try {
    const url = new URL(urlString, self.location.origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

    const cache = await caches.open(cacheName);
    let response = null;

    try {
      response = await fetch(url.href, {
        mode: url.origin === self.location.origin ? 'same-origin' : 'cors',
      });
    } catch {
      if (url.origin !== self.location.origin) {
        response = await fetch(url.href, { mode: 'no-cors' });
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
      if (
        resolved.origin === self.location.origin ||
        isFontRequest(resolved)
      ) {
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
  // 1. Cache core shell URLs
  await Promise.all(
    CORE_SHELL_URLS.map((path) => fetchAndStore(SHELL_CACHE, path))
  );

  // 2. Fetch fresh index.html and extract all bundled JS/CSS + font CSS links
  try {
    const indexRes = await fetch('/index.html', { cache: 'reload' });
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
          } else {
            await fetchAndStore(ASSET_CACHE, assetUrl);
          }
        })
      );
    }
  } catch {
    // Offline during install; fallback to already cached shell
  }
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
        const targetCache = isFontRequest(parsed) ? FONT_CACHE : ASSET_CACHE;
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

  // 1. Navigation requests: Network-first when online (updating cache), seamless index.html fallback when offline
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const shellCache = await caches.open(SHELL_CACHE);
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.ok) {
            shellCache.put('/index.html', networkResponse.clone());
            shellCache.put('/', networkResponse.clone());
            return networkResponse;
          }
        } catch {
          // Offline — fall back to cached shell below
        }

        const cachedIndex =
          (await shellCache.match('/index.html')) ||
          (await shellCache.match('/')) ||
          (await caches.match('/index.html')) ||
          (await caches.match('/'));

        if (cachedIndex) return cachedIndex;

        return new Response('Offline — cached app shell unavailable.', {
          status: 503,
          statusText: 'Offline',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })()
    );
    return;
  }

  // 2. Fonts (Kalpurush, Noto Sans Bengali, Inter): Cache-First with background refresh
  if (isFontRequest(url)) {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        const cached = await cache.match(request, { ignoreSearch: false });
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && (response.ok || response.type === 'opaque')) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkFetch);
          return cached;
        }

        const netRes = await networkFetch;
        if (netRes) return netRes;
        return Response.error();
      })
    );
    return;
  }

  // 3. Static JS, CSS, manifest, icons & same-origin assets: Cache-First with background refresh
  if (url.origin === self.location.origin || isStaticAsset(url)) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached =
          (await cache.match(request)) ||
          (await caches.match(request));

        const networkFetch = fetch(request)
          .then((response) => {
            if (response && (response.ok || response.type === 'opaque')) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkFetch);
          return cached;
        }

        const netRes = await networkFetch;
        if (netRes) return netRes;
        return Response.error();
      })
    );
  }
});
