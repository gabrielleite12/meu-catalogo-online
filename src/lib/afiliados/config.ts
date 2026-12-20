// Regras e funções puras do programa de afiliados (sem acesso a banco: pode ser usado em qualquer lugar).

/** Percentual padrão de quem se cadastra. Mantenha igual ao `default` de afiliados.comissao_pct na migração 020. */
export const COMISSAO_PADRAO = 20;
/** Dias entre o pagamento do cliente e a comissão ficar disponível (cobre estorno/chargeback). */
export const CARENCIA_DIAS = 7;
/** Valor mínimo acumulado para o dono do sistema fazer o repasse por Pix. */
export const PAGAMENTO_MINIMO = 30;

export const COOKIE_REF = "vz_ref";
export const COOKIE_PLANO = "vz_plano";
export const COOKIE_REF_DIAS = 60;
export const COOKIE_PLANO_DIAS = 14;

/** Código válido: 4 a 12 letras/números, em maiúsculas. Devolve null se não servir. */
export function normalizarCodigo(v: string | null | undefined): string | null {
  const c = String(v ?? "").trim().toUpperCase();
  return /^[A-Z0-9]{4,12}$/.test(c) ? c : null;
}

/** Código do plano: só minúsculas, números e "_" (ex.: gauss_pro). */
export function normalizarPlano(v: string | null | undefined): string | null {
  const c = String(v ?? "").trim().toLowerCase();
  return /^[a-z0-9_]{2,40}$/.test(c) ? c : null;
}

const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ";

/** Sugestão de código: até 6 letras do nome + 3 números (ex.: "João Silva" -> JOAOSI482). Sorteie de novo se já existir. */
export function gerarCodigo(nome: string, sorteio: (max: number) => number = (max) => Math.floor(Math.random() * max)): string {
  let base = nome.normalize("NFD").replace(/[^a-zA-Z]/g, "").toUpperCase().slice(0, 6);
  while (base.length < 3) base += ALFABETO[sorteio(ALFABETO.length)];
  const num = String(sorteio(1000)).padStart(3, "0");
  return base + num;
}

/** Quanto o afiliado ganha por pagamento (arredonda para centavos). */
export const comissaoDe = (valor: number, pct: number) => Math.round(valor * pct) / 100;

/** Link de venda: /r/CODIGO leva para /planos; com plano, já deixa o plano sugerido; "gauss" leva à página do robô. */
export function linkDeVenda(site: string, codigo: string, destino?: string) {
  return `${site.replace(/\/$/, "")}/r/${codigo}${destino ? `?p=${encodeURIComponent(destino)}` : ""}`;
}

/** Texto pronto para o afiliado mandar no WhatsApp. */
export function mensagemWhats(o: { nome: string; preco: number; link: string; bot: boolean }) {
  const preco = o.preco.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return o.bot
    ? `Oi! Conhece o ${o.nome} do Vitrine Zap? É um robô que atende seus clientes no WhatsApp, mostra produtos e recebe pedidos por você. Custa ${preco}/mês e você cancela quando quiser. Veja aqui: ${o.link}`
    : `Oi! Conhece o ${o.nome} do Vitrine Zap? Seu catálogo online com link próprio e pedidos pelo WhatsApp, por ${preco}/mês. Veja aqui: ${o.link}`;
}

export type SituacaoComissao = "carencia" | "disponivel" | "paga" | "cancelada" | "estornada";

/** Estado de uma comissão para exibir: "aguardando" vira carência ou disponível conforme a data. */
export function situacaoComissao(c: { status: string; liberada_em: string }, agora = new Date()): SituacaoComissao {
  if (c.status === "paga" || c.status === "cancelada" || c.status === "estornada") return c.status;
  return new Date(c.liberada_em).getTime() <= agora.getTime() ? "disponivel" : "carencia";
}

export const ROTULO_SITUACAO: Record<SituacaoComissao, string> = {
  carencia: "Em carência",
  disponivel: "Disponível",
  paga: "Paga",
  cancelada: "Cancelada (estorno)",
  estornada: "Estornada após o repasse",
};
