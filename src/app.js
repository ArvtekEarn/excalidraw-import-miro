// Panel UI (app.html). Runs inside Miro; everything is local to the browser.
import { parseScene, summarize, SceneError } from './excalidraw.js';
import { planImport, countable } from './plan.js';
import { buildOnBoard } from './miro-build.js';
import { CONFIG } from './config.js';
import { count } from './counter.js';
import { proAvailable, activate, checkSaved, elementLimit } from './licence.js';

const $ = (id) => document.getElementById(id);
let scene = null;
let pro = false;

const LABELS = { rectangle: 'rectangles', ellipse: 'ellipses', diamond: 'diamonds', text: 'texts', arrow: 'arrows', line: 'lines', freedraw: 'freehand strokes', image: 'images', frame: 'frames', magicframe: 'frames', embeddable: 'embeds', iframe: 'embeds' };

function show(el, html, cls = '') { el.innerHTML = html; el.className = cls; }

async function load(file) {
  show($('result'), '');
  try {
    const text = await file.text();
    scene = parseScene(text, file.name);
    const s = summarize(scene);
    const n = countable(scene.elements);
    const limit = elementLimit(CONFIG, pro);
    const parts = Object.entries(s.byType).map(([k, v]) => `<li>${v} ${LABELS[k] || k}</li>`).join('');
    let msg = `<p><b>${file.name}</b>: ${n} elements${scene.source === 'obsidian' ? ' (Obsidian)' : ''}</p><ul id="summary">${parts}</ul>`;
    if (n > limit) {
      count('import_over_limit');
      msg += `<p class="warn">The free version imports drawings up to ${limit} elements.${proAvailable(CONFIG) ? ' Pro imports any size.' : ''}</p>`;
      $('go').disabled = true;
    } else {
      $('go').disabled = n === 0;
    }
    show($('info'), msg);
  } catch (err) {
    scene = null;
    $('go').disabled = true;
    show($('info'), `<p class="err">${err instanceof SceneError ? err.message : 'Could not read this file.'}</p>`);
  }
}

async function run() {
  if (!scene) return;
  $('go').disabled = true;
  const bar = $('bar'); bar.style.display = 'block';
  const vp = await miro.board.viewport.get();
  const plan = planImport(scene, { origin: { x: vp.x + vp.width / 2, y: vp.y + vp.height / 2 }, keepHandFont: $('hand').checked });
  const r = await buildOnBoard(miro.board, plan, { onProgress: (d, t) => { bar.firstElementChild.style.width = `${Math.round((d / t) * 100)}%`; } });
  bar.style.display = 'none';
  count('import_done');
  const notes = plan.warnings.map((w) => `<li>${w}</li>`).join('');
  const fails = r.failures.length ? `<p class="warn">${r.failures.length} item(s) could not be created.</p>` : '';
  show($('result'), `<p class="ok">Done: ${r.created} items on the board.</p>${fails}${notes ? `<ul class="muted">${notes}</ul>` : ''}`);
  $('go').disabled = false;
}

function wire() {
  const drop = $('drop'), input = $('file');
  drop.addEventListener('click', () => input.click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') input.click(); });
  input.addEventListener('change', () => input.files[0] && load(input.files[0]));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) load(f); });
  $('go').addEventListener('click', run);
  if (proAvailable(CONFIG)) {
    $('pro').style.display = 'block';
    $('buy').addEventListener('click', () => window.open(CONFIG.gumroad.checkoutUrl, '_blank', 'noopener'));
    $('activate').addEventListener('click', async () => {
      const r = await activate($('key').value, { config: CONFIG, storage: localStorage });
      $('keymsg').textContent = r.ok ? 'Pro active on this browser.' : r.error;
      if (r.ok) pro = true;
    });
    checkSaved({ config: CONFIG, storage: localStorage }).then((r) => { if (r.pro) { pro = true; $('keymsg').textContent = 'Pro active.'; } });
  }
}

wire();
count('panel_open');
