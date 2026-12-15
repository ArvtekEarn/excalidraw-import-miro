// Run a plan (plan.js) against the Miro Web SDK board object (`miro.board`), injected so tests use a fake.
// Sequential on purpose: the Web SDK throttles bursts, and order keeps Excalidraw's z-order.

const clean = (props) => {
  const p = { ...props };
  if (!p.rotation) delete p.rotation;
  return p;
};

async function withFontFallback(fn, props) {
  try { return await fn(props); } catch (err) {
    if (props.style && props.style.fontFamily && props.style.fontFamily !== 'arial') {
      return fn({ ...props, style: { ...props.style, fontFamily: 'arial' } });
    }
    throw err;
  }
}

export async function buildOnBoard(board, plan, { onProgress = () => {}, zoom = true } = {}) {
  const items = new Map();
  const failures = [];
  const total = plan.ops.length;
  let done = 0;
  for (const o of plan.ops) {
    try {
      let item;
      const props = clean(o.props);
      if (o.op === 'frame') item = await board.createFrame(props);
      else if (o.op === 'shape') item = await withFontFallback((p) => board.createShape(p), props);
      else if (o.op === 'text') item = await withFontFallback((p) => board.createText(p), props);
      else if (o.op === 'sticky') item = await board.createStickyNote(props);
      else if (o.op === 'image') item = await board.createImage(props);
      else if (o.op === 'embed') {
        try { item = await board.createEmbed(props); } catch { item = await board.createShape(clean(o.fallback)); }
      } else if (o.op === 'connector') {
        const s = items.get(o.start.key), e = items.get(o.end.key);
        if (!s || !e) throw new Error('arrow end missing');
        item = await board.createConnector({ ...props, start: { item: s.id, position: o.start.position }, end: { item: e.id, position: o.end.position } });
      }
      if (item) items.set(o.key, item);
      if (item && o.frame && items.has(o.frame) && o.op !== 'connector') {
        try { await items.get(o.frame).add(item); } catch { /* stays on the board, just not parented */ }
      }
    } catch (err) {
      failures.push({ key: o.key, op: o.op, error: String((err && err.message) || err) });
    }
    onProgress(++done, total);
  }
  let grouped = 0;
  for (const keys of plan.groups) {
    const list = keys.map((k) => items.get(k)).filter(Boolean);
    if (list.length < 2 || typeof board.group !== 'function') continue;
    try { await board.group({ items: list }); grouped++; } catch { /* grouping is cosmetic */ }
  }
  const created = [...items.values()];
  if (zoom && created.length && board.viewport && board.viewport.zoomTo) {
    try { await board.viewport.zoomTo(created); } catch { /* ignore */ }
  }
  return { created: created.length, failures, grouped };
}
