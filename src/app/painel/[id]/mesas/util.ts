export const MIGRATION_SALAO = "As tabelas do Salão ainda não existem no banco: rode a migração 019_salao_mesas.sql no SQL Editor do Supabase.";

/** "12,50", "1.234,56", "12.5" ou número → número (0 se vazio ou inválido). */
export function num(v: unknown): number {
  let s = String(v ?? "").trim();
  if (!s) return 0;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}
