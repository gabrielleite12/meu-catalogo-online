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
export interface BotItem { id?: string; nome: string; preco: number | null; descricao: string; duracao_min: number; disponivel: boolean }
export interface BotConfig {
  endereco: string;
  whatsapp_dono: string;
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
  niveis: Record<string, { nome: string; acoes: string[]; max_itens: number; lembretes: boolean; datas_fechadas: boolean }>;
  acoes: Record<string, string>;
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
