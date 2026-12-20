// Gerador de QR Code (modo byte, versões 1 a 10, correção L ou M), sem dependências.
// Serve para os QR das mesas e do Pix. Conferido contra a biblioteca de referência `qrcode` (Python), módulo a módulo (veja qr.test.ts).
type Ecc = "L" | "M";
// [bytes de correção por bloco, bytes de dados de cada bloco] para as versões 1..10 (ISO/IEC 18004)
const BLOCKS: Record<Ecc, [number, number[]][]> = {
  L: [[7, [19]], [10, [34]], [15, [55]], [20, [80]], [26, [108]], [18, [68, 68]], [20, [78, 78]], [24, [97, 97]], [30, [116, 116]], [18, [68, 68, 69, 69]]],
  M: [[10, [16]], [16, [28]], [26, [44]], [18, [32, 32]], [24, [43, 43]], [16, [27, 27, 27, 27]], [18, [31, 31, 31, 31]], [22, [38, 38, 39, 39]], [22, [36, 36, 36, 37, 37]], [26, [43, 43, 43, 43, 44]]],
};
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const ECC_BITS: Record<Ecc, number> = { L: 1, M: 0 };

const EXP = new Array<number>(512), LOG = new Array<number>(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const gmul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function rsDivisor(deg: number) {
  const r = new Array<number>(deg).fill(0); r[deg - 1] = 1;
  let root = 1;
  for (let i = 0; i < deg; i++) {
    for (let j = 0; j < deg; j++) { r[j] = gmul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1]; }
    root = gmul(root, 2);
  }
  return r;
}
function rsRemainder(data: number[], div: number[]) {
  const res = new Array<number>(div.length).fill(0);
  for (const b of data) {
    const f = b ^ res.shift()!; res.push(0);
    div.forEach((c, i) => (res[i] ^= gmul(c, f)));
  }
  return res;
}

export interface QrOptions { ecc?: Ecc; version?: number; mask?: number }

/** Matriz do QR Code: `true` = módulo escuro. Sem `version`/`mask`, escolhe a menor versão e a melhor máscara. */
export function qrMatrix(text: string, opts: QrOptions = {}): boolean[][] {
  const ecc = opts.ecc ?? "M";
  const bytes = [...new TextEncoder().encode(text)];
  let version = opts.version ?? 0;
  const capacity = (v: number) => BLOCKS[ecc][v - 1][1].reduce((a, b) => a + b, 0);
  const countBits = (v: number) => (v < 10 ? 8 : 16);
  if (!version) {
    for (let v = 1; v <= 10; v++) if (4 + countBits(v) + 8 * bytes.length <= capacity(v) * 8) { version = v; break; }
    if (!version) throw new Error("Texto grande demais para o QR Code (máx. ~213 caracteres).");
  }
  // 1) bits de dados
  const bits: number[] = [];
  const put = (val: number, len: number) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(0b0100, 4); put(bytes.length, countBits(version)); bytes.forEach((b) => put(b, 8));
  const capBits = capacity(version) * 8;
  put(0, Math.min(4, capBits - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < capBits; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  // 2) blocos + correção de erros, intercalados
  const [ecLen, sizes] = BLOCKS[ecc][version - 1];
  const div = rsDivisor(ecLen);
  const blocks: number[][] = [], ecs: number[][] = [];
  let off = 0;
  for (const n of sizes) { const d = data.slice(off, off + n); off += n; blocks.push(d); ecs.push(rsRemainder(d, div)); }
  const out: number[] = [];
  for (let i = 0; i < Math.max(...sizes); i++) blocks.forEach((b) => i < b.length && out.push(b[i]));
  for (let i = 0; i < ecLen; i++) ecs.forEach((e) => out.push(e[i]));
  // 3) desenha
  const size = 17 + 4 * version;
  const m = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (x: number, y: number, dark: boolean) => { m[y][x] = dark; fn[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const pos = ALIGN[version - 1], n = pos.length;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const formatBits = (mask: number) => {
    const d = (ECC_BITS[ecc] << 3) | mask; let r = d;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    return ((d << 10) | r) ^ 0x5412;
  };
  const drawFormat = (mask: number) => {
    const b = formatBits(mask), bit = (i: number) => ((b >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  drawFormat(0);
  if (version >= 7) {
    let r = version;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (version << 12) | r;
    for (let i = 0; i < 18; i++) { const bit = ((b >>> i) & 1) !== 0, a = size - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, bit); set(c, a, bit); }
  }
  let k = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
      if (!fn[y][x] && k < out.length * 8) { m[y][x] = ((out[k >>> 3] >>> (7 - (k & 7))) & 1) !== 0; k++; }
    }
  }
  // 4) máscara
  const MASKS: ((x: number, y: number) => boolean)[] = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => ((((x * y) % 2) + ((x * y) % 3)) % 2) === 0, (x, y) => ((((x + y) % 2) + ((x * y) % 3)) % 2) === 0,
  ];
  const applyMask = (mask: number) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASKS[mask](x, y)) m[y][x] = !m[y][x]; };
  let mask = opts.mask ?? -1;
  if (mask < 0) {
    let best = Infinity;
    for (let t = 0; t < 8; t++) { applyMask(t); drawFormat(t); const p = penalty(m); if (p < best) { best = p; mask = t; } applyMask(t); }
  }
  applyMask(mask); drawFormat(mask);
  return m;
}

function penalty(m: boolean[][]) {
  const n = m.length; let p = 0, dark = 0;
  const line = (get: (i: number) => boolean) => {
    let run = 1, q = 0;
    for (let i = 1; i < n; i++) { if (get(i) === get(i - 1)) { run++; if (run === 5) q += 3; else if (run > 5) q++; } else run = 1; }
    const s = Array.from({ length: n }, (_, i) => (get(i) ? "1" : "0")).join("");
    for (let i = 0; i + 11 <= n; i++) { const w = s.slice(i, i + 11); if (w === "10111010000" || w === "00001011101") q += 40; }
    return q;
  };
  for (let y = 0; y < n; y++) { p += line((i) => m[y][i]); p += line((i) => m[i][y]); }
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) if (m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
  for (const r of m) for (const c of r) if (c) dark++;
  p += Math.floor(Math.abs((dark * 20) / (n * n) - 10)) * 10; // 10 pontos a cada 5% de desvio de 50%
  return p;
}

/** Caminho SVG (um quadrado por módulo escuro, agrupados em linhas). Use dentro de `<svg viewBox="0 0 N N">`. */
export function qrPath(m: boolean[][], quiet = 4) {
  let d = "";
  m.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      let w = 1; while (x + w < row.length && row[x + w]) w++;
      d += `M${x + quiet} ${y + quiet}h${w}v1h-${w}z`; x += w - 1;
    }
  });
  return d;
}
