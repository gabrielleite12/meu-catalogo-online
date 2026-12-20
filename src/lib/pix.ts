// Pix "copia e cola" estático (BR Code, manual do Banco Central). Só monta o texto: a confirmação do pagamento é manual, no seu app do banco.
const tlv = (id: string, v: string) => id + String(v.length).padStart(2, "0") + v;
const ascii = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e]/g, "").trim();

export function crc16(s: string) {
  let c = 0xffff;
  for (let i = 0; i < s.length; i++) {
    c ^= s.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c.toString(16).toUpperCase().padStart(4, "0");
}

/** `valor` opcional (sem valor, quem paga digita). Nome até 25 e cidade até 15 caracteres, sem acento. */
export function pixPayload(o: { chave: string; nome: string; cidade: string; valor?: number; txid?: string }) {
  const chave = o.chave.trim();
  if (!chave) throw new Error("Falta a chave Pix.");
  const conta = tlv("00", "br.gov.bcb.pix") + tlv("01", chave);
  const txid = (o.txid ?? "***").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
  const body =
    tlv("00", "01") + tlv("01", "11") + tlv("26", conta) + tlv("52", "0000") + tlv("53", "986") +
    (o.valor && o.valor > 0 ? tlv("54", o.valor.toFixed(2)) : "") +
    tlv("58", "BR") + tlv("59", (ascii(o.nome) || "LOJA").slice(0, 25)) + tlv("60", (ascii(o.cidade) || "BRASIL").slice(0, 15)) + tlv("62", tlv("05", txid)) + "6304";
  return body + crc16(body);
}
