import { exigirAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

interface Resgate { promo: string; created_at: string; store_id: string; stores: { name: string; slug: string; owner_id: string } | null }
interface Promo { codigo: string; titulo: string; vagas: number; plano: string; meses_gratis: number | null; ativa: boolean }

export default async function PromocaoAdmin() {
  await exigirAdmin();
  const db = supabaseAdmin();
  const [promos, resgates] = await Promise.all([
    db.from("promocoes").select("codigo,titulo,vagas,plano,meses_gratis,ativa").order("codigo"),
    db.from("promocao_resgates").select("promo,created_at,store_id,stores(name,slug,owner_id)").order("created_at"),
  ]);
  const lista = (promos.data ?? []) as Promo[];
  const rs = (resgates.data ?? []) as unknown as Resgate[];
  const emails = new Map<string, string>();
  await Promise.all([...new Set(rs.map((r) => r.stores?.owner_id).filter((x): x is string => !!x))].map(async (uid) => {
    const { data: u } = await db.auth.admin.getUserById(uid);
    if (u.user?.email) emails.set(uid, u.user.email);
  }));

  return (
    <div>
      <h2>Vagas grátis</h2>
      <p className="muted">Para mudar o número de vagas, o prazo (meses grátis) ou encerrar a promoção, edite a tabela <code>promocoes</code> no Supabase; o contador do site acompanha na hora.</p>
      {(promos.error || resgates.error) && <p className="err">Não consegui ler a promoção. Se as tabelas não existem, rode a migração 018_ofertas_promocao.sql no Supabase.</p>}
      {lista.map((p) => {
        const usadas = rs.filter((r) => r.promo === p.codigo);
        return (
          <section key={p.codigo} className="card" style={{ padding: "16px 18px", marginTop: 14, display: "grid", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <b>{p.titulo}</b>
              <span className="g-pill">{p.ativa ? "Ativa" : "Encerrada"} · {usadas.length} de {p.vagas} vagas</span>
            </div>
            <small className="muted">Plano: {p.plano} · {p.meses_gratis ? `${p.meses_gratis} mês(es) grátis` : "sem prazo definido"}</small>
            {usadas.length === 0 ? <small className="muted">Ninguém garantiu a vaga ainda.</small> : (
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {usadas.map((r) => (
                  <li key={r.store_id}><b>{r.stores?.name ?? "Loja removida"}</b>{r.stores?.slug ? ` (/${r.stores.slug})` : ""} · {emails.get(r.stores?.owner_id ?? "") ?? "e-mail indisponível"} · {new Date(r.created_at).toLocaleDateString("pt-BR")}</li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
