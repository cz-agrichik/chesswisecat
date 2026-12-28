/* tools/export-art.js — the site's drawings (src/ui/visuals.js: the cartoon pieces and the Cat) as Android vector
   drawables, so the app looks like the site. Run after changing the drawings:
       node tools/export-art.js
   → android/app/src/main/res/drawable/pc_{w,b}{p,n,b,r,q,k}.xml, cat.xml
   Shapes: path, rect (rx), circle, ellipse, g (translate / scale); styles: fill, stroke, stroke-width, opacity,
   linecap / linejoin; the pieces' colours as in styles.css (.w / .b: --fill, --line, --detail).
   And the openings' pictures (src/ui/opening-art.js, the catalog's `art`) → res/drawable/op_<name>.xml and
   app/…/OpeningArtRes.kt (the name → the drawable): SVG attributes inherited from the groups as in SVG, nested
   transforms (translate, scale, rotate about a point — also on a shape), opacity on fill and stroke.
   And the home tiles' pictures (src/app/home.js → PICS) → res/drawable/tile_<name>.xml: the pieces on them from
   visuals.js; a dashed line becomes its dashes (vector drawables can't dash). */
const fs = require('fs'), path = require('path'), vm = require('vm');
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

/* ---------- the openings' pictures ---------- */
/** An SVG fragment (elements with attributes, as opening-art.js writes them) → vector XML lines. */
function svgLines(body) {
  const INHERIT = ['fill', 'stroke', 'stroke-width', 'stroke-linejoin', 'stroke-linecap'];
  const lines = [], stack = [{ fill: '#000000', stroke: 'none' }];   // SVG's defaults: black fill, no stroke
  let depth = 1;
  const pad = () => '  '.repeat(depth);
  /** transform="…" → the groups to open, outermost first (SVG applies the list right to left). */
  const groups = tr => [...(tr || '').matchAll(/(\w+)\(([^)]*)\)/g)].map(([, f, a]) => {
    const v = a.trim().split(/[\s,]+/).map(Number);
    if (f === 'translate') return `android:translateX="${n(v[0])}" android:translateY="${n(v[1] || 0)}"`;
    if (f === 'scale') return `android:scaleX="${n(v[0])}" android:scaleY="${n(v.length > 1 ? v[1] : v[0])}"`;
    if (f === 'rotate') return `android:rotation="${n(v[0])}" android:pivotX="${n(v[1] || 0)}" android:pivotY="${n(v[2] || 0)}"`;
    throw new Error('transform ' + f);
  });
  const open = gs => { for (const g of gs) { lines.push(`${pad()}<group ${g}>`); depth++; } };
  const close = k => { for (let i = 0; i < k; i++) { depth--; lines.push(`${pad()}</group>`); } };
  const re = /<(\/?)(\w+)((?:\s+[\w-]+="[^"]*")*)\s*(\/?)>/g;
  let m;
  const opened = [];   // per open <g>: how many groups it opened
  while ((m = re.exec(body))) {
    const [, end, tag, at, self] = m, a = attrs(at);
    if (tag === 'g') {
      if (end) { close(opened.pop()); stack.pop(); continue; }
      const gs = groups(a.transform); open(gs); opened.push(gs.length);
      stack.push(Object.assign({}, stack[stack.length - 1], Object.fromEntries(INHERIT.filter(k => a[k] != null).map(k => [k, a[k]]))));
      if (self) { close(opened.pop()); stack.pop(); }
      continue;
    }
    if (end) continue;
    if (tag === 'piece') {   // a piece of ui/visuals.js (the tiles' pictures): its symbol, at (x, y), size × size
      const sym = symbol('pc-' + a.p), k = +a.size / sym.w;
      open([`android:translateX="${n(a.x)}" android:translateY="${n(a.y)}"`, `android:scaleX="${n(k)}" android:scaleY="${n(k)}"`]);
      for (const l of convert(sym.body, PIECE_BASE, COLORS[a.side])) lines.push('  '.repeat(depth - 1) + l);
      close(2);
      continue;
    }
    let d;
    if (tag === 'path') d = a.d;
    else if (tag === 'rect') d = rectPath(+a.x || 0, +a.y || 0, +a.width, +a.height, +(a.rx || 0));
    else if (tag === 'circle') d = ellPath(+a.cx, +a.cy, +a.r, +a.r);
    else if (tag === 'ellipse') d = ellPath(+a.cx, +a.cy, +a.rx, +a.ry);
    else throw new Error('shape ' + tag);
    const st = Object.assign({}, stack[stack.length - 1], Object.fromEntries(INHERIT.filter(k => a[k] != null).map(k => [k, a[k]])));
    const gs = groups(a.transform); open(gs);
    // a dashed stroke (vector drawables have none): each dash its own short line with the same caps
    if (a['stroke-dasharray'] && color(st.stroke, {})) {
      const [on, off] = a['stroke-dasharray'].split(/[\s,]+/).map(Number);
      for (const [p0, p1] of dashes(d, on, off)) {
        lines.push(`${pad()}<path android:pathData="M${n(p0[0])},${n(p0[1])} L${n(p1[0])},${n(p1[1])}" android:strokeColor="${color(st.stroke, {})}" android:strokeWidth="${n(st['stroke-width'] || 1)}" android:strokeLineCap="${st['stroke-linecap'] || 'butt'}" />`);
      }
      close(gs.length);
      continue;
    }
    const out = [`android:pathData="${d.replace(/\s+/g, ' ').trim()}"`];
    const fill = color(st.fill, {}), stroke = color(st.stroke, {});
    if (fill) out.push(`android:fillColor="${fill}"`);
    if (stroke) {
      out.push(`android:strokeColor="${stroke}"`, `android:strokeWidth="${n(st['stroke-width'] || 1)}"`);
      if (st['stroke-linejoin']) out.push(`android:strokeLineJoin="${st['stroke-linejoin']}"`);
      if (st['stroke-linecap']) out.push(`android:strokeLineCap="${st['stroke-linecap']}"`);
    }
    if (a.opacity != null) { if (fill) out.push(`android:fillAlpha="${n(a.opacity)}"`); if (stroke) out.push(`android:strokeAlpha="${n(a.opacity)}"`); }
    lines.push(`${pad()}<path ${out.join(' ')} />`);
    close(gs.length);
  }
  return lines;
}

