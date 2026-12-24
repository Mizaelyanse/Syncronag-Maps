-- Logo da empresa e último uso. Rodar depois de 007.
begin;

-- tabela à parte: a imagem só é baixada quando muda, e não a cada leitura da empresa ou do perfil
create table public.empresas_logo (
  empresa text primary key references public.empresas (codigo) on delete cascade,
  imagem text not null check (length(imagem) <= 120000 and imagem ~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$'),
  alterado_em timestamptz not null default clock_timestamp()
);
alter table public.empresas_logo enable row level security;
revoke all on public.empresas_logo from anon, authenticated;
grant select on public.empresas_logo to authenticated;
grant select, insert, update, delete on public.empresas_logo to service_role;
create policy "ver logo" on public.empresas_logo for select to authenticated
  using ((select public.meu_papel()) = 'SUPORTE' or empresa = (select public.minha_empresa()));

create or replace function public.meu_perfil() returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'funcao', p.funcao, 'trocarSenha', p.trocar_senha,
    'logo', (select extract(epoch from l.alterado_em)::bigint from public.empresas_logo l where l.empresa = p.empresa),
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa and not e.excluida and not public.falta_codigo()
$$;

-- a sessão dura meses: "entrou" na auditoria não diz se a pessoa ainda usa o sistema
alter table public.perfis add column visto_em timestamptz;
create function public.registrar_uso() returns void language sql security definer set search_path = '' as $$
  update public.perfis set visto_em = now()
  where id = (select auth.uid()) and (visto_em is null or visto_em < now() - interval '6 hours') and public.minha_empresa() is not null
$$;
create function public.uso_das_empresas() returns table (empresa text, ultimo timestamptz) language sql stable security definer set search_path = '' as $$
  select e.codigo, greatest(
    (select max(p.visto_em) from public.perfis p where p.empresa = e.codigo),
    (select max(a.em) from public.auditoria a join public.perfis p on p.id = a.por and p.empresa = e.codigo where a.empresa = e.codigo))
  from public.empresas e where (select public.meu_papel()) = 'SUPORTE'
$$;
revoke execute on function public.registrar_uso(), public.uso_das_empresas() from public, anon;
grant execute on function public.registrar_uso(), public.uso_das_empresas() to authenticated;

commit;
