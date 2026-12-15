// Landing page (index.html): install button + in-browser preview of a dropped file. No Miro SDK here.
import { previewReport, planSvg, svgDataUrl } from './preview.js';
import { INSTALL_URL } from './config.js';
import { count } from './counter.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function installState(url) {
  const ready = typeof url === 'string' && /^https:\/\//.test(url);
  return { ready, href: ready ? url : '#install-soon', note: ready ? null : 'Install link coming this week.' };
}

export function reportHtml(r) {
  if (!r.ok) return `<p class="err">${esc(r.error)}</p>`;
  const stat = (v, label) => (v ? `<div class="stat"><b>${v}</b><span>${label}</span></div>` : '');
  const fit = r.fitsFree
    ? `<p class="ok">✓ ${r.elements} elements: fits the free version (up to ${r.limit} per import).</p>`
    : `<p class="warn">${r.elements} elements: more than the free ${r.limit}. ${r.proAvailable ? 'Pro imports any size.' : 'Pro (any size) is coming; until then, import it in parts (one frame at a time).'}</p>`;
  const warn = r.warnings.length ? `<p><b>Worth knowing:</b></p><ul class="list warn">${r.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : '';
  const pics = r.pictures ? `<p class="small">${r.pictures} freehand stroke(s) or free-form line(s) will come in as pictures (Miro connectors can't follow a free path).</p>` : '';
  return `<p><b>${esc(r.filename || 'Your file')}</b>${r.source === 'obsidian' ? ' (Obsidian note)' : ''}</p>${fit}
    <div class="grid">${stat(r.shapes, 'shapes')}${stat(r.connectors, 'connectors')}${stat(r.frames, 'frames')}${stat(r.texts, 'texts')}${stat(r.images, 'images')}${stat(r.stickies, 'sticky notes')}${stat(r.embeds, 'embeds')}${stat(r.pictures, 'pictures')}${stat(r.groups, 'groups')}</div>
    ${pics}${warn}<p class="small">Rough sketch of the result in Miro:</p><img id="previewImg" alt="Sketch of the imported items">`;
}

function show(text, name) {
  const r = previewReport(text, name);
  $('report').innerHTML = reportHtml(r);
  if (r.ok) $('previewImg').src = svgDataUrl(planSvg(r.plan));
}

async function loadFile(f) {
  if (f.size > 30 * 1024 * 1024) { $('report').innerHTML = '<p class="err">This file is over 30 MB; try one frame at a time.</p>'; return; }
  show(await f.text(), f.name);
}

function wire() {
  const st = installState(INSTALL_URL);
  const btn = $('install');
  btn.href = st.href;
  if (!st.ready) btn.addEventListener('click', (e) => { e.preventDefault(); $('installNote').textContent = st.note; });
  else btn.addEventListener('click', () => count('install_click'));
  const drop = $('drop'), input = $('file');
  drop.addEventListener('click', (e) => { if (e.target.id !== 'trySample') input.click(); });
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  input.addEventListener('change', () => input.files[0] && loadFile(input.files[0]));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) loadFile(f); });
  $('trySample').addEventListener('click', async () => show(await (await fetch('demo.excalidraw')).text(), 'demo.excalidraw'));
}

if (typeof document !== 'undefined') { wire(); count('landing_visit'); }
