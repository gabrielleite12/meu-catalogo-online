import { test } from "node:test";
import assert from "node:assert/strict";
import { crc16, pixPayload } from "./pix";

test("CRC16 (CCITT-FALSE) bate com o valor de verificação padrão", () => {
  assert.equal(crc16("123456789"), "29B1");
});

test("monta o payload com valor, sem acento e com CRC no fim", () => {
  const p = pixPayload({ chave: "11999990000", nome: "Padaria São João", cidade: "São Paulo", valor: 12.5, txid: "V123" });
  assert.match(p, /^000201/);
  assert.ok(p.includes("5405" + "12.50"));
  assert.ok(p.includes("Padaria Sao Joao") && p.includes("Sao Paulo"));
  assert.ok(p.includes("0504V123"));
  assert.equal(p.slice(-4), crc16(p.slice(0, -4)));
});

test("sem chave não gera", () => {
  assert.throws(() => pixPayload({ chave: " ", nome: "x", cidade: "y" }));
});
