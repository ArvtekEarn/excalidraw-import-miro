// Landing-page preview (no Miro SDK): what a file would become, plus two SVG renders used for the before/after pictures.
//  - previewReport(text, filename): counts, free-limit fit, warnings, or a readable error. Pure.
//  - sceneSvg(scene): the drawing as Excalidraw shows it (approximate, hand-drawn look).
//  - planSvg(plan): the planned Miro items (frames, shapes, text, connectors, images) drawn flat, Miro-style.
// Both SVGs escape every text and only embed data:image/ URLs; the page shows them through <img>, so nothing runs.
import { parseScene, SceneError } from './excalidraw.js';
import { planImport, countable } from './plan.js';
import { lineSvg, freedrawSvg } from './svg.js';
import { hex } from './util.js';
import { CONFIG } from './config.js';
import { elementLimit, proAvailable } from './licence.js';

const n = (v) => Math.round(v * 10) / 10;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unhtml = (h) => String(h || '').split(/<\/p>/).map((l) => l.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')).filter((l, i, a) => i < a.length - 1 || l);
const isImg = (u) => typeof u === 'string' && /^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(u);

export function previewReport(text, filename = '', config = CONFIG) {
  let scene;
  try {
    scene = parseScene(text, filename);
  } catch (err) {
    return { ok: false, error: err instanceof SceneError ? err.message : 'Could not read this file.' };
  }
  const plan = planImport(scene, { origin: { x: 0, y: 0 } });
  const s = plan.stats;
  const count = countable(scene.elements);
  const limit = elementLimit(config, false);
  return {
    ok: true, scene, plan, filename, source: scene.source, elements: count,
    shapes: s.shapes, texts: s.texts, connectors: s.connectors, frames: s.frames, images: s.images,
    stickies: s.stickies || 0, embeds: s.embeds, pictures: s.svg, skipped: s.skipped,
    groups: plan.groups.length, warnings: plan.warnings, limit, fitsFree: count <= limit, proAvailable: proAvailable(config),
  };
}

function textBlock(lines, x, y, size, color, family, anchor = 'middle', valign = 'middle') {
  const lh = size * 1.25;
  const top = valign === 'top' ? y + size : valign === 'bottom' ? y - (lines.length - 1) * lh : y - ((lines.length - 1) * lh) / 2 + size * 0.35;
  return `<text x="${n(x)}" y="${n(top)}" font-size="${n(size)}" fill="${color}" font-family="${family}" text-anchor="${anchor}">${lines
    .map((l, i) => `<tspan x="${n(x)}" dy="${i ? n(lh) : 0}">${esc(l) || ' '}</tspan>`).join('')}</text>`;
}

function wrapSvg(b, body, bg) {
  const pad = 24, w = b.x2 - b.x1 + pad * 2, h = b.y2 - b.y1 + pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(b.x1 - pad)} ${n(b.y1 - pad)} ${n(w)} ${n(h)}" width="${n(w)}" height="${n(h)}">`
    + `<rect x="${n(b.x1 - pad)}" y="${n(b.y1 - pad)}" width="${n(w)}" height="${n(h)}" fill="${bg}"/>${body}</svg>`;
}

const nest = (s, x, y) => s.svg.replace('<svg ', `<svg x="${n(x)}" y="${n(y)}" `);
const HAND = "'Comic Sans MS','Segoe Print','Bradley Hand',cursive";
const SANS = 'Arial,Helvetica,sans-serif';

