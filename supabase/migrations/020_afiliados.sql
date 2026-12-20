-- 020_afiliados.sql: programa de afiliados. Quem se cadastra ganha um código e um link (/r/CODIGO); quando o
-- lojista indicado paga uma assinatura (catálogo, Gauss Bot ou os dois), o afiliado ganha uma comissão sobre
-- CADA pagamento confirmado pelo Asaas, enquanto a assinatura continuar em dia.
--
-- Segurança: quem grava é só o servidor (service role). O afiliado apenas LÊ o que é dele; não consegue mudar
-- percentual, código, status nem marcar comissão como paga. As funções abaixo só rodam com a service role.

-- 1) Afiliados -----------------------------------------------------------------------------------------------
create table if not exists public.afiliados (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  nome text not null check (char_length(nome) between 2 and 80),
  codigo text not null unique check (codigo ~ '^[A-Z0-9]{4,12}$'),
  chave_pix text check (chave_pix is null or char_length(chave_pix) between 5 and 140),
  comissao_pct numeric(5,2) not null default 20 check (comissao_pct between 0 and 100),  -- o dono do sistema ajusta por afiliado
  ativo boolean not null default true,        -- desativado: o link deixa de valer e não gera comissão nova
  cliques bigint not null default 0,          -- visitas ao link (não deduplica; serve de termômetro)
  aceitou_regras_em timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.afiliados enable row level security;
drop policy if exists "afiliados: dono le" on public.afiliados;
create policy "afiliados: dono le" on public.afiliados for select using (user_id = auth.uid());
revoke insert, update, delete on public.afiliados from anon, authenticated;

-- 2) Indicações: quem veio por qual afiliado. O primeiro afiliado vale; ninguém troca depois. ---------------
create table if not exists public.indicacoes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  afiliado_id uuid not null references public.afiliados(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists indicacoes_afiliado_idx on public.indicacoes(afiliado_id);
alter table public.indicacoes enable row level security;  -- sem policies: só o servidor lê e grava
revoke all on public.indicacoes from anon, authenticated;

-- 3) Comissões: uma por pagamento confirmado. -----------------------------------------------------------------
--   aguardando = a pagar (em carência até liberada_em, depois disponível) · paga · cancelada = estornada antes
--   de pagar · estornada = o pagamento voltou DEPOIS de a comissão ser paga (o dono desconta do próximo repasse)
create table if not exists public.comissoes (
  id uuid primary key default gen_random_uuid(),
  afiliado_id uuid not null references public.afiliados(id) on delete cascade,
  store_id uuid references public.stores(id) on delete set null,
  loja_nome text,                              -- foto do nome na hora: o histórico não some se a loja for apagada
  plano text,
  asaas_payment_id text not null unique,       -- um pagamento gera no máximo uma comissão (webhook repetido não duplica)
  valor_pago numeric(12,2) not null check (valor_pago > 0),
  pct numeric(5,2) not null,                   -- percentual vigente no pagamento (mudar o afiliado depois não reescreve o passado)
  valor numeric(12,2) not null check (valor > 0),
  status text not null default 'aguardando' check (status in ('aguardando', 'paga', 'cancelada', 'estornada')),
  liberada_em timestamptz not null,
  paga_em timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists comissoes_afiliado_idx on public.comissoes(afiliado_id, status, liberada_em);
alter table public.comissoes enable row level security;
drop policy if exists "comissoes: afiliado le as suas" on public.comissoes;
create policy "comissoes: afiliado le as suas" on public.comissoes for select
  using (exists (select 1 from public.afiliados a where a.id = afiliado_id and a.user_id = auth.uid()));
revoke insert, update, delete on public.comissoes from anon, authenticated;

-- 4) Funções (só a service role executa) ----------------------------------------------------------------------

