"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { botConfigurar, botFicha, botTestar, GaussBotError, type BotConfig, type BotItem } from "@/lib/gaussbot";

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
  const pix = {
    chave: texto(fd, "pix_chave"), nome: texto(fd, "pix_nome"), cidade: texto(fd, "pix_cidade"), ao_aprovar: fd.get("pix_ao_aprovar") === "on",
  };
  const ignorados = texto(fd, "ignorados").split(/[\n,;]+/).map((n) => n.trim()).filter(Boolean);
  const silencio = Number(texto(fd, "silencio_atendente_min"));
  await aplicar(id, { config: {
    endereco: texto(fd, "endereco"), whatsapp_dono: texto(fd, "whatsapp_dono"), mensagens, agenda, pix, ignorados,
    ...(silencio > 0 ? { silencio_atendente_min: silencio } : {}),
  } }, "Dados e mensagens salvos.");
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
      ...(texto(fd, `foto_${i}`) ? { foto_url: texto(fd, `foto_${i}`) } : {}), // a foto vem da sincronização; editar o texto não a apaga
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
  // regras de agenda (só aparecem no Profissional): o servidor troca o bloco inteiro, então levamos os valores atuais junto
  const regras = ["intervalo_min", "antecedencia_min", "dias_a_frente", "vagas_por_horario", "max_por_cliente"].filter((k) => fd.has(`agenda_${k}`));
  let agenda: Record<string, number> | undefined;
  if (regras.length) {
    const ficha = await botFicha(id).catch(() => null);
    if (!ficha) volta(id, "erro", "O robô ainda não respondeu. Tente de novo em instantes.");
    agenda = { ...ficha!.config.agenda };
    for (const k of regras) {
      const n = Number(texto(fd, `agenda_${k}`));
      if (Number.isFinite(n) && texto(fd, `agenda_${k}`) !== "") agenda[k] = n;
    }
  }
  await aplicar(id, { config: { horarios, ...(agenda ? { agenda } : {}), ...(fd.has("datas_fechadas") ? { datas_fechadas: datas } : {}) } }, "Horários salvos.");
}

/** Copia os produtos ativos do catálogo da loja para o robô (nome, preço e descrição). Mantém os serviços com duração. */
export async function sincronizarCatalogo(fd: FormData) {
  const id = texto(fd, "store");
  const { nivel } = await donoComBot(id); // só o dono, com plano ativo; por isso o admin abaixo é seguro (sempre filtrado por esta loja)
  const { data: produtos, error } = await supabaseAdmin()
    .from("products")
    .select("name,price,description,track_stock,stock,product_images(drive_file_id,position),product_variants(name,price,stock,active,position)")
    .eq("store_id", id)
    .eq("active", true)
    .order("position")
    .limit(300);
  if (error) volta(id, "erro", "Não consegui ler os produtos do catálogo. Tente de novo.");
  const ficha = await botFicha(id).catch(() => null);
  if (!ficha) volta(id, "erro", "O robô ainda não respondeu. Tente de novo em instantes.");
  const servicos = ficha!.config.itens.filter((i) => i.duracao_min > 0);

  // A foto sai pelo endereço público do próprio site (a Evolution baixa daqui); precisa ser https.
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const fotoPublica = base.startsWith("https://");
  type Prod = {
    name: string; price: number | null; description: string | null; track_stock: boolean; stock: number | null;
    product_images: { drive_file_id: string; position: number }[] | null;
    product_variants: { name: string; price: number | null; stock: number | null; active: boolean; position: number }[] | null;
  };
  const doCatalogo: BotItem[] = ((produtos ?? []) as unknown as Prod[]).map((p) => {
    const vars = (p.product_variants ?? []).filter((v) => v.active).sort((a, b) => a.position - b.position);
    const precos = vars.map((v) => (v.price == null ? 0 : Number(v.price))).filter((n) => n > 0);
    const preco = p.price != null && Number(p.price) > 0 ? Number(p.price) : precos.length ? Math.min(...precos) : null;
    const semEstoque = vars.length ? vars.every((v) => v.stock != null && v.stock <= 0) : p.track_stock && (p.stock ?? 0) <= 0;
    // as opções (cor, tamanho) entram na descrição: é por ela que o robô casa "mizuno branco" com o produto certo
    const opcoes = vars.length ? `Opções: ${vars.map((v) => v.name).join(", ")}` : "";
    const foto = [...(p.product_images ?? [])].sort((a, b) => a.position - b.position)[0]?.drive_file_id;
    return {
      nome: String(p.name).slice(0, 80),
      preco,
      descricao: [String(p.description ?? "").trim(), opcoes].filter(Boolean).join(" · ").slice(0, 300),
      duracao_min: 0,
      disponivel: !semEstoque,
      ...(fotoPublica && foto ? { foto_url: `${base}/api/img/${foto}?s=900` } : {}),
    };
  });
  const limite = nivel >= 2 ? 100 : 30;
  const itens = [...servicos, ...doCatalogo].slice(0, limite);
  const comFoto = itens.filter((i) => i.foto_url).length;
  const aviso = !fotoPublica ? " Sem fotos: falta definir NEXT_PUBLIC_SITE_URL com o endereço https do site." : comFoto ? ` ${comFoto} com foto.` : "";
  await aplicar(id, { config: { itens } }, `Catálogo sincronizado: ${itens.length} item(ns) no robô${doCatalogo.length + servicos.length > limite ? ` (limite do seu nível: ${limite})` : ""}.${aviso}`);
}

/** Conversa de teste do dono: o robô responde como responderia no WhatsApp, sem enviar nada a ninguém. */
export async function testarRobo(store: string, texto: string, reiniciar = false):
  Promise<{ respostas: string[]; fotos: string[]; anexos: string[]; erro?: string }> {
  const vazio = { respostas: [], fotos: [], anexos: [] };
  try {
    const { store: loja } = await donoComBot(store); // só o dono, com plano ativo
    const r = await botTestar(store, { sessao: String(loja.owner_id).slice(0, 36), texto: texto.slice(0, 500), reiniciar });
    return { respostas: r.respostas, fotos: r.fotos, anexos: r.anexos };
  } catch (e) {
    if (e instanceof Error && /NEXT_REDIRECT/.test(e.message)) throw e; // redirect() do donoComBot
    return { ...vazio, erro: e instanceof GaussBotError ? e.message : "O servidor do robô não respondeu. Tente de novo." };
  }
}
