// Somente servidor. Central de atendimentos do Gauss: fala com o servidor do robô para responder ao cliente
// e (quando o servidor suportar) pausar o robô numa conversa. Mesmas variáveis do resto da integração:
// GAUSS_BOT_URL e GAUSS_BOT_API_KEY. Arquivo à parte de gaussbot.ts de propósito, para não misturar contratos.

async function postBot(path: string, body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const base = process.env.GAUSS_BOT_URL, key = process.env.GAUSS_BOT_API_KEY;
  if (!base || !key) return { status: 503, json: { erro: "Gauss Bot não configurado." } };
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}${path}`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-api-key": key }, body: JSON.stringify(body),
      cache: "no-store", signal: AbortSignal.timeout(15_000),
    });
    return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, unknown> };
  } catch {
    return { status: 599, json: { erro: "O servidor do Gauss não respondeu." } };
  }
}

const motivo = (s: number, j: Record<string, unknown>) =>
  typeof j.erro === "string" ? ({ whatsapp_desconectado: "O WhatsApp da loja está desconectado.", bot_inativo: "O plano do Gauss Bot está inativo.", falha_ao_enviar: "O WhatsApp recusou o envio." } as Record<string, string>)[j.erro] ?? j.erro : `O Gauss respondeu ${s}.`;

/** Manda uma mensagem do WhatsApp da loja para o cliente. `idEvento` (4 a 80 caracteres) evita envio duplicado. */
export async function enviarAoCliente(lojaId: string, telefone: string, texto: string, idEvento: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  const r = await postBot("/mensagem", { loja_id: lojaId, tipo: "aviso", id_evento: idEvento, texto, para: telefone });
  return r.status >= 200 && r.status < 300 ? { ok: true } : { ok: false, erro: motivo(r.status, r.json) };
}

/** Pede ao servidor para o robô parar de responder (ou voltar a responder) numa conversa. O servidor ainda pode não ter a rota (404). */
export async function definirModoConversa(lojaId: string, telefone: string, modo: "robo" | "humano"): Promise<{ suportado: boolean }> {
  const r = await postBot("/conversa/modo", { loja_id: lojaId, contato: telefone, modo });
  return { suportado: r.status >= 200 && r.status < 300 };
}

/** Empurra o nome do atendente para o servidor e confere o que ele guardou (campos que o servidor não conhece são descartados em silêncio).
 *  `sorteio` só é true se o servidor devolveu a lista de nomes: aí o robô sorteia um por conversa. */
export async function enviarNomesAtendente(lojaId: string, nome: string, nomes: string[]): Promise<{ ok: boolean; nomeAplicado: boolean; sorteio: boolean; erro?: string }> {
  const cfgDe = (j: Record<string, unknown>) => ((j.config as Record<string, unknown> | undefined) ?? {});
  const r = await postBot("/instancia/configurar", { loja_id: lojaId, config: { atendente_nome: nome, ...(nomes.length ? { atendente_nomes: nomes } : {}) } });
  if (r.status < 200 || r.status >= 300) return { ok: false, nomeAplicado: false, sorteio: false, erro: motivo(r.status, r.json) };
  const c = cfgDe(r.json);
  const lista = Array.isArray(c.atendente_nomes) ? (c.atendente_nomes as unknown[]) : [];
  return { ok: true, nomeAplicado: String(c.atendente_nome ?? "") === nome, sorteio: nomes.length > 0 && lista.length === nomes.length };
}
