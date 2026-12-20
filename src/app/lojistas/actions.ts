"use server";
import { redirect } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

const t = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);

/** Pedido de chatbot sob medida, vindo da página de apresentação. Qualquer pessoa pode enviar; só o servidor grava (service role). */
export async function pedirChatbot(fd: FormData) {
  const go = (r: string): never => redirect(`/lojistas?pedido=${r}#sob-medida`);
  if (t(fd, "site", 100)) go("ok"); // campo-isca que só robôs preenchem: finge que deu certo
  const nome = t(fd, "nome", 80), contato = t(fd, "contato", 120), descricao = t(fd, "descricao", 1500);
  const digitos = contato.replace(/\D/g, "");
  if (nome.length < 2 || descricao.length < 15 || !(digitos.length >= 10 || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contato))) go("invalido");

  const db = supabaseAdmin();
  // no máximo 3 pedidos por contato em 24 h (evita enchente de mensagens)
  const { count } = await db.from("chatbot_pedidos").select("id", { count: "exact", head: true }).eq("contato", contato).gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= 3) go("repetido");

  const { data } = await (await supabaseServer()).auth.getUser();
  const { error } = await db.from("chatbot_pedidos").insert({
    nome, contato, descricao, segmento: t(fd, "segmento", 60) || null, orcamento: t(fd, "orcamento", 60) || null, user_id: data.user?.id ?? null,
  });
  go(error ? "erro" : "ok");
}
