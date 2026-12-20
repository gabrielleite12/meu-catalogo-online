"use server";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { gerarCodigo } from "@/lib/afiliados/config";

/** Cadastra o usuário logado como afiliado: gera o código, guarda o Pix e o aceite das regras. */
export async function virarAfiliado(_: unknown, fd: FormData): Promise<{ error?: string }> {
  const { data } = await (await supabaseServer()).auth.getUser();
  const user = data.user;
  if (!user) redirect("/login?next=/seja-afiliado");

  const nome = String(fd.get("nome") ?? "").trim();
  const pix = String(fd.get("chave_pix") ?? "").trim();
  if (nome.length < 2 || nome.length > 80) return { error: "Informe seu nome (de 2 a 80 letras)." };
  if (pix && (pix.length < 5 || pix.length > 140)) return { error: "A chave Pix parece incompleta. Confira ou deixe em branco por enquanto." };
  if (fd.get("aceito") !== "on") return { error: "Marque que leu e aceita as regras do programa." };

  const db = supabaseAdmin();
  const { data: ja } = await db.from("afiliados").select("id").eq("user_id", user.id).maybeSingle();
  if (ja) redirect("/afiliado");

  // O código é único: se alguém pegou o mesmo, sorteia outro número.
  for (let i = 0; i < 6; i++) {
    const { error } = await db.from("afiliados").insert({ user_id: user.id, nome, codigo: gerarCodigo(nome), chave_pix: pix || null });
    if (!error) redirect("/afiliado?bemvindo=1");
    if (error.code === "23505" && (await db.from("afiliados").select("id").eq("user_id", user.id).maybeSingle()).data) redirect("/afiliado"); // duplo clique
    if (error.code !== "23505") {
      console.error("[afiliados] virarAfiliado", error.message);
      return { error: "Não foi possível concluir o cadastro agora. Tente de novo." };
    }
  }
  return { error: "Não foi possível gerar seu código. Tente de novo." };
}
