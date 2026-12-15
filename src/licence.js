// Copied from projects/eu-style-check/lib/licence.js (14 Dec 2026); only names and the limit helper changed.
// Pro licence check in the browser through Gumroad's public licence API (no API key needed, CORS `*`: checked 13 Dec 2026).
// Docs: https://gumroad.com/api#licenses (POST /v2/licenses/verify: product_id, license_key, increment_uses_count).
// fetch and storage are injected so the logic is testable.
// (Moved from Lemon Squeezy on 13 Dec 2026: Lemon Squeezy stops processing payments on 31 Mar 2027.)
//
// Gumroad has no per-device "instance": it keeps one `uses` counter per key. First use on a browser increments it;
// page loads re-verify without incrementing. Freeing a use (decrement_uses_count) needs the seller's access token, so a
// browser can't do it: "Remove from this browser" only forgets the key locally. Hence a generous activation limit.
export const GUMROAD_VERIFY = 'https://api.gumroad.com/v2/licenses/verify';
export const STORAGE_KEY = 'excalidraw-to-miro.licence';
export const OFFLINE_GRACE_DAYS = 14;
export const DEFAULT_MAX_ACTIVATIONS = 5;

export function proAvailable(config) {
  const g = config && config.gumroad;
  return !!(g && g.productId && g.checkoutUrl);
}

async function verify(fetchFn, productId, key, increment) {
  let res;
  try {
    res = await fetchFn(GUMROAD_VERIFY, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ product_id: productId, license_key: key, increment_uses_count: increment ? 'true' : 'false' }).toString(),
    });
  } catch (e) { return { network: true, error: 'Could not reach the licence server. Check your connection.' }; }
  if (res.status >= 500) return { network: true, error: 'The licence server is not answering.' };
  let data = {};
  try { data = (await res.json()) || {}; } catch { /* 4xx without JSON: treated as invalid below */ }
  return { status: res.status, data };
}

const WRONG_PRODUCT = 'This licence key is not for Excalidraw Import Pro.';
const REVOKED = 'Your licence is no longer valid (refunded, disputed or subscription ended).';

// Why a successful verify still does not grant Pro, or null if it does.
function problem(data, config) {
  const p = data && data.purchase;
  if (!data || !data.success || !p) return (data && data.message) || 'This licence key is not valid.';
  // Gumroad already scopes the key to product_id; checked again so a wrong config or a changed API can't open Pro.
  if (String(p.product_id) !== String(config.gumroad.productId)) return WRONG_PRODUCT;
  if (p.refunded || p.chargebacked || (p.disputed && !p.dispute_won)) return REVOKED;
  // A cancelled subscription stays usable until Gumroad sets subscription_ended_at at the end of the paid period.
  if (p.subscription_ended_at || p.subscription_failed_at) return REVOKED;
  return null;
}

/** First use of a key on this browser: counts one use against the activation limit. */
export async function activate(key, { config, fetchFn = globalThis.fetch, storage, now = Date.now() }) {
  key = String(key || '').trim();
  if (!proAvailable(config)) return { ok: false, error: 'Pro is not on sale yet.' };
  if (!key) return { ok: false, error: 'Paste your licence key.' };
  const r = await verify(fetchFn, config.gumroad.productId, key, true);
  if (r.network) return { ok: false, error: r.error };
  const why = problem(r.data, config);
  if (why) return { ok: false, error: why };
  const max = config.gumroad.maxActivations || DEFAULT_MAX_ACTIVATIONS;
  if (Number(r.data.uses) > max) {
    return { ok: false, error: `This licence key has reached its limit of ${max} browsers. Write to support to reset it.` };
  }
  const saved = { key, validatedAt: now, email: r.data.purchase.email || '' };
  storage && storage.setItem(STORAGE_KEY, JSON.stringify(saved));
  return { ok: true, licence: saved };
}

/** On page load: re-verifies the saved key (no use counted). Offline → still Pro for OFFLINE_GRACE_DAYS after the last check. */
export async function checkSaved({ config, fetchFn = globalThis.fetch, storage, now = Date.now() }) {
  if (!proAvailable(config) || !storage) return { pro: false };
  let saved;
  try { saved = JSON.parse(storage.getItem(STORAGE_KEY) || 'null'); } catch { saved = null; }
  if (!saved || !saved.key) return { pro: false };
  const r = await verify(fetchFn, config.gumroad.productId, saved.key, false);
  if (r.network) {
    const fresh = now - (saved.validatedAt || 0) < OFFLINE_GRACE_DAYS * 864e5;
    return fresh ? { pro: true, offline: true, licence: saved } : { pro: false, error: r.error };
  }
  const why = problem(r.data, config);
  if (!why) {
    saved.validatedAt = now;
    storage.setItem(STORAGE_KEY, JSON.stringify(saved));
    return { pro: true, licence: saved };
  }
  storage.removeItem(STORAGE_KEY);
  return { pro: false, error: why };
}

/** "Remove from this browser": forgets the key here. (Gumroad's use counter can only be lowered with the seller's token.) */
export async function deactivate({ storage }) {
  storage.removeItem(STORAGE_KEY);
  return { ok: true };
}

/** Elements one import may hold: unlimited with Pro. */
export function elementLimit(config, pro) {
  return pro ? Infinity : config.freeElementLimit;
}
