// Turn Excalidraw elements into a list of Miro Web SDK operations (pure and testable; miro-build.js runs them).
//
// Miro rules that shape this file (developers.miro.com Web SDK reference, read 14 Dec 2026):
//  - x/y of every Miro item is its centre; rotation in degrees.
//  - Connectors can't be loose or dangling: both ends must be attached to items. Unbound arrow ends get a tiny
//    invisible "anchor" shape so the arrow stays an editable connector.
//  - Connector waypoints can't be set: multi-point arrows bound to shapes become curved/elbowed connectors;
//    unbound multi-point lines and freehand strokes become SVG images (faithful, not editable).
//  - createImage accepts a base64 data URL.
import { lineSvg, freedrawSvg, dataUrl } from './svg.js';
import { hex } from './util.js';
export { hex };

export const MIRO_FONTS = { hand: 'caveat', sans: 'arial', mono: 'roboto_mono', round: 'open_sans', display: 'titan_one' };
// Excalidraw fontFamily ids: 1 Virgil, 2 Helvetica, 3 Cascadia, 4 Assistant (old), 5 Excalifont, 6 Nunito,
// 7 Lilita One, 8 Comic Shanns, 9 Liberation Sans.
const FONT_BY_ID = { 1: 'hand', 2: 'sans', 3: 'mono', 4: 'sans', 5: 'hand', 6: 'round', 7: 'display', 8: 'hand', 9: 'sans' };

const CAPS = {
  arrow: 'arrow', triangle: 'filled_triangle', triangle_outline: 'triangle', dot: 'filled_oval', circle: 'filled_oval',
  circle_outline: 'oval', diamond: 'filled_diamond', diamond_outline: 'diamond', bar: 'erd_one',
  crowfoot_one: 'erd_one', crowfoot_many: 'erd_many', crowfoot_one_or_many: 'erd_one_or_many',
};
export const cap = (h) => (h ? CAPS[h] || 'arrow' : 'none');


const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const html = (text) => String(text || '').split('\n').map((l) => `<p>${esc(l) || '&nbsp;'}</p>`).join('');
const deg = (rad) => { const d = ((rad || 0) * 180) / Math.PI; const r = Math.round(((d % 360) + 360) % 360 * 100) / 100; return r === 360 ? 0 : r; };
const op01 = (o) => Math.max(0, Math.min(1, (o == null ? 100 : o) / 100));
const borderW = (w) => ({ 0.5: 1, 1: 2, 2: 3, 4: 6 }[w] || Math.max(1, Math.min(24, Math.round((w || 1) * 1.5))));
const dash = (s) => ({ dashed: 'dashed', dotted: 'dotted' }[s] || 'normal');
const isUrl = (u) => typeof u === 'string' && /^https?:\/\//i.test(u);

function fontOf(id, keepHand) {
  const kind = FONT_BY_ID[id] || 'sans';
  return MIRO_FONTS[kind === 'hand' && !keepHand ? 'sans' : kind];
}

function linearPoints(e) {
  const pts = (e.points && e.points.length ? e.points : [[0, 0], [e.width || 0, e.height || 0]]);
  return pts.map(([px, py]) => [e.x + px, e.y + py]);
}

function bbox(e) {
  if (e.type === 'arrow' || e.type === 'line' || e.type === 'freedraw') {
    const p = linearPoints(e);
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
  }
  const w = e.width || 0, h = e.height || 0;
  return { x1: Math.min(e.x, e.x + w), y1: Math.min(e.y, e.y + h), x2: Math.max(e.x, e.x + w), y2: Math.max(e.y, e.y + h) };
}

export function sceneBounds(elements) {
  if (!elements.length) return { x1: 0, y1: 0, x2: 0, y2: 0 };
  const b = elements.map(bbox);
  return { x1: Math.min(...b.map((q) => q.x1)), y1: Math.min(...b.map((q) => q.y1)), x2: Math.max(...b.map((q) => q.x2)), y2: Math.max(...b.map((q) => q.y2)) };
}

// Elements the user "sees" (bound text is part of its container or arrow): used for the free-tier count.
export function countable(elements) {
  const ids = new Set(elements.map((e) => e.id));
  return elements.filter((e) => !(e.type === 'text' && e.containerId && ids.has(e.containerId))).length;
}

