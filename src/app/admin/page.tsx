import Link from "next/link";
import { exigirAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  await exigirAdmin();
  const itens: [string, string, string][] = [
    ["/admin/assinantes", "Assinantes e receita", "Quem assina, quanto entra por mês e quem está em atraso."],
    ["/admin/chatbots", "Pedidos de chatbot sob medida", "Quem pediu proposta pela página de apresentação."],
    ["/admin/promocao", "Vagas grátis", "Quantas das primeiras lojas já garantiram o plano Completo."],
  ];
  return (
    <div>
      <h2>Administração</h2>
      <p className="muted">Visível só para os e-mails em ADMIN_EMAILS.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12, marginTop: 16 }}>
        {itens.map(([href, t, d]) => (
          <Link key={href} href={href} className="card" style={{ padding: "16px 18px", display: "grid", gap: 4 }}>
            <b>{t}</b><small className="muted">{d}</small>
          </Link>
        ))}
      </div>
    </div>
  );
}
