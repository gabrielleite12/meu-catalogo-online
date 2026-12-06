import type { Metadata } from "next";
import SiteHeader from "@/components/SiteHeader";
import Link from "next/link";
import { carregarPlanos, PlanosGrade } from "@/lib/planosView";

export const metadata: Metadata = {
  title: "Planos e preços",
  description: "Catálogo grátis ou com mais produtos, e o robô de WhatsApp Gauss avulso ou junto. Escolha e mude quando quiser.",
};

const LINHAS: [string, string, string, string][] = [
  ["Catálogo online com link próprio", "✓", "✓", "✓"],
  ["Pedidos pelo WhatsApp e painel", "✓", "✓", "✓"],
  ["Mais produtos no catálogo", "—", "✓ (planos Pro)", "✓ (planos Pro)"],
  ["Robô responde menu, produtos e pedidos", "—", "✓", "✓"],
  ["Aviso de pedido novo no seu WhatsApp", "—", "✓", "✓"],
  ["Marcação de horário pelo robô", "—", "—", "✓"],
  ["Lembrete automático do horário", "—", "—", "✓"],
  ["Feriados e datas fechadas", "—", "—", "✓"],
];

export default async function PlanosPage() {
  const planos = await carregarPlanos();
  return (
    <>
      <SiteHeader />
      <main className="wrap">
        <h1>Planos e preços</h1>
        <p className="muted">
          Comece grátis. Se precisar de mais produtos ou de um robô que atenda no WhatsApp, contrate quando quiser. O Gauss pode ser
          assinado sozinho ou junto com o Catálogo Pro. Pagamento mensal por Pix, boleto ou cartão, e você cancela quando quiser.
        </p>
        <PlanosGrade planos={planos} />

        <h2 style={{ marginTop: 32 }}>O que cada nível inclui</h2>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr style={{ textAlign: "left" }}><th>Recurso</th><th>Grátis</th><th>Gauss Essencial</th><th>Gauss Profissional</th></tr></thead>
            <tbody>
              {LINHAS.map(([r, a, b, c]) => (
                <tr key={r}><td>{r}</td><td>{a}</td><td>{b}</td><td>{c}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ marginTop: 16 }}>
          Quer ver o que o robô faz? <Link href="/gauss">Conheça o Gauss Bot</Link>.
        </p>
      </main>
    </>
  );
}
