// Anonymous usage totals with Abacus (abacus.jasoncameron.dev: free, no account, public counters).
// One GET per event to /hit/<namespace>/<event>; the URL holds only the event name: no file content, file name, board,
// user, id or cookie. Fire-and-forget: never awaited, errors swallowed, so a blocked or dead endpoint changes nothing.
// Do Not Track: we still count, because a hit carries no identifier and no data about the visitor (just +1 on a total);
// referrerPolicy no-referrer keeps even the page URL out of the request.
export const COUNTER_NS = 'arvtekearn-e2m';
export const COUNTER_BASE = `https://abacus.jasoncameron.dev/hit/${COUNTER_NS}/`;
export const EVENTS = ['landing_visit', 'install_click', 'panel_open', 'import_done', 'import_over_limit'];

export function counterUrl(event) {
  return EVENTS.includes(event) ? COUNTER_BASE + event : null;
}

export function count(event, fetchImpl = globalThis.fetch) {
  const url = counterUrl(event);
  if (!url || typeof fetchImpl !== 'function') return false;
  try {
    const p = fetchImpl(url, { method: 'GET', mode: 'no-cors', credentials: 'omit', cache: 'no-store', keepalive: true, referrerPolicy: 'no-referrer' });
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch { /* never let counting break the app */ }
  return true;
}
