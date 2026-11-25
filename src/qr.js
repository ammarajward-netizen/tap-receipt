// Small QR Code generator (byte mode, error correction M or H, versions 1-10). No dependencies.
// Level H survives a logo covering the middle of the code.
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
{ let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; }
const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
const rsGen = n => { let p = [1]; for (let i = 0; i < n; i++) { const q = new Array(p.length + 1).fill(0); for (let j = 0; j < p.length; j++) { q[j] ^= p[j]; q[j + 1] ^= mul(p[j], EXP[i]); } p = q; } return p; };
const rsEnc = (data, n) => { const g = rsGen(n), r = new Array(n).fill(0); for (const d of data) { const f = d ^ r.shift(); r.push(0); if (f) for (let i = 0; i < n; i++) r[i] ^= mul(g[i + 1], f); } return r; };

// version -> [ecc codewords per block, [[blocks, data codewords per block], ...]]  (level M)
const BLOCKS_M = [null, [10, [[1, 16]]], [16, [[1, 28]]], [26, [[1, 44]]], [18, [[2, 32]]], [24, [[2, 43]]], [16, [[4, 27]]], [18, [[4, 31]]],
  [22, [[2, 38], [2, 39]]], [22, [[3, 36], [2, 37]]], [26, [[4, 43], [1, 44]]]];
// level H
const BLOCKS_H = [null, [17, [[1, 9]]], [28, [[1, 16]]], [22, [[2, 13]]], [16, [[4, 9]]], [22, [[2, 11], [2, 12]]], [28, [[4, 15]]], [26, [[4, 13], [1, 14]]],
  [26, [[4, 14], [2, 15]]], [24, [[4, 12], [4, 13]]], [28, [[6, 15], [2, 16]]]];
const FMT_BITS = { M: 0, H: 2 };
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const dataCap = (v, B) => B[v][1].reduce((a, [n, d]) => a + n * d, 0);
const bch = (data, gen, shift) => { let d = data << shift; const top = x => 31 - Math.clz32(x); while (top(d) >= top(gen)) d ^= gen << (top(d) - top(gen)); return (data << shift) | d; };
const MASKS = [(i, j) => (i + j) % 2 === 0, (i) => i % 2 === 0, (i, j) => j % 3 === 0, (i, j) => (i + j) % 3 === 0,
  (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0, (i, j) => (i * j) % 2 + (i * j) % 3 === 0,
  (i, j) => ((i * j) % 2 + (i * j) % 3) % 2 === 0, (i, j) => ((i * j) % 3 + (i + j) % 2) % 2 === 0];

function codewords(bytes, v, B) {
  const bits = []; const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => put(b, 8));
  const cap = dataCap(v, B) * 8; put(0, Math.min(4, cap - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0; data.length < dataCap(v, B); pad++) data.push(pad % 2 ? 0x11 : 0xec);
  const [eccLen, groups] = B[v], blocks = []; let pos = 0;
  for (const [n, d] of groups) for (let i = 0; i < n; i++) { const b = data.slice(pos, pos + d); pos += d; blocks.push({ b, e: rsEnc(b, eccLen) }); }
  const out = [], maxD = Math.max(...groups.map(g => g[1]));
  for (let i = 0; i < maxD; i++) for (const k of blocks) if (i < k.b.length) out.push(k.b[i]);
  for (let i = 0; i < eccLen; i++) for (const k of blocks) out.push(k.e[i]);
  return out;
}

function build(v, cw, mask, level) {
  const n = 17 + 4 * v, m = Array.from({ length: n }, () => new Array(n).fill(null));
  const set = (r, c, val) => { if (r >= 0 && c >= 0 && r < n && c < n) m[r][c] = val; };
  const finder = (r, c) => { for (let i = -1; i <= 7; i++) for (let j = -1; j <= 7; j++) set(r + i, c + j, i >= 0 && i <= 6 && j >= 0 && j <= 6 && (i === 0 || i === 6 || j === 0 || j === 6 || (i >= 2 && i <= 4 && j >= 2 && j <= 4))); };
  finder(0, 0); finder(0, n - 7); finder(n - 7, 0);
  for (let i = 8; i < n - 8; i++) { m[6][i] = i % 2 === 0; m[i][6] = i % 2 === 0; }
  const al = ALIGN[v];
  for (const r of al) for (const c of al) { if ((r < 9 && c < 9) || (r < 9 && c > n - 10) || (r > n - 10 && c < 9)) continue; // skip the three finder corners (centres on the timing line still get one)
     for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) m[r + i][c + j] = Math.max(Math.abs(i), Math.abs(j)) !== 1; }
  // reserve format/version areas, then fill them
  const fmt = bch((FMT_BITS[level] << 3) | mask, 0x537, 10) ^ 0x5412;
  for (let i = 0; i < 15; i++) {
    const b = ((fmt >> i) & 1) === 1;
    m[i < 6 ? i : i < 8 ? i + 1 : n - 15 + i][8] = b;
    if (i < 8) m[8][n - i - 1] = b; else if (i < 9) m[8][15 - i - 1 + 1] = b; else m[8][15 - i - 1] = b;
  }
  m[n - 8][8] = true;
  if (v >= 7) { const vi = bch(v, 0x1f25, 12); for (let i = 0; i < 18; i++) { const b = ((vi >> i) & 1) === 1; m[Math.floor(i / 3)][i % 3 + n - 11] = b; m[i % 3 + n - 11][Math.floor(i / 3)] = b; } }
  // zig-zag data placement
  let inc = -1, row = n - 1, bit = 7, byte = 0;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (;;) {
      for (let c = 0; c < 2; c++) if (m[row][col - c] === null) {
        let dark = byte < cw.length && ((cw[byte] >>> bit) & 1) === 1;
        if (MASKS[mask](row, col - c)) dark = !dark;
        m[row][col - c] = dark; if (--bit < 0) { byte++; bit = 7; }
      }
      row += inc; if (row < 0 || row >= n) { row -= inc; inc = -inc; break; }
    }
  }
  return m;
}

