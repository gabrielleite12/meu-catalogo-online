import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { brl } from "@/lib/utils";

export interface PlanoPublico { codigo: string; nome: string; preco: number; max_produtos: number; bot_nivel: number }
const NIVEL = ["Sem robô", "Gauss Essencial", "Gauss Profissional", "Gauss Premium"];

export async function carregarPlanos(): Promise<PlanoPublico[]> {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("planos").select("codigo,nome,preco,max_produtos,bot_nivel").eq("ativo", true).order("preco");
  return (data ?? []) as PlanoPublico[];
}

/** Cartões dos planos, com o preço e os limites que estão no banco (o dono do sistema muda sem republicar). */
export function PlanosGrade({ planos, cta = "/painel/novo" }: { planos: PlanoPublico[]; cta?: string }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
      {planos.map((p) => (
        <div key={p.codigo} className="card" style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 8 }}>
          <strong style={{ fontSize: 18 }}>{p.nome}</strong>
          <div style={{ fontSize: 28, fontWeight: 800 }}>{p.preco > 0 ? <>{brl(p.preco)}<small className="muted">/mês</small></> : "Grátis"}</div>
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
            <li>Até <b>{p.max_produtos}</b> produtos no catálogo</li>
            <li>{p.bot_nivel ? <>Robô de WhatsApp: <b>{NIVEL[p.bot_nivel]}</b></> : "Sem robô de WhatsApp"}</li>
            {p.bot_nivel >= 2 && <li>Marcação de horários, lembretes, IA que responde dúvidas e entende áudios</li>}
            {p.bot_nivel === 3 && <li>Responde em áudio, com voz</li>}
          </ul>
          <Link className="btn" href={cta} style={{ marginTop: "auto" }}>{p.preco > 0 ? "Quero este plano" : "Começar grátis"}</Link>
        </div>
      ))}
    </div>
  );
}
