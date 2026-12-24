-- Código no celular (aplicativo autenticador) para entrar. Rodar depois de 006.
-- Quem ativou só tem acesso depois de digitar o código: a sessão passa de aal1 para aal2.
-- Quem não ativou continua entrando só com a senha.
begin;

create function public.falta_codigo() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2'
    and exists (select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified')
$$;
revoke execute on function public.falta_codigo() from public, anon;
grant execute on function public.falta_codigo() to authenticated;

create or replace function public.minha_empresa() returns text language sql stable security definer set search_path = '' as $$
  select p.empresa from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa and not e.excluida and not public.falta_codigo()
$$;
create or replace function public.meu_papel() returns text language sql stable security definer set search_path = '' as $$
  select p.papel from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa and not e.excluida and not public.falta_codigo()
$$;
create or replace function public.meu_perfil() returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'funcao', p.funcao, 'trocarSenha', p.trocar_senha,
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa and not e.excluida and not public.falta_codigo()
$$;

-- só o resumo (SHA-256) fica guardado; cada código vale uma vez
create table public.codigos_reserva (
  usuario uuid not null references auth.users (id) on delete cascade,
  resumo text not null,
  primary key (usuario, resumo)
);
alter table public.codigos_reserva enable row level security;
revoke all on public.codigos_reserva from anon, authenticated;
grant select, insert, delete on public.codigos_reserva to service_role;

commit;
