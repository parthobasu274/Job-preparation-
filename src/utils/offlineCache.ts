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

function isFontUrl(urlStr: string): boolean {
  try {
    const u = new URL(urlStr, window.location.origin);
    return (
      u.hostname === 'fonts.googleapis.com' ||
      u.hostname === 'fonts.gstatic.com' ||
      u.hostname === 'fonts.maateen.me' ||
      /\.(?:woff2?|ttf|otf|eot)(?:\?|$)/i.test(u.pathname)
    );
  } catch {
    return false;
  }
}

function extractAssetUrlsFromHtml(htmlText: string): string[] {
  const urls = new Set<string>();
  const attrRegex = /(?:src|href)=["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(htmlText)) !== null) {
    const raw = match[1];
    if (!raw || raw.startsWith('data:') || raw.startsWith('mailto:') || raw.startsWith('#')) {
      continue;
    }
    try {
      const resolved = new URL(raw, window.location.origin);
      if (resolved.origin === window.location.origin || isFontUrl(resolved.href)) {
        urls.add(resolved.href);
      }
    } catch {
      // Ignore malformed URLs
    }
  }
  return Array.from(urls);
}

function extractFontUrlsFromCss(cssText: string, baseUrl: string): string[] {
  const urls = new Set<string>();
  const urlRegex = /url\((['"]?)([^'")]+)\1\)/gi;
  let match: RegExpExecArray | null;
  while ((match = urlRegex.exec(cssText)) !== null) {
    const raw = match[2];
    if (!raw || raw.startsWith('data:')) continue;
    try {
      urls.add(new URL(raw, baseUrl).href);
    } catch {
      // Ignore malformed font URL
    }
  }
  return Array.from(urls);
}

async function cacheSingleUrl(cacheName: string, urlStr: string): Promise<Response | null> {
  try {
    const url = new URL(urlStr, window.location.origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

    const cache = await caches.open(cacheName);
    let response: Response | null = null;

    try {
      response = await fetch(url.href, {
        mode: url.origin === window.location.origin ? 'same-origin' : 'cors',
      });
    } catch {
      if (url.origin !== window.location.origin) {
        response = await fetch(url.href, { mode: 'no-cors' });
      }
    }

    if (response && (response.ok || response.type === 'opaque')) {
      await cache.put(url.href, response.clone());
      return response;
    }
  } catch {
    // Ignore individual network failures when offline
  }
  return null;
}

export async function getCachedAssetCount(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  try {
    const keys = await caches.keys();
    const targetKeys = keys.filter((k) => k.startsWith(CACHE_VERSION));
    const uniqueUrls = new Set<string>();
    for (const key of targetKeys) {
      const cache = await caches.open(key);
      const reqs = await cache.keys();
      for (const req of reqs) {
        uniqueUrls.add(req.url);
      }
    }
    return uniqueUrls.size;
  } catch {
    return 0;
  }
}

export function collectPageResourceUrls(): string[] {
  const urls = new Set<string>();

  for (const path of CORE_SHELL_URLS) {
    urls.add(new URL(path, window.location.origin).href);
  }

  if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
    const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    for (const entry of entries) {
      if (!entry.name) continue;
      try {
        const parsed = new URL(entry.name);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          urls.add(parsed.href);
        }
      } catch {
        // Ignore invalid resource URI
      }
    }
  }

  const domElements = document.querySelectorAll('script[src], link[href]');
  domElements.forEach((el) => {
    const raw = el.getAttribute('src') || el.getAttribute('href');
    if (!raw || raw.startsWith('data:') || raw.startsWith('#')) return;
    try {
      const parsed = new URL(raw, window.location.origin);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        urls.add(parsed.href);
      }
    } catch {
      // Ignore invalid DOM URL
    }
  });

  return Array.from(urls);
}

export async function saveAllFilesForOffline(): Promise<{
  cachedCount: number;
  offlineReady: boolean;
}> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { cachedCount: 0, offlineReady: false };
  }

  const urlSet = new Set<string>(collectPageResourceUrls());
  const shellSet = new Set(CORE_SHELL_URLS.map((p) => new URL(p, window.location.origin).href));

  // Explicitly fetch & cache '/', '/index.html', '/manifest.json' in SHELL_CACHE
  const shellCache = await caches.open(SHELL_CACHE);
  const indexUrl = new URL('/index.html', window.location.origin).href;
  const rootUrl = new URL('/', window.location.origin).href;
  const manifestUrl = new URL('/manifest.json', window.location.origin).href;

  try {
    const indexRes = await fetch(indexUrl, { cache: 'no-cache' });
    if (indexRes && indexRes.ok) {
      await shellCache.put(indexUrl, indexRes.clone());
      await shellCache.put(rootUrl, indexRes.clone());
      const html = await indexRes.text();
      for (const u of extractAssetUrlsFromHtml(html)) {
        urlSet.add(u);
      }
    }
  } catch {
    // Fall back to direct cacheSingleUrl attempts below
  }

  await cacheSingleUrl(SHELL_CACHE, rootUrl);
  await cacheSingleUrl(SHELL_CACHE, manifestUrl);

  const allUrls = Array.from(urlSet);

  await Promise.all(
    allUrls.map(async (urlStr) => {
      if (shellSet.has(urlStr)) {
        await cacheSingleUrl(SHELL_CACHE, urlStr);
        return;
      }

      if (isFontUrl(urlStr)) {
        const res = await cacheSingleUrl(FONT_CACHE, urlStr);
        if (res && res.ok) {
          try {
            const text = await res.clone().text();
            if (text.includes('@font-face') || text.includes('url(')) {
              const fontFiles = extractFontUrlsFromCss(text, urlStr);
              await Promise.all(
                fontFiles.map((fUrl) => cacheSingleUrl(FONT_CACHE, fUrl))
              );
            }
          } catch {
            // Non-text response (binary woff2)
          }
        }
        return;
      }

      await cacheSingleUrl(ASSET_CACHE, urlStr);
    })
  );

  // Also tell active Service Worker if controlling
  if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage({
      type: 'CACHE_URLS',
      urls: allUrls,
    });
  }

  const cachedCount = await getCachedAssetCount();
  return {
    cachedCount,
    offlineReady: cachedCount > 0,
  };
}
