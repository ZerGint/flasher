// Visits and successful installations are counted by GoatCounter: no cookies, no script of theirs on the page.
// The counter is never allowed to get in the way: whatever goes wrong here, the page works as without it.
const SITE = 'https://zergint.goatcounter.com';
const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

export const VISITS = '/flasher';
export const FLASHES = 'flash';

export function countUrl(values) {
  return `${SITE}/count?${new URLSearchParams({ ...values, rnd: Math.random().toString(36).slice(2, 7) })}`;
}

function send(values) {
  if (isLocal) return; // the developer's own copy of the page
  try { navigator.sendBeacon(countUrl(values)); } catch { /* blocked: not counted */ }
}

export function countVisit() {
  send({ p: location.pathname.replace(/\/(index\.html)?$/, ''), t: document.title, r: document.referrer });
}

export function flashPath(board, version, language, mode) {
  return [FLASHES, board, version, language, mode].join('/');
}

// ns: every installation counts, also the second one by the same visitor
export function countFlash(board, version, language, mode) {
  send({ p: FLASHES, t: 'All installations', e: 'true', ns: 'true' });
  send({ p: flashPath(board, version, language, mode), e: 'true', ns: 'true' });
}

// The Bluetooth module is listed on its own and is not part of the total.
export function countModuleFlash(version) {
  send({ p: `bluetooth-module/${version}`, e: 'true', ns: 'true' });
}

// The number as GoatCounter formats it, or null. A page that has no visits yet is answered with 404 and "0".
export async function readCount(path, fetcher = fetch) {
  try {
    const response = await fetcher(`${SITE}/counter/${encodeURIComponent(path)}.json`, { signal: AbortSignal.timeout(8000) });
    if (!response.ok && response.status !== 404) return null;
    const { count } = await response.json();
    return typeof count === 'string' && /^\d/.test(count) ? count : null;
  } catch {
    return null;
  }
}
