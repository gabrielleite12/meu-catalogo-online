import Link from "next/link";
import { notFound } from "next/navigation";
import { ownerCtx } from "@/lib/gestao/server";
import { money } from "@/lib/gestao/calc";
import { pixPayload } from "@/lib/pix";
import { UUID } from "@/lib/gestao/venda";
import QrSvg from "@/components/QrSvg";
import SubmitButton from "@/components/SubmitButton";
import { cancelarConta, cancelarItem, fecharConta, lancarItem, salvarConta, salvarMesa, atenderChamado, trocarQr } from "../actions";
import AutoRefresh from "../../cozinha/AutoRefresh";

export const dynamic = "force-dynamic";
const ST: Record<string, string> = { recebido: "Recebido", em_preparo: "Em preparo", pronto: "Pronto", entregue: "Entregue", cancelado: "Cancelado" };
const r2 = (n: number) => Math.round(n * 100) / 100;

export default async function MesaConta({ params, searchParams }: { params: Promise<{ id: string; mesaId: string }>; searchParams: Promise<{ ok?: string; erro?: string; div?: string }> }) {
  const { id, mesaId } = await params;
  const { ok, erro, div } = await searchParams;
  if (!UUID.test(mesaId)) notFound();
  const { supabase, store } = await ownerCtx(id, "salao");
  const { data: mesa } = await supabase.from("mesas").select("id,numero,nome,lugares,ativa").eq("id", mesaId).eq("store_id", id).maybeSingle();
  if (!mesa) notFound();
  const [{ data: conta }, { data: chamados }, { data: prods }, { data: fin }] = await Promise.all([
    supabase.from("mesa_contas").select("id,taxa_pct,desconto,aberta_em").eq("mesa_id", mesaId).eq("status", "aberta").maybeSingle(),
    supabase.from("mesa_chamados").select("id,tipo,created_at").eq("mesa_id", mesaId).eq("atendido", false),
    supabase.from("products").select("id,name,price,product_variants(id,name,price,active,position)").eq("store_id", id).eq("active", true).order("name").limit(500),
    supabase.from("store_finance").select("pix_key,pix_name,pix_city").eq("store_id", id).maybeSingle(),
  ]);
  const pedidos = conta
    ? (await supabase.from("mesa_pedidos").select("id,status,origem,obs,created_at,mesa_itens(id,nome,variante,qtd,preco,obs,cancelado)").eq("conta_id", conta.id).neq("status", "cancelado").order("created_at")).data ?? []
    : [];
  const itens = pedidos.flatMap((p) => (p.mesa_itens ?? []).filter((i: { cancelado: boolean }) => !i.cancelado));
  const subtotal = r2(itens.reduce((a, i: { qtd: number; preco: number }) => a + i.qtd * Number(i.preco), 0));
  const desconto = Math.min(Number(conta?.desconto ?? 0), subtotal);
  const taxa = Number(conta?.taxa_pct ?? 0);
  const taxaValor = r2(((subtotal - desconto) * taxa) / 100);
  const total = r2(subtotal - desconto + taxaValor);
  const pessoas = Math.min(50, Math.max(0, Math.floor(Number(div) || 0)));
  const pixCode = fin?.pix_key && total > 0 ? pixPayload({ chave: fin.pix_key, nome: fin.pix_name || store.name, cidade: fin.pix_city || "BRASIL", valor: total }) : null;
  const opcoes = (prods ?? []).flatMap((p) => {
    const vs = [...(p.product_variants ?? [])].filter((v: { active: boolean }) => v.active).sort((a: { position: number }, b: { position: number }) => a.position - b.position);
    return vs.length ? vs.map((v: { id: string; name: string; price: number | null }) => ({ k: `${p.id}|${v.id}`, t: `${p.name} · ${v.name}`, price: Number(v.price ?? p.price ?? 0) }))
      : [{ k: `${p.id}|`, t: p.name, price: Number(p.price ?? 0) }];
  }).filter((o) => o.price > 0);

  return (
    <>
      <AutoRefresh every={8000} />
      <p><Link href={`/painel/${id}/mesas`}>← Todas as mesas</Link></p>
      <div className="between"><h2>{mesa.nome || `Mesa ${mesa.numero}`}</h2><span className="g-pill">{mesa.lugares} lugares{conta ? " · conta aberta" : " · livre"}</span></div>
      {ok && <p className="ok">✓ {ok}</p>}
      {erro && <p className="err">{erro}</p>}

      {(chamados ?? []).map((c) => (
        <form action={atenderChamado} key={c.id} className="g-alert">
          <input type="hidden" name="store" value={id} /><input type="hidden" name="chamado" value={c.id} />
          <span>🔔 {c.tipo === "conta" ? "A mesa pediu a conta" : "A mesa chamou o garçom"} · {new Date(c.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}</span>
          <SubmitButton className="btn sm" pendingText="…">Atendido</SubmitButton>
        </form>
      ))}

      <div className="g-two">
        <section className="card g-card">
          <h3 className="g-h">Consumo</h3>
          {!conta || itens.length === 0 ? <p className="muted">Nada pedido ainda. O cliente pede pelo QR Code ou você lança abaixo.</p> : (
            <div className="g-orders">
              {pedidos.map((p) => (
                <div key={p.id} className="g-order">
                  <div className="g-sub">{new Date(p.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })} · {p.origem === "cliente" ? "pelo celular" : "lançado por você"} · <b>{ST[p.status]}</b>{p.obs ? ` · “${p.obs}”` : ""}</div>
                  {(p.mesa_itens ?? []).map((i: { id: string; nome: string; variante: string | null; qtd: number; preco: number; obs: string | null; cancelado: boolean }) => (
                    <div key={i.id} className={`g-line${i.cancelado ? " off" : ""}`}>
                      <span>{i.qtd}× {i.nome}{i.variante ? ` · ${i.variante}` : ""}{i.obs ? <small> — {i.obs}</small> : null}</span>
                      <b>{money(i.qtd * Number(i.preco))}</b>
                      {!i.cancelado && (
                        <form action={cancelarItem}><input type="hidden" name="store" value={id} /><input type="hidden" name="mesa" value={mesaId} /><input type="hidden" name="item" value={i.id} />
                          <SubmitButton className="btn sm danger" confirm={`Retirar ${i.nome} da conta?`} pendingText="…">×</SubmitButton></form>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          <form action={lancarItem} className="form g-addline">
            <input type="hidden" name="store" value={id} /><input type="hidden" name="mesa" value={mesaId} />
            <h4>Lançar item</h4>
            <div className="row2">
              <label>Item<select name="item" required defaultValue=""><option value="" disabled>Escolha…</option>{opcoes.map((o) => <option key={o.k} value={o.k}>{o.t} — {money(o.price)}</option>)}</select></label>
              <label>Quantidade<input name="qtd" inputMode="numeric" defaultValue="1" /></label>
            </div>
            <label>Observação<input name="obs" maxLength={120} placeholder="sem cebola, ponto da carne…" /></label>
            <SubmitButton className="btn" pendingText="Lançando…">Lançar na conta</SubmitButton>
          </form>
        </section>

        <section className="card g-card">
          <h3 className="g-h">Conta</h3>
          {!conta ? <p className="muted">Sem conta aberta. Ela abre sozinha no primeiro pedido.</p> : (
            <>
              <form action={salvarConta} className="form">
                <input type="hidden" name="store" value={id} /><input type="hidden" name="mesa" value={mesaId} /><input type="hidden" name="conta" value={conta.id} />
                <div className="row2">
                  <label>Desconto (R$)<input name="desconto" inputMode="decimal" defaultValue={desconto ? String(desconto).replace(".", ",") : ""} placeholder="0,00" /></label>
                  <label>Taxa de serviço (%)<input name="taxa" inputMode="decimal" defaultValue={String(taxa).replace(".", ",")} /></label>
                </div>
                <SubmitButton className="btn sm" pendingText="…">Atualizar valores</SubmitButton>
              </form>
              <dl className="g-sum">
                <div><dt>Consumo</dt><dd>{money(subtotal)}</dd></div>
                {desconto > 0 && <div><dt>Desconto</dt><dd>− {money(desconto)}</dd></div>}
                {taxa > 0 && <div><dt>Taxa de serviço ({taxa}%)</dt><dd>{money(taxaValor)}</dd></div>}
                <div className="hl"><dt>Total a cobrar</dt><dd className="big">{money(total)}</dd></div>
                {pessoas > 1 && <div><dt>Por pessoa ({pessoas})</dt><dd>{money(r2(total / pessoas))}</dd></div>}
              </dl>
              <form method="get" className="g-split"><label>Dividir por<input name="div" inputMode="numeric" defaultValue={pessoas > 1 ? String(pessoas) : ""} placeholder="2" /></label><button className="btn sm" type="submit">Calcular</button></form>

              {pixCode && <details className="g-pixbox"><summary>QR do Pix desta conta</summary><div className="g-pixqr"><QrSvg text={pixCode} size={190} label={`Pix de ${money(total)}`} /><small>Valor <b>{money(total)}</b>. Confira o recebimento no app do banco.</small></div></details>}

              <form action={fecharConta} className="form g-close">
                <input type="hidden" name="store" value={id} /><input type="hidden" name="mesa" value={mesaId} /><input type="hidden" name="conta" value={conta.id} />
                <input type="hidden" name="desconto" value={desconto || ""} /><input type="hidden" name="taxa" value={taxa} />
                <div className="row2">
                  <label>Pagamento<select name="pagamento" defaultValue="pix"><option value="pix">Pix</option><option value="dinheiro">Dinheiro</option><option value="cartao">Cartão</option><option value="outro">Outro</option></select></label>
                  <label>Recebido em dinheiro<input name="recebido" inputMode="decimal" placeholder="para o troco" /></label>
                </div>
                {itens.length > 0 ? <SubmitButton className="btn primary block" pendingText="Fechando…" confirm={`Receber ${money(total)} e fechar a conta?`}>Receber e fechar a conta</SubmitButton> : <p className="g-hint">Lance ou espere um pedido para poder fechar a conta.</p>}
              </form>
              <form action={cancelarConta} className="g-cancel">
                <input type="hidden" name="store" value={id} /><input type="hidden" name="mesa" value={mesaId} /><input type="hidden" name="conta" value={conta.id} />
                <SubmitButton className="btn sm danger" confirm="Cancelar esta conta? Nada será cobrado." pendingText="…">Cancelar a conta</SubmitButton>
              </form>
            </>
          )}
        </section>
      </div>

      <form action={salvarMesa} className="card g-card form" style={{ marginTop: 16 }}>
        <h3 className="g-h">Esta mesa</h3>
        <input type="hidden" name="store" value={id} /><input type="hidden" name="mesa" value={mesaId} />
        <div className="row2">
          <label>Nome (opcional)<input name="nome" defaultValue={mesa.nome ?? ""} maxLength={40} placeholder={`Mesa ${mesa.numero}`} /></label>
          <label>Lugares<input name="lugares" inputMode="numeric" defaultValue={mesa.lugares} /></label>
        </div>
        <label className="chk"><input type="checkbox" name="ativa" defaultChecked={mesa.ativa} /> Mesa em uso (desmarque para desativar o QR dela)</label>
        <SubmitButton className="btn" pendingText="Salvando…">Salvar mesa</SubmitButton>
      </form>

      <form action={trocarQr} className="card g-card form" style={{ marginTop: 16 }}>
        <h3 className="g-h">QR desta mesa</h3>
        <input type="hidden" name="store" value={id} /><input type="hidden" name="mesa" value={mesaId} />
        <p className="g-sub">Se alguém fotografou o QR e pede de longe, troque o código. O QR impresso antigo para de funcionar na hora e você imprime o novo.</p>
        <SubmitButton className="btn" pendingText="Trocando…">Trocar o QR desta mesa</SubmitButton>
      </form>
    </>
  );
}
