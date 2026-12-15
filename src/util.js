// Shared helpers.
export function hex(c, fallback = '#1e1e1e') {
  if (!c || typeof c !== 'string') return fallback;
  const s = c.trim().toLowerCase();
  if (s === 'transparent') return null;
  let m = s.match(/^#([0-9a-f]{3})$/);
  if (m) return '#' + m[1].split('').map((x) => x + x).join('');
  m = s.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/);
  if (m) return '#' + m[1];
  const named = { black: '#000000', white: '#ffffff', red: '#e03131', green: '#2f9e44', blue: '#1971c2', yellow: '#f08c00', gray: '#868e96', grey: '#868e96' };
  return named[s] || fallback;
}
