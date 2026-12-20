"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = { href: string; label: string; exact?: boolean; badge?: number; pro?: boolean; salao?: boolean };

/** Menu do painel da loja: lateral no computador, faixa que rola de lado no celular. Agrupa por o que o dono quer fazer. */
export default function StoreNav({ id, pending, unread, kitchen = 0, locked = false, salaoLocked = false }: { id: string; pending: number; unread: number; kitchen?: number; locked?: boolean; salaoLocked?: boolean }) {
  const path = usePathname();
  const b = `/painel/${id}`;
  const groups: { title: string; items: Item[] }[] = [
    { title: "Vender", items: [
      { href: `${b}/balcao`, label: "Balcão", pro: true },
      { href: `${b}/pedidos`, label: "Pedidos", badge: pending },
      { href: `${b}/atendimentos`, label: "Atendimentos", badge: unread },
    ] },
    { title: "Salão", items: [
      { href: `${b}/mesas`, label: "Mesas e contas", salao: true },
      { href: `${b}/cozinha`, label: "Cozinha", badge: kitchen, salao: true },
    ] },
    { title: "Catálogo", items: [
      { href: `${b}/produtos`, label: "Produtos e serviços" },
      { href: `${b}/categorias`, label: "Categorias" },
      { href: `${b}/importar`, label: "Importar fotos" },
      { href: `${b}/fretes`, label: "Fretes" },
      { href: `${b}/vendedores`, label: "Vendedores" },
    ] },
    { title: "Custos e estoque", items: [
      { href: `${b}/fichas`, label: "Fichas de custo", pro: true },
      { href: `${b}/insumos`, label: "Insumos e estoque", pro: true },
      { href: `${b}/gastos`, label: "Gastos fixos", pro: true },
      { href: `${b}/negocio`, label: "Resultados", pro: true },
    ] },
    { title: "Loja", items: [
      { href: b, label: "Configurações", exact: true },
      { href: `${b}/modelos`, label: "Modelos de negócio", pro: true },
      { href: `${b}/bot/atendente`, label: "Atendente virtual" },
      { href: `${b}/bot`, label: "Plano e Gauss", exact: true },
    ] },
  ];
  const on = (i: Item) => (i.exact ? path === i.href : path === i.href || path.startsWith(i.href + "/"));
  return (
    <nav className="snav" aria-label="Seções da loja">
      {groups.map((g) => (
        <div className="sg" key={g.title}>
          <span className="sgt">{g.title}</span>
          {g.items.map((i) => (
            <Link key={i.href} href={i.href} className={on(i) ? "on" : undefined} aria-current={on(i) ? "page" : undefined}>
              {i.label}{!!i.badge && <span className="dot">{i.badge}</span>}{locked && i.pro && <span className="plock" title="Faz parte do plano Catálogo + PDV">PDV</span>}{salaoLocked && i.salao && <span className="plock" title="Faz parte dos planos Salão e Completo">Salão</span>}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
