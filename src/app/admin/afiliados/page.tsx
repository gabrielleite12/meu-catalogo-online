import { exigirAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase/admin";
import SubmitButton from "@/components/SubmitButton";
import { brl } from "@/lib/utils";
import { PAGAMENTO_MINIMO, situacaoComissao } from "@/lib/afiliados/config";
import { atualizarAfiliado, marcarRepasse } from "./actions";

export const dynamic = "force-dynamic";

interface Af { id: string; user_id: string; nome: string; codigo: string; chave_pix: string | null; comissao_pct: number; ativo: boolean; cliques: number; created_at: string }
interface Com { afiliado_id: string; valor: number; status: string; liberada_em: string }

export default async function AdminAfiliadosPage({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  await exigirAdmin();
  const sp = await searchParams;
  const db = supabaseAdmin();
  const [{ data: afs }, { data: coms }, { data: inds }] = await Promise.all([
    db.from("afiliados").select("id,user_id,nome,codigo,chave_pix,comissao_pct,ativo,cliques,created_at").order("created_at", { ascending: false }).limit(500),
    db.from("comissoes").select("afiliado_id,valor,status,liberada_em").limit(20000),
    db.from("indicacoes").select("afiliado_id").limit(20000),
  ]);
  const afiliados = (afs ?? []) as Af[];
  const comissoes = ((coms ?? []) as Com[]).map((c) => ({ ...c, valor: Number(c.valor) }));

  const emails = new Map<string, string>();
  await Promise.all(
    afiliados.map(async (a) => {
      const { data: u } = await db.auth.admin.getUserById(a.user_id);
      if (u.user?.email) emails.set(a.user_id, u.user.email);
    }),
  );

  const agora = new Date();
  const linhas = afiliados.map((a) => {
    const minhas = comissoes.filter((c) => c.afiliado_id === a.id);
    const soma = (s: string) => minhas.filter((c) => situacaoComissao(c, agora) === s).reduce((t, c) => t + c.valor, 0);
    return {
      a,
      indicados: (inds ?? []).filter((i) => i.afiliado_id === a.id).length,
      carencia: soma("carencia"),
      disponivel: soma("disponivel"),
      paga: soma("paga"),
      estornada: soma("estornada"),
    };
  });
  const totalDisponivel = linhas.reduce((t, l) => t + l.disponivel, 0);
  const totalCarencia = linhas.reduce((t, l) => t + l.carencia, 0);
  const totalPago = linhas.reduce((t, l) => t + l.paga, 0);

  const card = (titulo: string, valor: string, nota?: string) => (
    <div className="card" style={{ padding: "14px 18px" }}>
      <small className="muted">{titulo}</small>
      <div style={{ fontSize: 24, fontWeight: 700 }}>{valor}</div>
      {nota && <small className="muted">{nota}</small>}
    </div>
  );

  return (
    <div>
      <h2>Afiliados e comissões</h2>
      <p className="muted">
        Visível só para os e-mails em ADMIN_EMAILS. Faça o Pix para a chave do afiliado e depois clique em “Marcei o Pix como feito”: isso marca como
        pagas as comissões já liberadas (fora da carência). Repasse sugerido a partir de {brl(PAGAMENTO_MINIMO)}.
      </p>
      {sp.ok && <p className="ok">✓ {sp.ok}</p>}
      {sp.erro && <p className="err">{sp.erro}</p>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, margin: "16px 0 24px" }}>
        {card("Afiliados", String(afiliados.length), `${afiliados.filter((a) => a.ativo).length} ativo(s)`)}
        {card("A repassar agora", brl(totalDisponivel), "comissões já liberadas")}
        {card("Em carência", brl(totalCarencia), "ainda podem ser estornadas")}
        {card("Já repassado", brl(totalPago))}
      </div>

      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "left" }}>
              <th>Afiliado</th><th>Pix</th><th>Indicados</th><th>Disponível</th><th>Carência</th><th>Pago</th><th>Comissão</th><th>Repasse</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map(({ a, indicados, carencia, disponivel, paga, estornada }) => (
              <tr key={a.id} style={{ verticalAlign: "top", opacity: a.ativo ? 1 : 0.6 }}>
                <td>
                  <b>{a.nome}</b> <span className="chip">{a.codigo}</span>
                  <br /><small className="muted">{emails.get(a.user_id) ?? "—"} · {a.cliques} visita(s)</small>
                </td>
                <td style={{ wordBreak: "break-all" }}>{a.chave_pix ?? <span className="err">sem chave</span>}</td>
                <td>{indicados}</td>
                <td><b>{brl(disponivel)}</b></td>
                <td>{brl(carencia)}</td>
                <td>{brl(paga)}{estornada > 0 && <><br /><small className="err">{brl(estornada)} estornado após o repasse: desconte do próximo</small></>}</td>
                <td>
                  <form action={atualizarAfiliado} style={{ display: "grid", gap: 4 }}>
                    <input type="hidden" name="afiliado" value={a.id} />
                    <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <input name="pct" defaultValue={a.comissao_pct} inputMode="decimal" style={{ width: 70 }} aria-label="Percentual" /> %
                    </span>
                    <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
                      <input type="checkbox" name="ativo" defaultChecked={a.ativo} /> ativo
                    </label>
                    <SubmitButton className="btn sm" pendingText="Salvando…">Salvar</SubmitButton>
                  </form>
                </td>
                <td>
                  {disponivel > 0 ? (
                    <form action={marcarRepasse}>
                      <input type="hidden" name="afiliado" value={a.id} />
                      <input type="hidden" name="ate" value={agora.toISOString()} />
                      <SubmitButton className="btn sm primary" pendingText="Registrando…"
                        confirm={`Você já enviou ${brl(disponivel)} por Pix para ${a.chave_pix ?? "o afiliado"}? Isso marca as comissões liberadas como pagas e não dá para desfazer.`}>
                        Marcei o Pix como feito
                      </SubmitButton>
                    </form>
                  ) : <small className="muted">nada a repassar</small>}
                </td>
              </tr>
            ))}
            {!linhas.length && <tr><td colSpan={8} className="muted">Nenhum afiliado ainda.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