function penalty(m) {
  const n = m.length; let p = 0;
  const runs = get => { for (let a = 0; a < n; a++) { let run = 1; for (let b = 1; b < n; b++) { if (get(a, b) === get(a, b - 1)) run++; else { if (run >= 5) p += run - 2; run = 1; } } if (run >= 5) p += run - 2; } };
  runs((a, b) => m[a][b]); runs((a, b) => m[b][a]);
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) { const c = m[i][j]; if (c === m[i][j + 1] && c === m[i + 1][j] && c === m[i + 1][j + 1]) p += 3; }
  const pat = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], rev = [...pat].reverse();
  const hit = (get) => { for (let a = 0; a < n; a++) for (let b = 0; b <= n - 11; b++) { let f = true, r = true; for (let k = 0; k < 11; k++) { const v = get(a, b + k) ? 1 : 0; if (v !== pat[k]) f = false; if (v !== rev[k]) r = false; } if (f || r) p += 40; } };
  hit((a, b) => m[a][b]); hit((a, b) => m[b][a]);
  const dark = m.flat().filter(Boolean).length; p += Math.floor(Math.abs(dark * 100 / (n * n) - 50) / 5) * 10;
  return p;
}

export function qrMatrix(text, level = 'M', force) {
  const B = level === 'H' ? BLOCKS_H : BLOCKS_M, bytes = [...new TextEncoder().encode(text)];
  let v = 1; while (v <= 10 && (v < 10 ? bytes.length + 2 : bytes.length + 3) > dataCap(v, B)) v++;
  if (v > 10) throw new Error('Text too long for QR code');
  const cw = codewords(bytes, v, B); let best, bestP = Infinity;
  for (let k = 0; k < 8; k++) { if (force != null && k !== force) continue; const m = build(v, cw, k, level), p = penalty(m); if (p < bestP) { bestP = p; best = m; } }
  return best;
}

