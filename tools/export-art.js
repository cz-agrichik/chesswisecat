/* tools/export-art.js — the site's drawings (src/ui/visuals.js: the cartoon pieces and the Cat) as Android vector
   drawables, so the app looks like the site. Run after changing the drawings:
       node tools/export-art.js
   → android/app/src/main/res/drawable/pc_{w,b}{p,n,b,r,q,k}.xml, cat.xml
   Shapes: path, rect (rx), circle, ellipse, g (translate / scale); styles: fill, stroke, stroke-width, opacity,
   linecap / linejoin; the pieces' colours as in styles.css (.w / .b: --fill, --line, --detail). */
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'visuals.js'), 'utf8');
const OUT = path.join(ROOT, 'android', 'app', 'src', 'main', 'res', 'drawable');
const COLORS = { w: { fill: '#FFFFFF', line: '#23264A', detail: '#23264A' }, b: { fill: '#363A72', line: '#0E1030', detail: '#B9BEF5' } };

const symbol = id => { const m = new RegExp(`<symbol id="${id}" viewBox="0 0 (\\d+) (\\d+)">([\\s\\S]*?)</symbol>`).exec(src); return { w: +m[1], h: +m[2], body: m[3] }; };
const attrs = s => Object.fromEntries([...s.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
const style = s => Object.fromEntries((s || '').split(';').map(x => x.split(':').map(y => y.trim())).filter(x => x[0]));
const n = x => +(+x).toFixed(3);

/** #RGB / #RRGGBB / rgba(r,g,b,a) / var(--x) → { color: #AARRGGBB, alpha } */
function color(v, pal) {
  if (!v || v === 'none') return null;
  const vm = /^var\(--(\w+)\)$/.exec(v); if (vm) v = pal[vm[1]];
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(v);
  if (rgba) { const a = Math.round(+rgba[4] * 255); return '#' + [a, rgba[1], rgba[2], rgba[3]].map(x => (+x).toString(16).padStart(2, '0')).join('').toUpperCase(); }
  if (/^#[0-9a-f]{3}$/i.test(v)) v = '#' + v.slice(1).split('').map(c => c + c).join('');
  return v.toUpperCase();
}
const rectPath = (x, y, w, h, rx) => rx > 0
  ? `M${n(x + rx)},${n(y)} h${n(w - 2 * rx)} a${rx},${rx} 0 0 1 ${rx},${rx} v${n(h - 2 * rx)} a${rx},${rx} 0 0 1 ${-rx},${rx} h${n(-(w - 2 * rx))} a${rx},${rx} 0 0 1 ${-rx},${-rx} v${n(-(h - 2 * rx))} a${rx},${rx} 0 0 1 ${rx},${-rx} Z`
  : `M${x},${y} h${w} v${h} h${-w} Z`;
const ellPath = (cx, cy, rx, ry) => `M${n(cx - rx)},${n(cy)} a${rx},${ry} 0 1 0 ${n(2 * rx)},0 a${rx},${ry} 0 1 0 ${n(-2 * rx)},0 Z`;

/** One shape → <path …/>; base — the inherited style (the piece's or the group's). */
function shape(tag, a, base, pal, indent) {
  let d;
  if (tag === 'path') d = a.d;
  else if (tag === 'rect') d = rectPath(+a.x || 0, +a.y || 0, +a.width, +a.height, +(a.rx || 0));
  else if (tag === 'circle') d = ellPath(+a.cx, +a.cy, +a.r, +a.r);
  else if (tag === 'ellipse') d = ellPath(+a.cx, +a.cy, +a.rx, +a.ry);
  else return '';
  const st = Object.assign({}, base, style(a.style));
  const out = [`android:pathData="${d.replace(/\s+/g, ' ').trim()}"`];
  const fill = color(st.fill, pal), stroke = color(st.stroke, pal);
  if (fill) out.push(`android:fillColor="${fill}"`);
  if (st.opacity) out.push(`android:fillAlpha="${st.opacity}"`);
  if (stroke) {
    out.push(`android:strokeColor="${stroke}"`, `android:strokeWidth="${st['stroke-width'] || 1}"`);
    if (st['stroke-linejoin']) out.push(`android:strokeLineJoin="${st['stroke-linejoin']}"`);
    if (st['stroke-linecap']) out.push(`android:strokeLineCap="${st['stroke-linecap']}"`);
  }
  return `${indent}<path ${out.join(' ')} />`;
}

/** The body of a symbol → vector XML lines. */
function convert(body, base, pal) {
  const lines = [];
  body = body.replace(/<!--[\s\S]*?-->/g, '');
  const re = /<g ([^>]*)>([\s\S]*?)<\/g>|<(path|rect|circle|ellipse) ([^>]*?)\/>/g;
  let m;
  while ((m = re.exec(body))) {
    if (m[1] != null) {
      const a = attrs(m[1]);
      const t = /translate\(([\d.-]+)[ ,]+([\d.-]+)\)/.exec(a.transform || ''), s = /scale\(([\d.]+)\)/.exec(a.transform || '');
      const gpal = /class="w"/.test('class="' + (a.class || '') + '"') ? Object.assign({}, pal, { fill: COLORS.w.fill, line: COLORS.w.line, detail: COLORS.w.detail }) : pal;
      lines.push(`  <group${t ? ` android:translateX="${t[1]}" android:translateY="${t[2]}"` : ''}${s ? ` android:scaleX="${s[1]}" android:scaleY="${s[1]}"` : ''}>`);
      const gb = Object.assign({}, base, style(a.style));
      for (const mm of m[2].matchAll(/<(path|rect|circle|ellipse) ([^>]*?)\/>/g)) lines.push(shape(mm[1], attrs(mm[2]), gb, gpal, '    '));
      lines.push('  </group>');
    } else lines.push(shape(m[3], attrs(m[4]), base, pal, '  '));
  }
  return lines;
}
const vector = (w, h, lines, size) => `<?xml version="1.0" encoding="utf-8"?>
<!-- made by tools/export-art.js from the site's src/ui/visuals.js — do not edit -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${size}dp" android:height="${size}dp"
    android:viewportWidth="${w}" android:viewportHeight="${h}">
${lines.join('\n')}
</vector>
`;

fs.mkdirSync(OUT, { recursive: true });
let count = 0;
for (const c of ['w', 'b']) for (const p of 'pnbrqk') {
  const s = symbol('pc-' + p), pal = COLORS[c];
  // .piece-svg: fill var(--fill), stroke var(--line), width 5, round joins and caps
  const base = { fill: 'var(--fill)', stroke: 'var(--line)', 'stroke-width': '5', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
  fs.writeFileSync(path.join(OUT, `pc_${c}${p}.xml`), vector(s.w, s.h, convert(s.body, base, pal), 48)); count++;
}
{ const s = symbol('cat'); fs.writeFileSync(path.join(OUT, 'cat.xml'), vector(s.w, s.h, convert(s.body, {}, COLORS.w), 120)); count++; }
console.log(`${path.relative(ROOT, OUT)}: ${count} drawables`);
