import Link from "next/link";
import { headers } from "next/headers";
import { ownerCtx } from "@/lib/gestao/server";
import QrSvg from "@/components/QrSvg";
import PrintButton from "./PrintButton";

export const dynamic = "force-dynamic";

export default async function QrMesas({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, store } = await ownerCtx(id, "salao");
  const { data: mesas } = await supabase.from("mesas").select("id,numero,nome,token").eq("store_id", id).eq("ativa", true).order("numero");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const origin = (process.env.NEXT_PUBLIC_SITE_URL || `${proto}://${host}`).replace(/\/$/, "");

  return (
    <>
      <div className="between noprint">
        <h2>QR Codes das mesas</h2>
        <div className="g-actions"><Link className="btn" href={`/painel/${id}/mesas`}>Voltar</Link><PrintButton /></div>
      </div>
      <p className="muted noprint">Imprima, recorte e cole uma em cada mesa. O código é secreto e único: se alguém copiar, desative a mesa e crie outra. Endereço usado: <code>{origin}</code></p>
      {(mesas ?? []).length === 0 && <p className="muted noprint">Nenhuma mesa ativa. Crie mesas primeiro.</p>}
      <div className="g-qrsheet">
        {(mesas ?? []).map((m) => (
          <article key={m.id} className="g-qrcard">
            <b className="loja">{store.name}</b>
            <QrSvg text={`${origin}/${store.slug}/mesa/${m.token}`} size={220} label={`QR Code da mesa ${m.numero}`} />
            <strong className="n">{m.nome || `Mesa ${m.numero}`}</strong>
            <span>Aponte a câmera do celular para ver o cardápio e pedir sem sair do lugar</span>
          </article>
        ))}
      </div>
    </>
  );
}
