// SVG for what Miro can't build natively: freehand strokes and unbound multi-point lines/polygons.
// Returns { svg, cx, cy, width } in scene coordinates (centre of the drawn box).
import { hex } from './util.js';

const PAD = 4;
const n = (v) => Math.round(v * 100) / 100;

function box(pts, sw) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x1 = Math.min(...xs) - sw - PAD, y1 = Math.min(...ys) - sw - PAD;
  const x2 = Math.max(...xs) + sw + PAD, y2 = Math.max(...ys) + sw + PAD;
  return { x1, y1, w: Math.max(8, x2 - x1), h: Math.max(8, y2 - y1) };
}

function wrap(b, body) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${n(b.w)}" height="${n(b.h)}" viewBox="0 0 ${n(b.w)} ${n(b.h)}">${body}</svg>`;
  return { svg, cx: b.x1 + b.w / 2, cy: b.y1 + b.h / 2, width: n(b.w) };
}

const dashAttr = (s, w) => (s === 'dashed' ? ` stroke-dasharray="${n(w * 4)} ${n(w * 3)}"` : s === 'dotted' ? ` stroke-dasharray="${n(w)} ${n(w * 2)}"` : '');

export function freedrawSvg(e) {
  const pts = (e.points || [[0, 0]]).map(([x, y]) => [e.x + x, e.y + y]);
  const sw = Math.max(1, (e.strokeWidth || 1) * 2);
  const b = box(pts, sw);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${n(p[0] - b.x1)} ${n(p[1] - b.y1)}`).join(' ') + (pts.length === 1 ? ' l0.01 0' : '');
  const color = hex(e.strokeColor) || '#1e1e1e';
  const op = (e.opacity == null ? 100 : e.opacity) / 100;
  return wrap(b, `<path d="${d}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`);
}

function head(tip, from, color, sw, kind) {
  if (!kind) return '';
  const ang = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
  const len = 8 + sw * 3, spread = Math.PI / 7;
  const a = [tip[0] - len * Math.cos(ang - spread), tip[1] - len * Math.sin(ang - spread)];
  const c = [tip[0] - len * Math.cos(ang + spread), tip[1] - len * Math.sin(ang + spread)];
  if (kind === 'triangle' || kind === 'triangle_outline') {
    return `<path d="M${n(a[0])} ${n(a[1])} L${n(tip[0])} ${n(tip[1])} L${n(c[0])} ${n(c[1])} Z" fill="${kind === 'triangle' ? color : 'none'}" stroke="${color}" stroke-width="${sw}"/>`;
  }
  if (kind === 'dot' || kind === 'circle' || kind === 'circle_outline') {
    return `<circle cx="${n(tip[0])}" cy="${n(tip[1])}" r="${n(3 + sw)}" fill="${kind === 'circle_outline' ? 'none' : color}" stroke="${color}" stroke-width="${sw}"/>`;
  }
  return `<path d="M${n(a[0])} ${n(a[1])} L${n(tip[0])} ${n(tip[1])} L${n(c[0])} ${n(c[1])}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round"/>`;
}

export function lineSvg(e) {
  const pts = (e.points || [[0, 0], [e.width || 0, e.height || 0]]).map(([x, y]) => [e.x + x, e.y + y]);
  const sw = Math.max(1, e.strokeWidth || 1);
  const b = box(pts, sw + 10);
  const rel = pts.map((p) => [p[0] - b.x1, p[1] - b.y1]);
  const color = hex(e.strokeColor) || '#1e1e1e';
  const fill = hex(e.backgroundColor, null);
  const first = rel[0], last = rel[rel.length - 1];
  const closed = rel.length > 2 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1;
  let d;
  if (e.roundness && rel.length > 2) {
    // Smooth through the points (Catmull-Rom to cubic Bézier), close to Excalidraw's curved lines.
    d = `M${n(rel[0][0])} ${n(rel[0][1])}`;
    for (let i = 0; i < rel.length - 1; i++) {
      const p0 = rel[i - 1] || rel[i], p1 = rel[i], p2 = rel[i + 1], p3 = rel[i + 2] || p2;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(p2[0])} ${n(p2[1])}`;
    }
  } else {
    d = rel.map((p, i) => `${i ? 'L' : 'M'}${n(p[0])} ${n(p[1])}`).join(' ');
  }
  if (closed) d += ' Z';
  const op = (e.opacity == null ? 100 : e.opacity) / 100;
  let body = `<path d="${d}" fill="${closed && fill ? fill : 'none'}" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dashAttr(e.strokeStyle, sw)}/>`;
  if (e.type === 'arrow' && rel.length > 1) {
    body += head(last, rel[rel.length - 2], color, sw, e.endArrowhead);
    body += head(first, rel[1], color, sw, e.startArrowhead);
  }
  return wrap(b, `<g opacity="${op}">${body}</g>`);
}

export function dataUrl(svg) {
  const b64 = typeof Buffer !== 'undefined' ? Buffer.from(svg, 'utf8').toString('base64') : btoa(unescape(encodeURIComponent(svg)));
  return `data:image/svg+xml;base64,${b64}`;
}
