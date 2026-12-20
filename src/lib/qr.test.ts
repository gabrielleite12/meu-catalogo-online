import { test } from "node:test";
import assert from "node:assert/strict";
import { qrMatrix } from "./qr";
import { QR_FIXTURES } from "./qr.fixtures";

const pack = (m: boolean[][]) => {
  const bits = m.map((r) => r.map((x) => (x ? "1" : "0")).join("")).join("");
  const padded = bits + "0".repeat((8 - (bits.length % 8)) % 8);
  const bytes: number[] = [];
  for (let i = 0; i < padded.length; i += 8) bytes.push(parseInt(padded.slice(i, i + 8), 2));
  return Buffer.from(bytes).toString("base64");
};

for (const f of QR_FIXTURES) {
  test(`QR igual à biblioteca de referência: v${f.version} ${f.ecc} máscara ${f.mask} (${f.text.slice(0, 18)}…)`, () => {
    assert.equal(pack(qrMatrix(f.text, { ecc: f.ecc, version: f.version, mask: f.mask })), f.b64);
  });
}

test("escolhe versão e máscara sozinho e dá matriz quadrada válida", () => {
  const m = qrMatrix("https://0800.exemplo/loja/mesa/ab12cd34ef56ab12cd34ef56");
  assert.equal(m.length, m[0].length);
  assert.ok([21, 25, 29, 33, 37].includes(m.length));
  assert.ok(m[0][0] && m[0][6] && m[6][0] && !m[1][1]); // cantos do localizador
});

test("texto grande demais é recusado", () => {
  assert.throws(() => qrMatrix("x".repeat(400)));
});
