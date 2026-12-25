-- Chave do satélite (Esri, ArcGIS Location Platform). Rodar depois de 027.
-- Ela aparece no aparelho de quem usa o mapa; quem a protege é a lista de endereços na conta da Esri. Fica aqui, e não no código, para ser trocada sem atualizar o aplicativo.
begin;
create table public.satelite (
  unica boolean primary key default true check (unica),
  chave text not null check (length(chave) between 20 and 2000),
  vence date not null,
  salva_em timestamptz not null default now(),
  por_nome text not null
);
alter table public.satelite enable row level security;
revoke all on public.satelite from anon, authenticated;
grant select, insert, update, delete on public.satelite to service_role;
grant select (vence, salva_em, por_nome) on public.satelite to authenticated;
create policy "suporte ve a validade" on public.satelite for select to authenticated using ((select public.meu_papel()) = 'SUPORTE');

-- a demonstração e a TV mostram o mapa sem login
create function public.satelite_chave() returns text language sql stable security definer set search_path = '' as $$ select chave from public.satelite $$;
revoke execute on function public.satelite_chave() from public;
grant execute on function public.satelite_chave() to anon, authenticated;
commit;
