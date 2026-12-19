import { ownerCtx, loadCostData } from "@/lib/gestao/server";
import { consumption, directCost, fmtQty, money } from "@/lib/gestao/calc";
import { todayBR } from "@/lib/orders";
import SubmitButton from "@/components/SubmitButton";
import Pdv, { type PdvProduct } from "./Pdv";
import { cancelarVenda, marcarEntregue } from "./actions";

const PAY: Record<string, string> = { pix: "Pix", dinheiro: "Dinheiro", cartao: "Cartão", fiado: "Fiado", outro: "Outro" };

export default async function Balcao({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const { id } = await params;
  const { ok, erro } = await searchParams;
  const { supabase } = await ownerCtx(id, "gestao");
  const day = todayBR();
  const [data, prods, sellers, sales, fin, pend] = await Promise.all([
    loadCostData(supabase, id),
    supabase.from("products").select("id,name,price,kind,category,track_stock,stock,product_images(drive_file_id,position),product_variants(id,name,price,stock,active,position,sku,barcode),sku,barcode")
      .eq("store_id", id).eq("active", true).order("position").order("created_at").limit(500),
    supabase.from("sellers").select("id,name").eq("store_id", id).eq("active", true).order("position"),
    supabase.from("sales").select("id,code,customer_name,payment,total,cost_total,status,created_at,sale_items(name,qty)").eq("store_id", id).gte("created_at", `${day}T00:00:00-03:00`).order("created_at", { ascending: false }).limit(60),
    supabase.from("store_finance").select("pix_key,pix_name,pix_city").eq("store_id", id).maybeSingle(), // vem da migração 019; sem ela volta erro e o Pix some
    supabase.from("sales").select("id,code,fulfillment,pickup_code,customer_name,customer_phone,delivery_address,total,created_at,sale_items(name,qty)")
      .eq("store_id", id).eq("fulfillment_status", "pendente").neq("status", "cancelada").order("created_at").limit(40),
  ]);
  const pix = fin.data?.pix_key ? { chave: String(fin.data.pix_key), nome: fin.data.pix_name || "", cidade: fin.data.pix_city || "" } : null;
  const pendentes = pend.data ?? [];

  const products: PdvProduct[] = (prods.data ?? []).map((p) => {
    const imgs = [...(p.product_images ?? [])].sort((a, b) => a.position - b.position);
    const variants = [...(p.product_variants ?? [])].filter((v) => v.active).sort((a, b) => a.position - b.position)
      .map((v) => ({ id: v.id, name: v.name, price: v.price == null ? null : Number(v.price), stock: v.stock, code: v.barcode || v.sku || null }));
    const short = consumption(p.id, data, 1).map((c) => ({ s: data.supplies.get(c.supply_id), q: c.qty })).find((x) => x.s && x.s.stock < x.q);
    return {
      id: p.id, name: p.name, price: p.price == null ? null : Number(p.price), kind: p.kind ?? "produto", category: p.category ?? null,
      img: imgs[0]?.drive_file_id ?? null, cost: directCost(p.id, data), variants, stock: p.track_stock && !variants.length ? p.stock : null,
      warn: short?.s ? `falta ${short.s.name.toLowerCase()}` : null,
      codes: [p.barcode, p.sku, ...variants.flatMap((v) => [v.code])].filter((c): c is string => !!c),
    };
  });

  const list = sales.data ?? [];
  const valid = list.filter((s) => s.status !== "cancelada");
  const rev = valid.reduce((a, s) => a + Number(s.total), 0);
  const profit = valid.reduce((a, s) => a + Number(s.total) - Number(s.cost_total), 0);
  const fiado = valid.filter((s) => s.status === "fiado").reduce((a, s) => a + Number(s.total), 0);

  return (
    <>
      <h2>Balcão</h2>
      <p className="muted">Venda na loja física ou no WhatsApp em poucos toques. O estoque dos produtos e dos insumos baixa sozinho e o lucro entra nos Resultados.</p>
      {ok && <p className="ok">✓ {ok}</p>}
      {erro && <p className="err">{erro}</p>}
      <Pdv store={id} products={products} sellers={sellers.data ?? []} pix={pix ? { chave: pix.chave, nome: pix.nome || "LOJA", cidade: pix.cidade || "BRASIL" } : null} />

      {pendentes.length > 0 && (
        <section className="card g-card" style={{ marginTop: 16 }}>
          <h3 className="g-h">Retiradas e entregas ({pendentes.length})</h3>
          <ul className="g-pend">
            {pendentes.map((s) => (
              <li key={s.id}>
                <div>
                  <b>#{s.code} · {s.fulfillment === "entrega" ? "Entrega" : "Retirada"}</b>{s.pickup_code && <span className="g-code">{s.pickup_code}</span>}
                  <div className="g-sub">{(s.sale_items ?? []).map((i: { name: string; qty: number }) => `${fmtQty(i.qty)}× ${i.name}`).join(", ")}</div>
                  <div className="g-sub">{[s.customer_name, s.customer_phone, s.delivery_address].filter(Boolean).join(" · ")} · {money(Number(s.total))}</div>
                </div>
                <form action={marcarEntregue}><input type="hidden" name="store" value={id} /><input type="hidden" name="sale" value={s.id} /><SubmitButton className="btn sm primary" pendingText="…">{s.fulfillment === "entrega" ? "Entregue" : "Retirado"}</SubmitButton></form>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card g-card" style={{ marginTop: 16 }}>
        <div className="between"><h3 className="g-h">Vendas de hoje</h3>
          <span className="muted">{valid.length} venda(s) · {money(rev)} · lucro {money(profit)}{fiado > 0 ? ` · a receber ${money(fiado)}` : ""}</span></div>
        {list.length === 0 ? <p className="muted">Nenhuma venda registrada hoje.</p> : (
          <div className="table-scroll">
            <table className="g-table">
              <thead><tr><th>#</th><th>Hora</th><th>Itens</th><th>Pagamento</th><th className="r">Total</th><th></th></tr></thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.id} className={s.status === "cancelada" ? "off" : ""}>
                    <td>{s.code}</td>
                    <td>{new Date(s.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}</td>
                    <td>{(s.sale_items ?? []).map((i: { name: string; qty: number }) => `${fmtQty(i.qty)}× ${i.name}`).join(", ")}{s.customer_name ? <div className="g-sub">{s.customer_name}</div> : null}</td>
                    <td>{s.status === "cancelada" ? <span className="g-pill falta">cancelada</span> : <>{PAY[s.payment] ?? s.payment}{s.status === "fiado" && <span className="g-pill acabando" style={{ marginLeft: 6 }}>a receber</span>}</>}</td>
                    <td className="r"><b>{money(Number(s.total))}</b></td>
                    <td className="r">
                      {s.status !== "cancelada" && (
                        <form action={cancelarVenda}>
                          <input type="hidden" name="store" value={id} /><input type="hidden" name="sale" value={s.id} />
                          <SubmitButton className="btn sm danger" confirm={`Cancelar a venda #${s.code}? O estoque volta.`} pendingText="…">Cancelar</SubmitButton>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
