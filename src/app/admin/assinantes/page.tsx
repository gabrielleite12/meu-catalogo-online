import { exigirAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { brl } from "@/lib/utils";

export const dynamic = "force-dynamic";

interface Linha {
  store_id: string;
  plano: string;
  status: string;
  valor: number | null;
  ativo_ate: string | null;
  created_at: string;
  stores: { name: string; slug: string; owner_id: string } | null;
  planos: { nome: string; bot_nivel: number } | null;
}

const ROTULO: Record<string, string> = { pendente: "Aguardando pagamento", ativo: "Ativo", inadimplente: "Em atraso", cancelado: "Cancelado" };

export default async function AssinantesPage() {
  await exigirAdmin();
  const db = supabaseAdmin();
  const { data } = await db
    .from("assinaturas")
    .select("store_id,plano,status,valor,ativo_ate,created_at,stores(name,slug,owner_id),planos(nome,bot_nivel)")
    .order("created_at", { ascending: false })
    .limit(500);
  const linhas = (data ?? []) as unknown as Linha[];

  // e-mail de cada dono (só no servidor, só para o administrador)
  const donos = [...new Set(linhas.map((l) => l.stores?.owner_id).filter((x): x is string => !!x))];
  const emails = new Map<string, string>();
  await Promise.all(
    donos.map(async (uid) => {
      const { data: u } = await db.auth.admin.getUserById(uid);
      if (u.user?.email) emails.set(uid, u.user.email);
    }),
  );

  const ativos = linhas.filter((l) => l.status === "ativo");
  const receitaMensal = ativos.reduce((s, l) => s + Number(l.valor ?? 0), 0);
  const comBot = ativos.filter((l) => (l.planos?.bot_nivel ?? 0) > 0).length;
  const atrasados = linhas.filter((l) => l.status === "inadimplente");
  const emRisco = atrasados.reduce((s, l) => s + Number(l.valor ?? 0), 0);

  const card = (titulo: string, valor: string, nota?: string) => (
    <div className="card" style={{ padding: "14px 18px" }}>
      <small className="muted">{titulo}</small>
      <div style={{ fontSize: 24, fontWeight: 700 }}>{valor}</div>
      {nota && <small className="muted">{nota}</small>}
    </div>
  );

  return (
    <div>
      <h2>Assinantes e receita</h2>
      <p className="muted">Visível só para os e-mails em ADMIN_EMAILS. A receita é a soma das assinaturas ativas (mensal).</p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, margin: "16px 0 24px" }}>
        {card("Receita mensal", brl(receitaMensal), `${ativos.length} assinatura(s) ativa(s)`)}
        {card("Bots ativos", String(comBot), "planos com Gauss Bot pagos")}
        {card("Em atraso", String(atrasados.length), `${brl(emRisco)} por mês em risco`)}
        {card("Total de assinaturas", String(linhas.length))}
      </div>

      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "left" }}>
              <th>Loja</th><th>Dono</th><th>Plano</th><th>Situação</th><th>Valor</th><th>Pago até</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.store_id}>
                <td>{l.stores ? <a href={`/${l.stores.slug}`} target="_blank" rel="noreferrer">{l.stores.name}</a> : "—"}</td>
                <td>{l.stores ? emails.get(l.stores.owner_id) ?? "—" : "—"}</td>
                <td>{l.planos?.nome ?? l.plano}</td>
                <td>{ROTULO[l.status] ?? l.status}</td>
                <td>{brl(Number(l.valor ?? 0))}</td>
                <td>{l.ativo_ate ? new Date(l.ativo_ate).toLocaleDateString("pt-BR") : "—"}</td>
              </tr>
            ))}
            {!linhas.length && <tr><td colSpan={6} className="muted">Nenhuma assinatura ainda.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
