-- 017_gauss_conversas.sql: central de atendimentos do Gauss Bot (estilo WhatsApp Web) e nome do atendente.
-- O servidor do robô entrega cada mensagem em POST /api/gauss/conversas (chave GAUSS_BOT_API_KEY);
-- o site grava aqui (service role) e o dono lê em tempo real. Só cria coisas novas; pode rodar mais de uma vez.

create table if not exists public.bot_conversas (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  contact text not null,                    -- telefone só com dígitos, com DDI (5511999998888)
  contact_name text,
  mode text not null default 'robo' check (mode in ('robo', 'humano')),
  needs_human boolean not null default false, -- o cliente pediu para falar com uma pessoa
  resolved boolean not null default false,
  unread integer not null default 0 check (unread >= 0),
  attendant text,                           -- nome que o robô usou nesta conversa
  last_text text,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (store_id, contact)
);
create index if not exists bot_conversas_list_idx on public.bot_conversas(store_id, last_message_at desc);

create table if not exists public.bot_mensagens (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.bot_conversas(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  external_id text,                         -- id da mensagem no WhatsApp: repetir o envio não duplica
  direction text not null check (direction in ('in', 'out')),
  author text not null check (author in ('cliente', 'robo', 'dono')),
  kind text not null default 'texto' check (kind in ('texto', 'audio', 'imagem', 'documento', 'sistema')),
  body text,
  status text not null default 'enviada' check (status in ('pendente', 'enviada', 'falhou')),
  created_at timestamptz not null default now(),
  unique (store_id, external_id)
);
create index if not exists bot_mensagens_conversa_idx on public.bot_mensagens(conversa_id, created_at);

-- Preferências do atendente virtual (nome fixo, sorteado ou sem nome)
create table if not exists public.bot_prefs (
  store_id uuid primary key references public.stores(id) on delete cascade,
  name_mode text not null default 'fixo' check (name_mode in ('fixo', 'sorteio', 'sem')),
  names text[] not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.bot_conversas enable row level security;
alter table public.bot_mensagens enable row level security;
alter table public.bot_prefs enable row level security;

drop policy if exists "bot_conversas: dono le" on public.bot_conversas;
create policy "bot_conversas: dono le" on public.bot_conversas for select
  using (exists (select 1 from public.stores s where s.id = store_id and s.owner_id = auth.uid()));
drop policy if exists "bot_conversas: dono atualiza" on public.bot_conversas;
create policy "bot_conversas: dono atualiza" on public.bot_conversas for update
  using (exists (select 1 from public.stores s where s.id = store_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.stores s where s.id = store_id and s.owner_id = auth.uid()));
drop policy if exists "bot_mensagens: dono le" on public.bot_mensagens;
create policy "bot_mensagens: dono le" on public.bot_mensagens for select
  using (exists (select 1 from public.stores s where s.id = store_id and s.owner_id = auth.uid()));
drop policy if exists "bot_prefs: dono" on public.bot_prefs;
create policy "bot_prefs: dono" on public.bot_prefs for all
  using (exists (select 1 from public.stores s where s.id = store_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.stores s where s.id = store_id and s.owner_id = auth.uid()));
-- Gravar mensagens e conversas é só do servidor (service role): sem policy de insert/delete para o lojista.

-- Registra uma mensagem de forma atômica (o servidor do robô pode repetir o envio: o id_externo evita duplicar).
-- Devolve o id da conversa, ou null se a mensagem já tinha sido registrada. Só o servidor (service role) chama.
create or replace function public.bot_registrar_mensagem(
  p_store uuid, p_contact text, p_name text, p_direction text, p_author text, p_kind text, p_body text,
  p_external text, p_attendant text, p_at timestamptz, p_needs_human boolean
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_conv uuid; v_msg uuid; v_at timestamptz := coalesce(p_at, now());
begin
  insert into public.bot_conversas (store_id, contact, contact_name, last_message_at)
    values (p_store, p_contact, nullif(left(trim(coalesce(p_name, '')), 80), ''), v_at)
    on conflict (store_id, contact) do update
      set contact_name = coalesce(nullif(left(trim(coalesce(p_name, '')), 80), ''), public.bot_conversas.contact_name)
    returning id into v_conv;

  insert into public.bot_mensagens (conversa_id, store_id, external_id, direction, author, kind, body)
    values (v_conv, p_store, nullif(p_external, ''), p_direction, p_author, p_kind, left(p_body, 4000))
    on conflict (store_id, external_id) do nothing
    returning id into v_msg;
  if v_msg is null then return null; end if;

  update public.bot_conversas set
    last_text = left(case p_kind when 'audio' then '🎤 Áudio' when 'imagem' then '📷 Foto' when 'documento' then '📄 Documento' else coalesce(p_body, '') end, 140),
    last_message_at = greatest(last_message_at, v_at),
    unread = case when p_direction = 'in' then unread + 1 else unread end,
    attendant = coalesce(nullif(left(trim(coalesce(p_attendant, '')), 40), ''), attendant),
    needs_human = needs_human or coalesce(p_needs_human, false),
    resolved = case when p_direction = 'in' then false else resolved end
  where id = v_conv;
  return v_conv;
end $$;
revoke all on function public.bot_registrar_mensagem(uuid, text, text, text, text, text, text, text, text, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.bot_registrar_mensagem(uuid, text, text, text, text, text, text, text, text, timestamptz, boolean) to service_role;

-- Atualiza a tela do dono em tempo real (Supabase Realtime respeita as policies acima)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.bot_mensagens;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.bot_conversas;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