// Old files (2020-21): "draw" was the freehand line type, "strokeSharpness: round" meant rounded corners.
function normalise(e) {
  if (e.type === 'draw') e = { ...e, type: 'line' };
  if (e.roundness === undefined && e.strokeSharpness === 'round' && e.type !== 'text') e = { ...e, roundness: { type: 2 } };
  return e;
}

// Miro sticky notes only take named colours: nearest by RGB distance.
const STICKY = { gray: '#f5f6f8', light_yellow: '#fff9b1', yellow: '#f5d128', orange: '#ff9d48', light_green: '#d5f692', green: '#c9df56', dark_green: '#93d275', cyan: '#67c6c0', light_pink: '#ffcee0', pink: '#ea94bb', violet: '#be88c7', red: '#f16c7f', light_blue: '#a6ccf5', blue: '#6cd8fa', dark_blue: '#9ea9ff', black: '#000000' };
export function stickyColor(c) {
  const h = hex(c, null);
  if (!h) return 'light_yellow';
  const rgb = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
  const a = rgb(h);
  let best = 'light_yellow', d = Infinity;
  for (const [k, v] of Object.entries(STICKY)) {
    const b = rgb(v); const dist = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
    if (dist < d) { d = dist; best = k; }
  }
  return best;
}

/**
 * @param scene {elements, files}
 * @param opts {origin:{x,y} centre of the target area on the board, keepHandFont:boolean}
 * @returns {ops, groups:[[key...]], warnings:[string], stats}
 */
