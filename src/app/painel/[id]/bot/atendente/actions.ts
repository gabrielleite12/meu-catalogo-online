"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ownerCtx } from "@/lib/gestao/server";
import { enviarNomesAtendente } from "@/lib/gauss/conversas";

const clean = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 40);

export async function salvarAtendente(fd: FormData) {
  const id = String(fd.get("store") ?? "");
  const back = (k: "ok" | "erro", msg: string): never => redirect(`/painel/${id}/bot/atendente?${k}=${encodeURIComponent(msg)}`);
  const { supabase } = await ownerCtx(id);
  const mode = ["fixo", "sorteio", "sem"].includes(String(fd.get("mode"))) ? (String(fd.get("mode")) as "fixo" | "sorteio" | "sem") : "fixo";
  const fixed = clean(String(fd.get("fixed") ?? ""));
  const names = [...new Set(String(fd.get("names") ?? "").split(/[\n,;]+/).map(clean).filter(Boolean))].slice(0, 10);

  if (mode === "fixo" && !fixed) back("erro", "Escreva o nome do atendente.");
  if (mode === "sorteio" && names.length < 2) back("erro", "Para sortear, informe pelo menos 2 nomes (um por linha).");

  const { error } = await supabase.from("bot_prefs").upsert(
    { store_id: id, name_mode: mode, names: mode === "sorteio" ? names : fixed ? [fixed] : [], updated_at: new Date().toISOString() }, { onConflict: "store_id" },
  );
  if (error) back("erro", /does not exist|schema cache/i.test(error.message) ? "Rode a migração 017_gauss_conversas.sql no Supabase antes de salvar." : error.message);

  // o que o robô realmente usa hoje: um nome (o primeiro da lista, no sorteio) ou nenhum
  const nome = mode === "sem" ? "" : mode === "fixo" ? fixed : names[0];
  const r = await enviarNomesAtendente(id, nome, mode === "sorteio" ? names : []);
  revalidatePath(`/painel/${id}/bot/atendente`);
  if (!r.ok) back("erro", `Salvei a preferência, mas não consegui avisar o robô: ${r.erro ?? "tente de novo em instantes"}. Ela vale assim que o robô responder.`);
  if (mode === "sorteio" && !r.sorteio) back("ok", `Salvo. O servidor do Gauss ainda não sorteia nomes por conversa: por enquanto o robô usa “${names[0]}”. O sorteio liga sozinho quando o servidor for atualizado.`);
  back("ok", mode === "sem" ? "Salvo. O robô se apresenta como assistente virtual, sem nome." : mode === "sorteio" ? "Salvo. Cada conversa nova sorteia um dos nomes." : `Salvo. O robô se apresenta como ${fixed}.`);
}
