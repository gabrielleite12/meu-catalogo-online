"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { botConfigurar, botFicha, GaussBotError, type BotConfig } from "@/lib/gaussbot";

const DIAS = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];

/** Só o DONO da loja, com plano de bot ATIVO. O Gauss Bot confia na chave, então a checagem é aqui. */
async function donoComBot(storeId: string) {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: store } = await supabase.from("stores").select("id,name,owner_id").eq("id", storeId).maybeSingle();
  if (!store || store.owner_id !== data.user.id) redirect("/painel");
  const { data: sub } = await supabaseAdmin().from("assinaturas").select("status, planos(bot_nivel)").eq("store_id", storeId).maybeSingle();
  const nivel = (sub?.planos as unknown as { bot_nivel: number } | null)?.bot_nivel ?? 0;
  if (sub?.status !== "ativo" || !nivel) redirect(`/painel/${storeId}/bot?erro=${encodeURIComponent("Contrate e pague um plano com o Gauss Bot para configurar o robô.")}`);
  return { store, nivel };
}

const volta = (id: string, k: "ok" | "erro", msg: string): never =>
  redirect(`/painel/${id}/bot/configurar?${k}=${encodeURIComponent(msg)}`);

async function aplicar(id: string, patch: { segmento?: string; config?: Partial<BotConfig> }, ok: string): Promise<never> {
  await donoComBot(id);
  try {
    await botConfigurar(id, patch);
  } catch (e) {
    const msg = e instanceof GaussBotError ? e.message.replace(/^recurso_nivel: /, "Não incluso no seu nível: ") : "O servidor do robô não respondeu. Tente de novo.";
    volta(id, "erro", msg);
  }
  revalidatePath(`/painel/${id}/bot/configurar`);
  return volta(id, "ok", ok);
}

const texto = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function aplicarModelo(fd: FormData) {
  const id = texto(fd, "store");
  const segmento = texto(fd, "segmento");
  if (!segmento) volta(id, "erro", "Escolha um modelo.");
  await aplicar(id, { segmento }, "Modelo aplicado. Confira os textos, preços e horários.");
}

export async function salvarNegocio(fd: FormData) {
  const id = texto(fd, "store");
  const { nivel } = await donoComBot(id);
  const ficha = await botFicha(id).catch(() => null);
  const mensagens = { ...(ficha?.config.mensagens ?? {}) };
  for (const k of Object.keys(mensagens)) if (fd.has(`msg_${k}`)) mensagens[k] = texto(fd, `msg_${k}`);
  const agenda = { ...(ficha?.config.agenda ?? {}) };
  if (nivel >= 2 && fd.has("lembrete_horas")) agenda.lembrete_horas = Number(texto(fd, "lembrete_horas") || 0);
  await aplicar(id, { config: { endereco: texto(fd, "endereco"), whatsapp_dono: texto(fd, "whatsapp_dono"), mensagens, agenda } }, "Dados e mensagens salvos.");
}

/** Endereço público do catálogo da loja (o robô envia este link ao cliente). */
export async function linkDoCatalogo(storeId: string): Promise<string> {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const { data } = await supabaseAdmin().from("stores").select("slug").eq("id", storeId).maybeSingle();
  return base && data?.slug ? `${base}/${data.slug}` : "";
}

/** Nome do atendente virtual, modalidade (texto / entende áudio / responde com voz) e IA de conversa. */
export async function salvarAtendente(fd: FormData) {
  const id = texto(fd, "store");
  await donoComBot(id);
  const modalidade = texto(fd, "modalidade") || "texto";
  const catalogo_url = await linkDoCatalogo(id);
  await aplicar(id, { config: {
    atendente_nome: texto(fd, "atendente_nome"),
    modalidade: modalidade as BotConfig["modalidade"],
    catalogo_url,
    ia: { ativa: fd.get("ia_ativa") === "on", instrucoes: texto(fd, "ia_instrucoes") },
    pedidos: { avisos: fd.get("ped_avisos") === "on", avaliacao: fd.get("ped_aval") === "on" },
  } }, "Atendente virtual salvo.");
}

export async function salvarMenu(fd: FormData) {
  const id = texto(fd, "store");
  const menu = [];
  for (let i = 0; i < 9; i++) {
    const titulo = texto(fd, `titulo_${i}`);
    const acao = texto(fd, `acao_${i}`);
    if (titulo && acao) menu.push({ titulo, acao, texto: texto(fd, `texto_${i}`) });
  }
  await aplicar(id, { config: { menu } }, "Menu salvo.");
}

export async function salvarItens(fd: FormData) {
  const id = texto(fd, "store");
  const itens = [];
  for (let i = 0; i < 100; i++) {
    if (!fd.has(`nome_${i}`)) break;
    const nome = texto(fd, `nome_${i}`);
    if (!nome) continue;
    const preco = texto(fd, `preco_${i}`);
    itens.push({
      ...(texto(fd, `id_${i}`) ? { id: texto(fd, `id_${i}`) } : {}),
      nome,
      preco: preco === "" ? null : Number(preco.replace(/\./g, "").replace(",", ".")),
      descricao: texto(fd, `descricao_${i}`),
      duracao_min: Number(texto(fd, `duracao_${i}`) || 0),
      disponivel: fd.get(`disp_${i}`) === "on",
    });
  }
  await aplicar(id, { config: { itens } }, "Produtos e serviços salvos.");
}

export async function salvarHorarios(fd: FormData) {
  const id = texto(fd, "store");
  const horarios: Record<string, string[][]> = {};
  for (const d of DIAS) {
    horarios[d] = [];
    for (const n of [1, 2]) {
      const a = texto(fd, `${d}_a${n}`);
      const b = texto(fd, `${d}_f${n}`);
      if (a && b) horarios[d].push([a, b]);
    }
  }
  const datas = texto(fd, "datas_fechadas").split(/[\s,;]+/).filter(Boolean);
  await aplicar(id, { config: { horarios, ...(fd.has("datas_fechadas") ? { datas_fechadas: datas } : {}) } }, "Horários salvos.");
}

/** Copia os produtos ativos do catálogo da loja para o robô (nome, preço e descrição). Mantém os serviços com duração. */
export async function sincronizarCatalogo(fd: FormData) {
  const id = texto(fd, "store");
  const { nivel } = await donoComBot(id);
  const supabase = await supabaseServer();
  const { data: produtos } = await supabase
    .from("products")
    .select("name,price,description,active")
    .eq("store_id", id)
    .eq("active", true)
    .order("position")
    .limit(200);
  const ficha = await botFicha(id).catch(() => null);
  if (!ficha) volta(id, "erro", "O robô ainda não respondeu. Tente de novo em instantes.");
  const servicos = ficha!.config.itens.filter((i) => i.duracao_min > 0);
  const doCatalogo = (produtos ?? []).map((p) => ({
    nome: String(p.name).slice(0, 80),
    preco: p.price == null ? null : Number(p.price),
    descricao: String(p.description ?? "").slice(0, 300),
    duracao_min: 0,
    disponivel: true,
  }));
  const limite = nivel >= 2 ? 100 : 30;
  const itens = [...servicos, ...doCatalogo].slice(0, limite);
  await aplicar(id, { config: { itens } }, `Catálogo sincronizado: ${itens.length} item(ns) no robô${doCatalogo.length + servicos.length > limite ? ` (limite do seu nível: ${limite})` : ""}.`);
}