export function planImport(scene, opts = {}) {
  const keepHand = opts.keepHandFont !== false;
  const els = scene.elements.filter((e) => e && !e.isDeleted).map(normalise);
  const files = scene.files || {};
  const byId = new Map(els.map((e) => [e.id, e]));
  const b = sceneBounds(els);
  const origin = opts.origin || { x: 0, y: 0 };
  const ox = origin.x - (b.x1 + b.x2) / 2, oy = origin.y - (b.y1 + b.y2) / 2;
  const X = (x) => Math.round((x + ox) * 100) / 100, Y = (y) => Math.round((y + oy) * 100) / 100;

  const boundText = new Map(); // container or arrow id -> text element
  for (const e of els) if (e.type === 'text' && e.containerId && byId.has(e.containerId)) boundText.set(e.containerId, e);

  const ops = [];
  const warnings = [];
  const stats = { shapes: 0, texts: 0, connectors: 0, images: 0, frames: 0, anchors: 0, svg: 0, embeds: 0, skipped: 0 };
  const made = new Set(); // element ids that got a Miro item a connector can attach to
  const frameOf = (e) => (e.frameId && byId.has(e.frameId) ? e.frameId : undefined);

  const textStyle = (t) => ({
    color: hex(t.strokeColor), fontSize: Math.max(8, Math.round(t.fontSize || 20)), fontFamily: fontOf(t.fontFamily, keepHand),
    textAlign: ['left', 'center', 'right'].includes(t.textAlign) ? t.textAlign : 'left',
  });

  // 1. Frames first so they sit behind their content.
  for (const e of els) {
    if (e.type !== 'frame' && e.type !== 'magicframe') continue;
    ops.push({ op: 'frame', key: e.id, props: { title: e.name || (e.type === 'magicframe' ? 'AI frame' : 'Frame'), x: X(e.x + e.width / 2), y: Y(e.y + e.height / 2), width: Math.max(8, e.width), height: Math.max(8, e.height), style: { fillColor: '#ffffff' } } });
    stats.frames++; made.add(e.id);
  }

  // 2. Everything that is not a connector, in z-order.
  for (const e of els) {
    const frame = frameOf(e);
    const link = isUrl(e.link) ? e.link : undefined;
    const w = Math.max(8, Math.abs(e.width || 0)), h = Math.max(8, Math.abs(e.height || 0));
    const cx = X(e.x + (e.width || 0) / 2), cy = Y(e.y + (e.height || 0) / 2);
    if (e.type === 'rectangle' || e.type === 'ellipse' || e.type === 'diamond') {
      const shape = e.type === 'ellipse' ? 'circle' : e.type === 'diamond' ? 'rhombus' : e.roundness ? 'round_rectangle' : 'rectangle';
      const fill = hex(e.backgroundColor, null);
      const stroke = hex(e.strokeColor, null);
      const o = op01(e.opacity);
      const style = {
        fillColor: fill || '#ffffff', fillOpacity: fill ? (e.fillStyle === 'solid' ? o : Math.round(o * 0.6 * 100) / 100) : 0,
        borderColor: stroke || '#1e1e1e', borderOpacity: stroke ? o : 0, borderWidth: borderW(e.strokeWidth), borderStyle: dash(e.strokeStyle),
      };
      const props = { shape, x: cx, y: cy, width: w, height: h, rotation: deg(e.angle), style };
      const t = boundText.get(e.id);
      if (t) {
        props.content = html(t.text ?? t.originalText);
        Object.assign(style, textStyle(t));
        style.textAlignVertical = { top: 'top', bottom: 'bottom' }[t.verticalAlign] || 'middle';
      }
      if (link) props.linkedTo = link;
      ops.push({ op: 'shape', key: e.id, props, frame, groupIds: e.groupIds });
      stats.shapes++; made.add(e.id);
    } else if (e.type === 'stickynote') {
      const t = boundText.get(e.id);
      const props = { content: t ? html(t.text ?? t.originalText) : '', x: cx, y: cy, width: w, shape: Math.abs(w - h) < 2 ? 'square' : 'rectangle', style: { fillColor: stickyColor(e.backgroundColor), textAlign: 'center', textAlignVertical: 'middle' } };
      ops.push({ op: 'sticky', key: e.id, props, frame, groupIds: e.groupIds });
      stats.stickies = (stats.stickies || 0) + 1; made.add(e.id);
    } else if (e.type === 'text') {
      if (e.containerId && byId.has(e.containerId)) continue; // carried by its container or arrow
      const props = { content: html(e.text ?? e.originalText), x: cx, y: cy, width: Math.max(8, Math.ceil(w * 1.05)), rotation: deg(e.angle), style: textStyle(e) };
      if (link) props.linkedTo = link;
      ops.push({ op: 'text', key: e.id, props, frame, groupIds: e.groupIds });
      stats.texts++; made.add(e.id);
    } else if (e.type === 'image') {
      const f = files[e.fileId];
      if (f && typeof f.dataURL === 'string' && f.dataURL.startsWith('data:image/')) {
        ops.push({ op: 'image', key: e.id, props: { url: f.dataURL, x: cx, y: cy, width: w, rotation: deg(e.angle) }, frame, groupIds: e.groupIds });
        stats.images++; made.add(e.id);
      } else {
        ops.push({ op: 'shape', key: e.id, props: { shape: 'rectangle', x: cx, y: cy, width: w, height: h, content: '<p>Image not stored in the file</p>', style: { borderStyle: 'dashed', fillOpacity: 0, color: '#868e96', fontSize: 14 } }, frame, groupIds: e.groupIds });
        stats.shapes++; made.add(e.id);
        warnings.push('An image was missing from the file (Excalidraw keeps images in "files"); a placeholder was drawn.');
      }
    } else if (e.type === 'embeddable' || e.type === 'iframe') {
      const url = isUrl(e.link) ? e.link : null;
      if (url) {
        ops.push({ op: 'embed', key: e.id, props: { url, x: cx, y: cy, width: w, height: h, mode: 'inline' }, fallback: { shape: 'rectangle', x: cx, y: cy, width: w, height: h, content: html(url), linkedTo: url }, frame, groupIds: e.groupIds });
        stats.embeds++;
      } else {
        stats.skipped++; warnings.push('An embedded web page without a URL was skipped.');
      }
      made.add(e.id);
    } else if (e.type === 'freedraw') {
      const s = freedrawSvg(e);
      ops.push({ op: 'image', key: e.id, props: { url: dataUrl(s.svg), x: X(s.cx), y: Y(s.cy), width: s.width, rotation: deg(e.angle) }, frame, groupIds: e.groupIds, svg: true });
      stats.svg++; made.add(e.id);
    } else if (e.type === 'arrow' || e.type === 'line') {
      // handled in pass 3
    } else if (e.type !== 'frame' && e.type !== 'magicframe' && e.type !== 'selection') {
      stats.skipped++; warnings.push(`Unsupported element type "${e.type}" skipped.`);
    }
  }

  // 3. Arrows and lines.
  let anchorN = 0;
  const anchor = (x, y, frame) => {
    const key = `anchor:${anchorN++}`;
    ops.push({ op: 'shape', key, anchor: true, frame, props: { shape: 'circle', x: X(x), y: Y(y), width: 8, height: 8, style: { fillColor: '#ffffff', fillOpacity: 0, borderOpacity: 0, borderWidth: 1 } } });
    stats.anchors++;
    return key;
  };
  const end = (binding, point, frame) => {
    const target = binding && byId.get(binding.elementId);
    if (target && made.has(target.id) && target.type !== 'embeddable' && target.type !== 'iframe') {
      const tb = bbox(target);
      const tw = tb.x2 - tb.x1 || 1, th = tb.y2 - tb.y1 || 1;
      const clamp = (v) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;
      let pos;
      if (Array.isArray(binding.fixedPoint)) pos = { x: clamp(binding.fixedPoint[0]), y: clamp(binding.fixedPoint[1]) };
      else pos = { x: clamp((point[0] - tb.x1) / tw), y: clamp((point[1] - tb.y1) / th) };
      return { key: target.id, position: pos };
    }
    return { key: anchor(point[0], point[1], frame), position: { x: 0.5, y: 0.5 } };
  };

  for (const e of els) {
    if (e.type !== 'arrow' && e.type !== 'line') continue;
    const pts = linearPoints(e);
    const frame = frameOf(e);
    const bound = !!(e.startBinding || e.endBinding);
    const first = pts[0], last = pts[pts.length - 1];
    const closed = pts.length > 2 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1;
    if ((pts.length > 2 && !bound && !e.elbowed) || closed || e.polygon) {
      const s = lineSvg(e);
      ops.push({ op: 'image', key: e.id, props: { url: dataUrl(s.svg), x: X(s.cx), y: Y(s.cy), width: s.width, rotation: 0 }, frame, groupIds: e.groupIds, svg: true });
      stats.svg++;
      const t = boundText.get(e.id);
      if (t) {
        ops.push({ op: 'text', key: t.id, props: { content: html(t.text), x: X(t.x + t.width / 2), y: Y(t.y + t.height / 2), width: Math.max(8, Math.ceil(t.width * 1.05)), style: textStyle(t) }, frame });
        stats.texts++;
      }
      continue;
    }
    const start = end(e.startBinding, first, frame);
    const stop = end(e.endBinding, last, frame);
    const stroke = hex(e.strokeColor);
    const props = {
      shape: e.elbowed ? 'elbowed' : pts.length > 2 ? 'curved' : 'straight',
      style: {
        strokeColor: stroke || '#1e1e1e', strokeWidth: borderW(e.strokeWidth), strokeStyle: dash(e.strokeStyle),
        startStrokeCap: e.type === 'arrow' ? cap(e.startArrowhead) : 'none', endStrokeCap: e.type === 'arrow' ? cap(e.endArrowhead) : 'none',
      },
    };
    const t = boundText.get(e.id);
    if (t) props.captions = [{ content: esc(t.text ?? t.originalText ?? '').replace(/\n/g, ' '), position: 0.5 }];
    ops.push({ op: 'connector', key: e.id, start, end: stop, props, frame });
    stats.connectors++;
  }

  // Groups (outermost Excalidraw group); Miro can't group connectors.
  const groupMap = new Map();
  for (const o of ops) {
    if (o.op === 'connector' || o.anchor || !o.groupIds || !o.groupIds.length) continue;
    const g = o.groupIds[o.groupIds.length - 1];
    if (!groupMap.has(g)) groupMap.set(g, []);
    groupMap.get(g).push(o.key);
  }
  const groups = [...groupMap.values()].filter((k) => k.length > 1);

  return { ops, groups, warnings: [...new Set(warnings)], stats };
}
