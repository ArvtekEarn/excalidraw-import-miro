// Read an Excalidraw scene from the file the user drops:
//   - .excalidraw / .json (excalidraw.com "Save to disk", VS Code extension, most exports)
//   - Obsidian Excalidraw plugin .excalidraw.md / .md (```json or ```compressed-json block, LZ-string base64)
// Returns { elements, files, source } with deleted elements dropped. Pure: no DOM, no network.
import LZString from './vendor/lz-string.js';

export class SceneError extends Error {}

const KNOWN = new Set(['rectangle', 'ellipse', 'diamond', 'text', 'arrow', 'line', 'freedraw', 'image', 'frame',
  'magicframe', 'embeddable', 'iframe', 'stickynote', 'draw']);

function fromJson(text, source) {
  let data;
  try { data = JSON.parse(text); } catch { throw new SceneError('This file is not valid Excalidraw JSON.'); }
  if (!data || typeof data !== 'object') throw new SceneError('This file is not an Excalidraw drawing.');
  if (data.type === 'excalidrawlib') {
    // A library: lay the items out side by side so each one is importable.
    const items = data.libraryItems || (data.library || []).map((els) => ({ elements: els }));
    const elements = [];
    let dx = 0;
    for (const it of items) {
      const els = (it.elements || []).filter((e) => !e.isDeleted);
      if (!els.length) continue;
      const minX = Math.min(...els.map((e) => e.x)), maxX = Math.max(...els.map((e) => e.x + Math.abs(e.width || 0)));
      for (const e of els) elements.push({ ...e, x: e.x - minX + dx });
      dx += maxX - minX + 80;
    }
    return { elements, files: {}, source: 'library' };
  }
  if (!Array.isArray(data.elements)) throw new SceneError('No drawing found in this file (no "elements" list).');
  return { elements: data.elements.filter((e) => e && !e.isDeleted), files: data.files || {}, source };
}

export function parseScene(text, filename = '') {
  if (typeof text !== 'string') text = new TextDecoder().decode(text);
  const t = text.replace(/^﻿/, '');
  const trimmed = t.trimStart();
  if (trimmed.startsWith('{')) return fromJson(trimmed, 'excalidraw');
  // Obsidian markdown file.
  const comp = t.match(/```compressed-json\s*\n([\s\S]*?)\n```/);
  if (comp) {
    const json = LZString.decompressFromBase64(comp[1].replace(/\s+/g, ''));
    if (!json) throw new SceneError('The compressed drawing in this Obsidian file could not be read.');
    return { ...fromJson(json, 'obsidian'), source: 'obsidian' };
  }
  const plain = t.match(/```json\s*\n([\s\S]*?)\n```/);
  if (plain && /"elements"/.test(plain[1])) return { ...fromJson(plain[1], 'obsidian'), source: 'obsidian' };
  if (/excalidraw-plugin/.test(t)) throw new SceneError('This Obsidian note has no drawing data yet (open it once in Obsidian, then try again).');
  throw new SceneError(`${filename || 'This file'} is not an Excalidraw drawing (.excalidraw, .excalidraw.md or .excalidrawlib).`);
}

export function summarize(scene) {
  const byType = {};
  for (const e of scene.elements) byType[e.type] = (byType[e.type] || 0) + 1;
  const unknown = Object.keys(byType).filter((k) => !KNOWN.has(k));
  return { total: scene.elements.length, byType, unknown };
}