/** The pieces' look (.piece-svg): fill var(--fill), stroke var(--line), width 5, round joins and caps. */
const PIECE_BASE = { fill: 'var(--fill)', stroke: 'var(--line)', 'stroke-width': '5', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
/** A path of absolute M / L / Q / C → its dashes [[from, to]…] for the pattern on, off (as the browser lays them). */
function dashes(d, on, off) {
  const pts = [];
  const toks = d.match(/[MLQC]|-?[\d.]+/g);
  let i = 0, cur = null, cmd = null;
  const num = () => +toks[i++];
  while (i < toks.length) {
    if (/[MLQC]/.test(toks[i])) cmd = toks[i++];
    if (cmd === 'M') { cur = [num(), num()]; pts.push(cur); cmd = 'L'; continue; }
    const seg = cmd === 'L' ? [cur, [num(), num()]] : cmd === 'Q' ? [cur, [num(), num()], [num(), num()]] : [cur, [num(), num()], [num(), num()], [num(), num()]];
    for (let k = 1; k <= 200; k++) {   // the curve, finely
      const t = k / 200, u = 1 - t;
      const P = seg.length === 2 ? [u * seg[0][0] + t * seg[1][0], u * seg[0][1] + t * seg[1][1]]
        : seg.length === 3 ? [0, 1].map(j => u * u * seg[0][j] + 2 * u * t * seg[1][j] + t * t * seg[2][j])
        : [0, 1].map(j => u * u * u * seg[0][j] + 3 * u * u * t * seg[1][j] + 3 * u * t * t * seg[2][j] + t * t * t * seg[3][j]);
      pts.push(P);
    }
    cur = seg[seg.length - 1];
  }
  const at = s => { let acc = 0; for (let k = 1; k < pts.length; k++) { const a = pts[k - 1], b = pts[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (acc + l >= s) { const f = l ? (s - acc) / l : 0; return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]; } acc += l; } return pts[pts.length - 1]; };
  let total = 0; for (let k = 1; k < pts.length; k++) total += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
  const out = [];
  for (let s0 = 0; s0 < total; s0 += on + off) out.push([at(s0), at(Math.min(total, s0 + on))]);
  return out;
}

const artCtx = { console };
vm.createContext(artCtx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'ui', 'opening-art.js'), 'utf8').replace(/^const (\w+) =/gm, 'var $1 ='), artCtx);
const OA = artCtx.OpeningArt, arts = [];
for (const name of OA.names) {
  const svg = OA.html({ art: name }), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg), body = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  const file = 'op_' + name.toLowerCase().replace(/[^a-z0-9]/g, '_');
  fs.writeFileSync(path.join(OUT, file + '.xml'), vector(+vb[1], +vb[2], svgLines(body), 56).replace('src/ui/visuals.js', 'src/ui/opening-art.js'));
  arts.push([name, file]); count++;
}
/* ---------- the home tiles' pictures (src/app/home.js → PICS) → res/drawable/tile_<name>.xml ---------- */
{
  const src = fs.readFileSync(path.join(ROOT, 'src', 'app', 'home.js'), 'utf8');
  let block = src.slice(src.indexOf('const INK ='), src.indexOf('/** A tile:'));
  // a piece is drawn there by its symbol (<use href="#pc-n">) — here a marker that svgLines turns into the piece
  block = block.replace(/const pieceAt = [^\n]*\n/, 'const pieceAt = (p, x, y, size, side) => `<piece p="${p}" x="${x}" y="${y}" size="${size}" side="${side}"/>`;\n');
  const tctx = {}; vm.createContext(tctx);
  const PICS = vm.runInContext(`(function () { ${block}; return PICS; })()`, tctx);
  // a «?» written as text (the «Ошибки» tile) — a vector drawable has no text: the hook as a stroke and the dot, in its
  // fill colour, by its x (the middle: text-anchor middle), y (the baseline) and font-size
  const question = (_, at) => {
    const a = attrs(at), x = +a.x, b = +a.y, z = +a['font-size'], c = a.fill || '#000000', f = v => +v.toFixed(2);
    return `<path d="M${f(x - 0.2 * z)} ${f(b - 0.54 * z)} C${f(x - 0.2 * z)} ${f(b - 0.8 * z)} ${f(x + 0.22 * z)} ${f(b - 0.8 * z)} ${f(x + 0.22 * z)} ${f(b - 0.54 * z)} `
      + `C${f(x + 0.22 * z)} ${f(b - 0.38 * z)} ${f(x)} ${f(b - 0.36 * z)} ${f(x)} ${f(b - 0.2 * z)}" fill="none" stroke="${c}" stroke-width="${f(0.15 * z)}" stroke-linecap="round"/>`
      + `<circle cx="${f(x)}" cy="${f(b - 0.04 * z)}" r="${f(0.085 * z)}" fill="${c}" stroke="none"/>`;
  };
  for (const [name, fn] of Object.entries(PICS)) {
    const svg = fn().trim().replace(/<text ([^>]*)>\?<\/text>/g, question), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg), body = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
    fs.writeFileSync(path.join(OUT, `tile_${name}.xml`), vector(+vb[1], +vb[2], svgLines(body), +vb[2]).replace('src/ui/visuals.js', 'src/app/home.js (the tiles)').replace(`android:width="${vb[2]}dp"`, `android:width="${vb[1]}dp"`));
    count++;
  }
}

const KT = path.join(ROOT, 'android', 'app', 'src', 'main', 'java', 'com', 'wisecatchess', 'app', 'OpeningArtRes.kt');
fs.writeFileSync(KT, `// made by tools/export-art.js from the site's src/ui/opening-art.js — do not edit
package com.wisecatchess.app

/** An opening's picture (the catalog's \`art\`) → its drawable (res/drawable/op_*.xml); null — none, or a name this
 *  build doesn't know yet (the emoji \`icon\` then). */
fun openingArtRes(art: String?): Int? = when (art) {
${arts.map(([name, file]) => `    "${name}" -> R.drawable.${file}`).join('\n')}
    else -> null
}
`);
console.log(`${path.relative(ROOT, OUT)}: ${count} drawables (${arts.length} opening pictures); ${path.relative(ROOT, KT)}`);
