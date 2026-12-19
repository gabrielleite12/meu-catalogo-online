-- 015_gauss_premium.sql: nível 3 do Gauss Bot (Premium = Profissional + responde em áudio, com voz).
-- Os planos Premium nascem INATIVOS e com preço provisório: ajuste o preço e ative quando quiser vender
-- (update public.planos set preco = ..., ativo = true where codigo like '%premium%').
alter table public.planos drop constraint if exists planos_bot_nivel_check;
alter table public.planos add constraint planos_bot_nivel_check check (bot_nivel between 0 and 3);

insert into public.planos (codigo, nome, preco, max_produtos, bot_nivel, ativo) values
  ('gauss_premium',          'Gauss Premium (avulso)',          99.90,  30, 3, false),
  ('catalogo_gauss_premium', 'Catálogo Pro + Gauss Premium',   119.90, 500, 3, false)
on conflict (codigo) do nothing;