-- Conta a visita e diz se o código existe e está ativo.
create or replace function public.registrar_clique(p_codigo text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.afiliados set cliques = cliques + 1 where codigo = upper(p_codigo) and ativo;
  return found;
end $$;

-- Liga o usuário ao afiliado (o primeiro vale). Não conta: código inválido/inativo, o próprio afiliado,
-- e quem já paga (ou atrasou) um plano, porque esse cliente já era da casa.
create or replace function public.registrar_indicacao(p_user uuid, p_codigo text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_af public.afiliados%rowtype;
begin
  select * into v_af from public.afiliados where codigo = upper(p_codigo) and ativo;
  if not found or v_af.user_id = p_user then return false; end if;
  if exists (
    select 1 from public.assinaturas a join public.stores s on s.id = a.store_id
     where s.owner_id = p_user and a.status in ('ativo', 'inadimplente')
  ) then return false; end if;
  insert into public.indicacoes (user_id, afiliado_id) values (p_user, v_af.id) on conflict (user_id) do nothing;
  return found;  -- true só se gravou agora
end $$;

-- Pagamento confirmado: gera a comissão do afiliado do dono da loja (se houver). Devolve o valor gerado.
create or replace function public.registrar_comissao(p_store uuid, p_payment text, p_valor numeric, p_carencia_dias int default 7)
returns numeric
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid; v_nome text; v_plano text; v_af public.afiliados%rowtype; v_comissao numeric;
begin
  if p_payment is null or p_valor is null or p_valor <= 0 then return 0; end if;
  select owner_id, name into v_owner, v_nome from public.stores where id = p_store;
  if v_owner is null then return 0; end if;
  select a.* into v_af from public.indicacoes i join public.afiliados a on a.id = i.afiliado_id
   where i.user_id = v_owner and a.ativo;
  if not found or v_af.user_id = v_owner then return 0; end if;
  v_comissao := round(p_valor * v_af.comissao_pct / 100, 2);
  if v_comissao <= 0 then return 0; end if;
  select plano into v_plano from public.assinaturas where store_id = p_store;
  insert into public.comissoes (afiliado_id, store_id, loja_nome, plano, asaas_payment_id, valor_pago, pct, valor, liberada_em)
  values (v_af.id, p_store, v_nome, v_plano, p_payment, p_valor, v_af.comissao_pct, v_comissao,
          now() + make_interval(days => greatest(p_carencia_dias, 0)))
  on conflict (asaas_payment_id) do nothing;
  return case when found then v_comissao else 0 end;
end $$;

-- Pagamento devolvido (estorno/chargeback): cancela a comissão; se já tinha sido paga, marca estornada.
create or replace function public.estornar_comissao(p_payment text) returns void
language sql security definer set search_path = public as $$
  update public.comissoes
     set status = case when status = 'paga' then 'estornada' else 'cancelada' end
   where asaas_payment_id = p_payment and status in ('aguardando', 'paga');
$$;

-- Repasse feito por Pix: marca como pagas as comissões liberadas (fora da carência) até p_ate, o instante em que o
-- dono viu o valor na tela: uma comissão que liberou depois não entra sem ter sido paga. Repetir não paga duas vezes.
create or replace function public.pagar_comissoes(p_afiliado uuid, p_ate timestamptz default now()) returns numeric
language sql security definer set search_path = public as $$
  with pagas as (
    update public.comissoes set status = 'paga', paga_em = now()
     where afiliado_id = p_afiliado and status = 'aguardando' and liberada_em <= least(p_ate, now())
    returning valor
  )
  select coalesce(sum(valor), 0) from pagas;
$$;

revoke all on function public.registrar_clique(text) from public, anon, authenticated;
revoke all on function public.registrar_indicacao(uuid, text) from public, anon, authenticated;
revoke all on function public.registrar_comissao(uuid, text, numeric, int) from public, anon, authenticated;
revoke all on function public.estornar_comissao(text) from public, anon, authenticated;
revoke all on function public.pagar_comissoes(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.registrar_clique(text) to service_role;
grant execute on function public.registrar_indicacao(uuid, text) to service_role;
grant execute on function public.registrar_comissao(uuid, text, numeric, int) to service_role;
grant execute on function public.estornar_comissao(text) to service_role;
grant execute on function public.pagar_comissoes(uuid, timestamptz) to service_role;