// ---- rendering -------------------------------------------------------------------------------------------------
const xe = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hex2rgb = c => { c = c.replace('#', ''); if (c.length === 3) c = [...c].map(z => z + z).join(''); return [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)); };
const rgb2hex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const lumOf = c => { const [r, g, b] = hex2rgb(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const darken = c => { let a = hex2rgb(c); for (let i = 0; i < 20 && lumOf(rgb2hex(a)) > 0.2; i++) a = a.map(v => v * 0.88); return rgb2hex(a); }; // dark enough to scan on white
function hueShift(c, deg) {
  const [r, g, b] = hex2rgb(c).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, s = 0;
  if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  h = (h + deg + 360) % 360; s = Math.max(s, 0.55);
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgb2hex([f(0) * 255, f(8) * 255, f(4) * 255]);
}
// Colours for a code: solid black, the brand colour, or a gradient from the brand colour to a second one. Always dark enough to scan.
export function qrFill(mode, accent, second) {
  if (mode === 'brand' || mode === 'gradient') {
    const c1 = darken(/^#[0-9a-f]{3,6}$/i.test(accent || '') ? accent : '#1b3b34');
    if (mode === 'brand') return { type: 'solid', c1 };
    return { type: 'gradient', c1, c2: darken(/^#[0-9a-f]{6}$/i.test(second || '') ? second : hueShift(c1, 50)) };
  }
  return { type: 'solid', c1: '#000000' };
}

// o.style: 'dots' (round dots) or 'square'.  o.eyes: 'round' (rounded corner eyes) or 'sharp' (plain squares, the most compatible).  o.fill: from qrFill.  o.label: text under the code.
// o.logo: { href } (image data URI) or { letter, bg, fg } (monogram); a logo is placed in the middle, so the code is built at level H.
export function qrSvg(text, o = {}) {
  const px = o.px || 8, logo = o.logo, dots = o.style !== 'square', fill = o.fill || { type: 'solid', c1: '#000000' };
  const m = qrMatrix(text, logo ? 'H' : 'M'), N = m.length, q = 4, n = N + q * 2, label = String(o.label || '').trim().slice(0, 40).toUpperCase(), H = n + (label ? 2.5 : 0);
  const paint = fill.type === 'gradient' ? 'url(#g)' : fill.c1;
  const box = logo ? Math.floor(N * 0.22) | 1 : 0, start = Math.floor((N - box) / 2), lo = start - 1, hi = start + box;
  const hidden = (x, y) => logo && x >= lo && x <= hi && y >= lo && y <= hi;
  const eye = (x, y) => dots && ((x < 8 && y < 8) || (x >= N - 8 && y < 8) || (x < 8 && y >= N - 8));
  const f3 = v => +v.toFixed(3);
  let d = '';
  if (dots) {
    const r = 0.41;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (m[y][x] && !hidden(x, y) && !eye(x, y)) { const cx = x + q + 0.5, cy = y + q + 0.5; d += `M${f3(cx - r)} ${f3(cy)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`; }
  } else {
    for (let y = 0; y < N; y++) for (let x = 0; x < N;) {
      if (!m[y][x] || hidden(x, y)) { x++; continue; }
      let e = x; while (e < N && m[y][e] && !hidden(e, y)) e++; d += `M${x + q} ${y + q}h${e - x}v1h-${e - x}z`; x = e;
    }
  }
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${H}" width="${f3(n * px)}" height="${f3(H * px)}"${dots ? '' : ' shape-rendering="crispEdges"'}>`;
  if (fill.type === 'gradient') out += `<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${n}" y2="${H}"><stop offset="0" stop-color="${xe(fill.c1)}"/><stop offset="1" stop-color="${xe(fill.c2)}"/></linearGradient></defs>`;
  out += `${o.transparent ? '' : `<rect width="${n}" height="${H}" fill="#fff"/>`}<path d="${d}" fill="${paint}"/>`;
  if (dots) for (const [ex, ey] of [[0, 0], [N - 7, 0], [0, N - 7]])
    out += `<rect x="${ex + q + 0.5}" y="${ey + q + 0.5}" width="6" height="6"${o.eyes === 'sharp' ? '' : ' rx="1.9"'} fill="none" stroke="${paint}" stroke-width="1"/>`
      + (o.eyes === 'sharp' ? `<rect x="${ex + q + 2}" y="${ey + q + 2}" width="3" height="3" fill="${paint}"/>` : `<circle cx="${ex + q + 3.5}" cy="${ey + q + 3.5}" r="1.5" fill="${paint}"/>`);
  if (logo) {
    const ix = q + start, sz = box;
    if (!dots) out += `<rect x="${ix - 1}" y="${ix - 1}" width="${box + 2}" height="${box + 2}" rx="${(box + 2) * 0.18}" fill="#fff"/>`;
    out += logo.href
      ? `<image href="${xe(logo.href)}" x="${ix}" y="${ix}" width="${sz}" height="${sz}" preserveAspectRatio="xMidYMid meet"/>`
      : `<rect x="${ix}" y="${ix}" width="${sz}" height="${sz}" rx="${sz * 0.22}" fill="${xe(logo.bg || '#000')}"/><text x="${n / 2}" y="${n / 2}" text-anchor="middle" dominant-baseline="central" font-family="Georgia,serif" font-weight="700" font-size="${f3(sz * 0.62)}" fill="${xe(logo.fg || '#fff')}">${xe(String(logo.letter || '').slice(0, 1).toUpperCase())}</text>`;
  }
  if (label) out += `<text x="${n / 2}" y="${q + N + 3.7}" text-anchor="middle" font-family="'Bebas Neue','Oswald','Arial Narrow',Impact,sans-serif" font-size="${f3(Math.min(2.9, (n - 6) / (label.length * 0.7)))}" letter-spacing="0.18" fill="${paint}">${xe(label)}</text>`;
  return out + '</svg>';
}