/** The drawing roughly as Excalidraw shows it. */
export function sceneSvg(scene) {
  const els = scene.elements.filter((e) => e && !e.isDeleted);
  const files = scene.files || {};
  const byId = new Map(els.map((e) => [e.id, e]));
  const out = [];
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const grow = (a, b, c, d) => { x1 = Math.min(x1, a); y1 = Math.min(y1, b); x2 = Math.max(x2, c); y2 = Math.max(y2, d); };
  for (const e of els) {
    const w = e.width || 0, h = e.height || 0;
    const stroke = hex(e.strokeColor) || '#1e1e1e', fill = hex(e.backgroundColor, null);
    const sw = Math.max(1, e.strokeWidth || 1);
    const dash = e.strokeStyle === 'dashed' ? ' stroke-dasharray="8 6"' : e.strokeStyle === 'dotted' ? ' stroke-dasharray="2 5"' : '';
    const op = (e.opacity == null ? 100 : e.opacity) / 100;
    const rot = e.angle ? ` transform="rotate(${n((e.angle * 180) / Math.PI)} ${n(e.x + w / 2)} ${n(e.y + h / 2)})"` : '';
    const paint = `fill="${fill || 'none'}" fill-opacity="${fill && e.fillStyle !== 'solid' ? 0.55 : 1}" stroke="${stroke}" stroke-width="${sw}"${dash} opacity="${op}"${rot}`;
    if (e.type === 'rectangle' || e.type === 'stickynote') {
      out.push(`<rect x="${n(e.x)}" y="${n(e.y)}" width="${n(w)}" height="${n(h)}" rx="${e.roundness ? 14 : 0}" ${paint}/>`);
    } else if (e.type === 'ellipse') {
      out.push(`<ellipse cx="${n(e.x + w / 2)}" cy="${n(e.y + h / 2)}" rx="${n(w / 2)}" ry="${n(h / 2)}" ${paint}/>`);
    } else if (e.type === 'diamond') {
      out.push(`<path d="M${n(e.x + w / 2)} ${n(e.y)} L${n(e.x + w)} ${n(e.y + h / 2)} L${n(e.x + w / 2)} ${n(e.y + h)} L${n(e.x)} ${n(e.y + h / 2)} Z" ${paint}/>`);
    } else if (e.type === 'frame' || e.type === 'magicframe') {
      out.push(`<rect x="${n(e.x)}" y="${n(e.y)}" width="${n(w)}" height="${n(h)}" rx="8" fill="none" stroke="#bbb"/>`);
      out.push(textBlock([e.name || 'Frame'], e.x, e.y - 8, 14, '#888', SANS, 'start', 'bottom'));
      grow(e.x, e.y - 24, e.x + w, e.y + h); continue;
    } else if (e.type === 'text') {
      const size = e.fontSize || 20;
      const lines = String(e.text ?? e.originalText ?? '').split('\n');
      const c = e.containerId && byId.get(e.containerId);
      const anchor = e.textAlign === 'center' || c ? 'middle' : e.textAlign === 'right' ? 'end' : 'start';
      const ax = anchor === 'middle' ? e.x + w / 2 : anchor === 'end' ? e.x + w : e.x;
      const bg = c && (c.type === 'arrow' || c.type === 'line') ? `<rect x="${n(e.x - 4)}" y="${n(e.y - 2)}" width="${n(w + 8)}" height="${n(h + 4)}" fill="#ffffff"/>` : '';
      out.push(`<g opacity="${op}"${rot}>${bg}${textBlock(lines, ax, e.y, size, stroke, HAND, anchor, 'top')}</g>`);
    } else if (e.type === 'arrow' || e.type === 'line') {
      const s = lineSvg(e); out.push(nest(s, s.cx - s.width / 2, s.cy - Number(s.svg.match(/height="([\d.]+)"/)[1]) / 2));
      grow(s.cx - s.width / 2, s.cy - 20, s.cx + s.width / 2, s.cy + 20);
    } else if (e.type === 'freedraw') {
      const s = freedrawSvg(e); out.push(nest(s, s.cx - s.width / 2, s.cy - Number(s.svg.match(/height="([\d.]+)"/)[1]) / 2));
    } else if (e.type === 'image') {
      const f = files[e.fileId];
      if (f && isImg(f.dataURL)) out.push(`<image x="${n(e.x)}" y="${n(e.y)}" width="${n(w)}" height="${n(h)}" href="${f.dataURL}"${rot}/>`);
      else out.push(`<rect x="${n(e.x)}" y="${n(e.y)}" width="${n(w)}" height="${n(h)}" fill="#f1f3f5" stroke="#adb5bd" stroke-dasharray="4 4"/>`);
    } else if (e.type === 'embeddable' || e.type === 'iframe') {
      out.push(`<rect x="${n(e.x)}" y="${n(e.y)}" width="${n(w)}" height="${n(h)}" fill="#f8f9fa" stroke="${stroke}"/>`);
      out.push(textBlock([String(e.link || 'web page').slice(0, 40)], e.x + w / 2, e.y + h / 2, 14, '#495057', SANS));
    } else continue;
    if (e.type === 'arrow' || e.type === 'line' || e.type === 'freedraw') {
      const xs = (e.points || [[0, 0]]).map((p) => e.x + p[0]), ys = (e.points || [[0, 0]]).map((p) => e.y + p[1]);
      grow(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
    } else grow(Math.min(e.x, e.x + w), Math.min(e.y, e.y + h), Math.max(e.x, e.x + w), Math.max(e.y, e.y + h));
  }
  if (!Number.isFinite(x1)) { x1 = y1 = 0; x2 = y2 = 100; }
  return wrapSvg({ x1, y1, x2, y2 }, out.join(''), '#ffffff');
}

/** The planned Miro items, drawn flat (what lands on the board). */
export function planSvg(plan) {
  const boxes = new Map(); // key -> {cx, cy, w, h}
  const out = [];
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const grow = (b) => { x1 = Math.min(x1, b.cx - b.w / 2); y1 = Math.min(y1, b.cy - b.h / 2); x2 = Math.max(x2, b.cx + b.w / 2); y2 = Math.max(y2, b.cy + b.h / 2); };
  const font = (f) => (f === 'caveat' ? "Caveat,'Comic Sans MS',cursive" : f === 'roboto_mono' ? 'monospace' : SANS);
  for (const o of plan.ops) {
    if (o.op === 'connector') continue;
    const p = o.props;
    const st = p.style || {};
    const w = p.width || 8;
    let h = p.height;
    if (o.op === 'image') {
      const m = /^data:image\/svg\+xml;base64,(.+)$/.exec(p.url || '');
      if (m) {
        const svg = typeof atob === 'function' ? atob(m[1]) : Buffer.from(m[1], 'base64').toString('binary');
        const hw = /width="([\d.]+)" height="([\d.]+)"/.exec(svg);
        h = hw ? (w * Number(hw[2])) / Number(hw[1]) : w;
      } else h = w;
    }
    if (o.op === 'text') h = (unhtml(p.content).length || 1) * (st.fontSize || 20) * 1.3;
    if (o.op === 'sticky') h = p.shape === 'square' ? w : w * 0.6;
    h = h || 8;
    const b = { cx: p.x, cy: p.y, w, h };
    boxes.set(o.key, b);
    if (o.anchor) continue;
    grow(o.op === 'frame' ? { ...b, h: h + 48, cy: b.cy - 12 } : b);
    const rx = b.cx - w / 2, ry = b.cy - h / 2;
    const rot = p.rotation ? ` transform="rotate(${n(p.rotation)} ${n(b.cx)} ${n(b.cy)})"` : '';
    if (o.op === 'frame') {
      out.push(`<rect x="${n(rx)}" y="${n(ry)}" width="${n(w)}" height="${n(h)}" fill="#ffffff" stroke="#c3c3d0" stroke-width="1.5"/>`);
      out.push(textBlock([p.title || 'Frame'], rx, ry - 10, 15, '#555', SANS, 'start', 'bottom'));
    } else if (o.op === 'shape') {
      const fill = `fill="${st.fillColor || '#ffffff'}" fill-opacity="${st.fillOpacity ?? 1}" stroke="${st.borderColor || '#1a1a1a'}" stroke-opacity="${st.borderOpacity ?? 1}" stroke-width="${n((st.borderWidth || 2) * 0.7)}"${st.borderStyle === 'dashed' ? ' stroke-dasharray="8 5"' : st.borderStyle === 'dotted' ? ' stroke-dasharray="2 4"' : ''}`;
      if (p.shape === 'circle') out.push(`<ellipse cx="${n(b.cx)}" cy="${n(b.cy)}" rx="${n(w / 2)}" ry="${n(h / 2)}" ${fill}${rot}/>`);
      else if (p.shape === 'rhombus') out.push(`<path d="M${n(b.cx)} ${n(ry)} L${n(rx + w)} ${n(b.cy)} L${n(b.cx)} ${n(ry + h)} L${n(rx)} ${n(b.cy)} Z" ${fill}${rot}/>`);
      else out.push(`<rect x="${n(rx)}" y="${n(ry)}" width="${n(w)}" height="${n(h)}" rx="${p.shape === 'round_rectangle' ? 12 : 0}" ${fill}${rot}/>`);
      if (p.content) out.push(`<g${rot}>${textBlock(unhtml(p.content), b.cx, b.cy, st.fontSize || 14, st.color || '#1a1a1a', font(st.fontFamily))}</g>`);
    } else if (o.op === 'sticky') {
      out.push(`<rect x="${n(rx)}" y="${n(ry)}" width="${n(w)}" height="${n(h)}" fill="#fff6b6" stroke="#e8d97a"/>`);
      out.push(textBlock(unhtml(p.content), b.cx, b.cy, 16, '#1a1a1a', SANS));
    } else if (o.op === 'text') {
      const a = st.textAlign === 'center' ? 'middle' : st.textAlign === 'right' ? 'end' : 'start';
      const ax = a === 'middle' ? b.cx : a === 'end' ? rx + w : rx;
      out.push(`<g${rot}>${textBlock(unhtml(p.content), ax, b.cy, st.fontSize || 20, st.color || '#1a1a1a', font(st.fontFamily), a)}</g>`);
    } else if (o.op === 'image') {
      if (isImg(p.url)) out.push(`<image x="${n(rx)}" y="${n(ry)}" width="${n(w)}" height="${n(h)}" href="${p.url}"${rot}/>`);
    } else if (o.op === 'embed') {
      out.push(`<rect x="${n(rx)}" y="${n(ry)}" width="${n(w)}" height="${n(h)}" fill="#f4f4f8" stroke="#c3c3d0"/>`);
      out.push(textBlock(['Embed', String(p.url).slice(0, 40)], b.cx, b.cy, 14, '#555', SANS));
    }
  }
  const at = (end) => { const b = boxes.get(end.key); return b ? [b.cx - b.w / 2 + b.w * end.position.x, b.cy - b.h / 2 + b.h * end.position.y] : null; };
  out.push('<defs><marker id="m" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#1a1a1a"/></marker></defs>');
  for (const o of plan.ops) {
    if (o.op !== 'connector') continue;
    const a = at(o.start), z = at(o.end);
    if (!a || !z) continue;
    const st = o.props.style;
    let d = `M${n(a[0])} ${n(a[1])} L${n(z[0])} ${n(z[1])}`;
    if (o.props.shape === 'elbowed') { const mx = (a[0] + z[0]) / 2; d = `M${n(a[0])} ${n(a[1])} H${n(mx)} V${n(z[1])} H${n(z[0])}`; }
    if (o.props.shape === 'curved') d = `M${n(a[0])} ${n(a[1])} Q${n((a[0] + z[0]) / 2)} ${n(Math.min(a[1], z[1]) - 40)} ${n(z[0])} ${n(z[1])}`;
    const mk = (c) => c && c !== 'none';
    out.push(`<path d="${d}" fill="none" stroke="${st.strokeColor}" stroke-width="${n(st.strokeWidth * 0.7)}"${st.strokeStyle === 'dashed' ? ' stroke-dasharray="8 5"' : ''}${mk(st.startStrokeCap) ? ' marker-start="url(#m)"' : ''}${mk(st.endStrokeCap) ? ' marker-end="url(#m)"' : ''}/>`);
    for (const c of o.props.captions || []) {
      const cx = (a[0] + z[0]) / 2, cy = (a[1] + z[1]) / 2;
      out.push(`<rect x="${n(cx - 24)}" y="${n(cy - 11)}" width="48" height="22" fill="#fff"/>`);
      out.push(textBlock(unhtml(`<p>${c.content}</p>`), cx, cy, 14, '#1a1a1a', SANS));
    }
  }
  if (!Number.isFinite(x1)) { x1 = y1 = 0; x2 = y2 = 100; }
  return wrapSvg({ x1, y1, x2, y2 }, out.join(''), '#f2f2f2');
}

export function svgDataUrl(svg) {
  const b64 = typeof Buffer !== 'undefined' ? Buffer.from(svg, 'utf8').toString('base64') : btoa(unescape(encodeURIComponent(svg)));
  return `data:image/svg+xml;base64,${b64}`;
}
