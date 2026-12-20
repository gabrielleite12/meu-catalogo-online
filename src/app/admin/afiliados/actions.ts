"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { brl } from "@/lib/utils";

const volta = (k: "ok" | "erro", msg: string): never => redirect(`/admin/afiliados?${k}=${encodeURIComponent(msg)}`);
const uuid = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "");
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? s : "";
};

// Server Actions são endpoints públicos: cada uma confere o administrador antes de fazer qualquer coisa.

/** Marca como pagas as comissões já liberadas (fora da carência) do afiliado. Chame depois de fazer o Pix. */
export async function marcarRepasse(fd: FormData) {
  await exigirAdmin();
  const id = uuid(fd.get("afiliado"));
  if (!id) volta("erro", "Afiliado inválido.");
  // "ate" é o instante em que a tela foi montada: só entra o que o dono viu como disponível.
  const ate = new Date(String(fd.get("ate") ?? ""));
  const { data, error } = await supabaseAdmin().rpc("pagar_comissoes", { p_afiliado: id, p_ate: (Number.isNaN(ate.getTime()) ? new Date() : ate).toISOString() });
  if (error) volta("erro", "Não foi possível marcar o repasse: " + error.message);
  revalidatePath("/admin/afiliados");
  volta("ok", Number(data) > 0 ? `Repasse de ${brl(Number(data))} registrado.` : "Nada disponível para repasse (tudo em carência ou já pago).");
}

/** Muda o percentual (só vale para pagamentos futuros) e liga/desliga o afiliado. */
export async function atualizarAfiliado(fd: FormData) {
  await exigirAdmin();
  const id = uuid(fd.get("afiliado"));
  const pct = Number(String(fd.get("pct") ?? "").replace(",", "."));
  if (!id || !Number.isFinite(pct) || pct < 0 || pct > 100) volta("erro", "Percentual inválido (de 0 a 100).");
  const { error } = await supabaseAdmin()
    .from("afiliados")
    .update({ comissao_pct: Math.round(pct * 100) / 100, ativo: fd.get("ativo") === "on" })
    .eq("id", id);
  if (error) volta("erro", "Não foi possível salvar: " + error.message);
  revalidatePath("/admin/afiliados");
  volta("ok", "Afiliado atualizado.");
}
