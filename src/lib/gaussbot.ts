// Somente servidor. Fala com a API do Gauss Bot (servidor de casa, exposta só nessa rota por Tailscale Funnel).
// Contrato: ver INTEGRACAO.md (rotas /instancia/*). GAUSS_BOT_URL e GAUSS_BOT_API_KEY ficam só na Vercel.
// O servidor confia na chave: quem chama TEM que conferir antes que o usuário é o dono da loja e que o plano está ativo.

export interface BotStatus {
  status: "conectado" | "conectando" | "desconectado" | "inexistente" | "aguardando_qr";
  pausada?: boolean;
  qrcode_base64?: string;
  pairing_code?: string;
}

export interface MenuItem { titulo: string; acao: string; texto: string }
export interface BotItem { id?: string; nome: string; preco: number | null; descricao: string; duracao_min: number; disponivel: boolean; foto_url?: string }
export interface BotConfig {
  endereco: string;
  whatsapp_dono: string;
  atendente_nome: string;
  modalidade: "texto" | "audio" | "voz";
  catalogo_url: string;
  ia: { ativa: boolean; instrucoes: string };
  pedidos: { avisos: boolean; avaliacao: boolean };
  pix: { chave: string; nome: string; cidade: string; ao_aprovar: boolean };
  /** Números que o robô nunca atende nem avisa (DDI + DDD + número). */
  ignorados: string[];
  mensagens: Record<string, string>;
  menu: MenuItem[];
  itens: BotItem[];
  horarios: Record<string, string[][]>;
  datas_fechadas: string[];
  agenda: Record<string, number>;
  silencio_atendente_min: number;
}
export interface BotFicha { loja_id: string; nome: string; tipo: string; nivel: number; ativo: boolean; config: BotConfig; pendencias: string[] }
export interface BotModelos {
  niveis: Record<string, { nome: string; acoes: string[]; max_itens: number; lembretes: boolean; datas_fechadas: boolean; ia: boolean; modalidades: string[] }>;
  acoes: Record<string, string>;
  modalidades: Record<string, string>;
  segmentos: Record<string, { nome: string; tipo: string; itens: string[] }>;
}

export class GaussBotError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function call<T>(path: string, body: unknown): Promise<T> {
  const base = process.env.GAUSS_BOT_URL;
  const key = process.env.GAUSS_BOT_API_KEY;
  if (!base || !key) throw new GaussBotError("Gauss Bot não configurado.", 503);
  const res = await fetch(`${base.replace(/\/$/, "")}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000), // a internet de casa pode cair
  });
  const json = (await res.json().catch(() => ({}))) as T & { erro?: string };
  if (!res.ok) throw new GaussBotError(json.erro ?? `Gauss Bot respondeu ${res.status}`, res.status);
  return json;
}

export const botConnect = (lojaId: string, opts: { telefone?: string; nome?: string; nivel?: number } = {}) =>
  call<BotStatus>("/instancia/conectar", {
    loja_id: lojaId,
    plano_bot_ativo: true,
    nivel: opts.nivel ?? 1,
    ...(opts.telefone ? { telefone: opts.telefone } : {}),
    ...(opts.nome ? { nome: opts.nome } : {}),
  });

export const botStatus = (lojaId: string) => call<BotStatus>("/instancia/status", { loja_id: lojaId });

/** Corta o bot da loja (inadimplência = "pausar"; cancelamento = "desconectar"). */
export const botPause = (lojaId: string, acao: "pausar" | "desconectar" | "remover", motivo?: string) =>
  call<{ bot_ativo: boolean }>("/instancia/pausar", { loja_id: lojaId, acao, motivo });

export const botModelos = () => call<BotModelos>("/instancia/modelos", {});
export const botFicha = (lojaId: string) => call<BotFicha>("/instancia/config", { loja_id: lojaId });
export const botConfigurar = (lojaId: string, patch: { segmento?: string; nome?: string; config?: Partial<BotConfig> }) =>
  call<BotFicha>("/instancia/configurar", { loja_id: lojaId, ...patch });

/** Avisa o dono pelo próprio robô (ex.: pedido novo). `idEvento` único evita aviso duplicado. */
export const botAvisar = (lojaId: string, idEvento: string, texto: string, para?: string) =>
  call<{ ok: boolean }>("/mensagem", { loja_id: lojaId, tipo: "pedido", id_evento: idEvento, texto, ...(para ? { para } : {}) });

/** Conversa de teste: o robô responde como no WhatsApp, mas nada é enviado a ninguém. */
export interface BotTesteResposta { ok: boolean; respostas: string[]; fotos: string[]; anexos: string[]; avisos_dono: string[] }
export const botTestar = (lojaId: string, p: { texto?: string; sessao: string; reiniciar?: boolean }) =>
  call<BotTesteResposta>("/instancia/testar", { loja_id: lojaId, ...p });

/** Horários marcados pelo robô (já sem os de teste e os cancelados). `inicio` e `fim` vêm como "AAAA-MM-DDTHH:MM". */
export interface BotAgendamento { id: number; cliente: string; telefone: string; servico: string; inicio: string; fim: string; origem: string }
export const botAgenda = (lojaId: string) =>
  call<{ loja_id: string; agendamentos: BotAgendamento[] }>("/instancia/agenda", { loja_id: lojaId });

export type PedidoEvento = "novo" | "aprovado" | "enviado" | "agendado" | "finalizado" | "cancelado" | "devolvido";
export interface PedidoPayload {
  pedidoId: string;
  codigo: number;
  evento: PedidoEvento;
  telefone: string;
  cliente: string;
  total: number | null;
  itens: { nome: string; qty: number }[];
  previsao?: string;
  motivo?: string;
  retirada?: boolean;
  /** Quem fez a mudança: se foi o próprio cliente, o robô não o avisa do que ele acabou de fazer. */
  origem: "loja" | "cliente";
}

/** Conta ao robô o que aconteceu com um pedido: ele avisa o cliente pelo WhatsApp e, depois de finalizado, pede a nota. */
export const botPedidoEvento = (lojaId: string, p: PedidoPayload) =>
  call<{ ok: boolean; avisado: boolean; motivo?: string }>("/pedido/evento", {
    loja_id: lojaId, pedido_id: p.pedidoId, codigo: p.codigo, evento: p.evento, telefone: p.telefone, cliente: p.cliente,
    total: p.total, itens: p.itens, previsao: p.previsao ?? "", motivo: p.motivo ?? "", retirada: !!p.retirada, origem: p.origem,
  });
