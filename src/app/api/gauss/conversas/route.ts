import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 30;

// O servidor do Gauss Bot entrega aqui cada mensagem (do cliente, do robô e do dono) para a tela de Atendimentos.
// Autenticação: header x-api-key = GAUSS_BOT_API_KEY (a mesma chave do resto da integração, com 24+ caracteres).
// Não passa pelo login (o middleware só cobre /painel, /conta e /admin). Pode repetir o envio: `id_externo` evita duplicar.
// Contrato e exemplos: docs/gauss-conversas.md

const sameKey = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = ["texto", "audio", "imagem", "documento", "sistema"];

type Ev = {
  loja_id?: unknown; telefone?: unknown; nome?: unknown; direcao?: unknown; autor?: unknown; tipo?: unknown;
  texto?: unknown; id_externo?: unknown; atendente?: unknown; ts?: unknown; precisa_humano?: unknown;
};

/** Aceita segundos, milissegundos ou texto ISO; datas absurdas viram "agora". */
function quando(ts: unknown): string {
  const now = Date.now();
  let ms = NaN;
  if (typeof ts === "number") ms = ts < 1e11 ? ts * 1000 : ts;
  else if (typeof ts === "string" && ts) ms = /^\d+$/.test(ts) ? (Number(ts) < 1e11 ? Number(ts) * 1000 : Number(ts)) : Date.parse(ts);
  if (!isFinite(ms) || ms > now + 5 * 60_000 || ms < now - 2 * 365 * 86_400_000) ms = now;
  return new Date(ms).toISOString();
}
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(req: NextRequest) {
  const key = process.env.GAUSS_BOT_API_KEY ?? "";
  if (key.length < 24 || !sameKey(req.headers.get("x-api-key") ?? "", key)) return NextResponse.json({ error: "não autorizado" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as (Ev & { eventos?: Ev[] }) | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  const eventos: Ev[] = Array.isArray(body.eventos) ? body.eventos.slice(0, 50) : [body];

  const db = supabaseAdmin();
  let gravadas = 0, repetidas = 0;
  const ignoradas: { i: number; motivo: string }[] = [];

  for (const [i, e] of eventos.entries()) {
    const loja = str(e.loja_id, 40), fone = str(e.telefone, 30).replace(/\D/g, "");
    const direcao = e.direcao === "out" ? "out" : e.direcao === "in" ? "in" : "";
    if (!UUID.test(loja)) { ignoradas.push({ i, motivo: "loja_id inválido" }); continue; }
    if (fone.length < 8 || fone.length > 15) { ignoradas.push({ i, motivo: "telefone inválido" }); continue; }
    if (!direcao) { ignoradas.push({ i, motivo: "direcao deve ser in ou out" }); continue; }
    const autor = ["cliente", "robo", "dono"].includes(String(e.autor)) ? String(e.autor) : direcao === "in" ? "cliente" : "robo";
    if ((direcao === "in") !== (autor === "cliente")) { ignoradas.push({ i, motivo: "autor não combina com a direção" }); continue; }
    const tipo = KINDS.includes(String(e.tipo)) ? String(e.tipo) : "texto";
    const texto = str(e.texto, 4000);
    if (!texto && tipo === "texto") { ignoradas.push({ i, motivo: "mensagem vazia" }); continue; }

    const { data, error } = await db.rpc("bot_registrar_mensagem", {
      p_store: loja, p_contact: fone, p_name: str(e.nome, 80), p_direction: direcao, p_author: autor, p_kind: tipo, p_body: texto || null,
      p_external: str(e.id_externo, 120), p_attendant: str(e.atendente, 40), p_at: quando(e.ts), p_needs_human: e.precisa_humano === true,
    });
    if (error) {
      // 23503 = a loja não existe; qualquer outro erro é nosso (ex.: migração 017 não aplicada): avisa o servidor para tentar de novo depois
      if (error.code === "23503") { ignoradas.push({ i, motivo: "loja desconhecida" }); continue; }
      return NextResponse.json({ error: "falha ao gravar", gravadas, repetidas, ignoradas }, { status: 500 });
    }
    if (data) gravadas++; else repetidas++;
  }
  return NextResponse.json({ ok: true, gravadas, repetidas, ignoradas });
}
