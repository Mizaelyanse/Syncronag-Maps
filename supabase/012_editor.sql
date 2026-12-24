-- Função Editor: só ele grava nos mapas. ADM e TI administram pessoas, plugins e exportação. Rodar depois de 011.
begin;

alter table public.perfis drop constraint perfis_papel_check, drop constraint perfis_funcao;
alter table public.perfis
  add constraint perfis_papel_check check (papel in ('SUPORTE', 'ADM', 'EDITOR', 'TECNICO')),
  add constraint perfis_funcao check ((papel, funcao) in (('SUPORTE', 'SUPORTE'), ('ADM', 'ADM'), ('ADM', 'TI'), ('EDITOR', 'EDITOR'), ('TECNICO', 'TECNICO'), ('TECNICO', 'VISITANTE')));

-- quem já usava o sistema não pode ficar sem ninguém para editar: o ADM segue editando até a empresa ter o primeiro Editor
alter table public.empresas add column adm_edita boolean not null default false;
update public.empresas set adm_edita = true where codigo <> 'syncronag';
create function public.perfis_primeiro_editor() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.papel = 'EDITOR' then update public.empresas set adm_edita = false where codigo = new.empresa and adm_edita; end if;
  return null;
end $$;
create trigger perfis_primeiro_editor after insert or update of papel on public.perfis for each row execute function public.perfis_primeiro_editor();

create function public.pode_editar() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis p join public.empresas e on e.codigo = p.empresa
    where p.id = (select auth.uid()) and p.empresa = public.minha_empresa() and (p.papel = 'EDITOR' or (p.papel = 'ADM' and e.adm_edita)))
$$;
revoke execute on function public.pode_editar() from public, anon;
grant execute on function public.pode_editar() to authenticated;

alter policy "adm cria" on public.maps_items with check (empresa = (select public.minha_empresa()) and (select public.pode_editar()));
alter policy "adm altera" on public.maps_items using (empresa = (select public.minha_empresa()) and (select public.pode_editar()))
  with check (empresa = (select public.minha_empresa()) and (select public.pode_editar()));
alter policy "adm cria" on public.maps_plugin_items with check (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and (select public.plugin_ativo('locais')));
alter policy "adm altera" on public.maps_plugin_items using (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and (select public.plugin_ativo('locais')))
  with check (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and (select public.plugin_ativo('locais')));
alter policy "adm cria" on public.maps_items rename to "editor cria";
alter policy "adm altera" on public.maps_items rename to "editor altera";
alter policy "adm cria" on public.maps_plugin_items rename to "editor cria";
alter policy "adm altera" on public.maps_plugin_items rename to "editor altera";

create or replace function public.meu_perfil() returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'funcao', p.funcao, 'trocarSenha', p.trocar_senha,
    'editaMapa', p.papel = 'EDITOR' or (p.papel = 'ADM' and e.adm_edita),
    'logo', (select extract(epoch from l.alterado_em)::bigint from public.empresas_logo l where l.empresa = p.empresa),
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa and not e.excluida and public.sessao_ok()
$$;

commit;
