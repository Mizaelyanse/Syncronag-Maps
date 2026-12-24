-- O aceite dos termos é do administrador, uma vez só, e fica no usuário. Rodar depois de 016.
begin;
alter table public.perfis add column aceitou_em timestamptz, add column aceitou_versao text;
-- quem já aceitou não vê de novo
update public.perfis p set aceitou_em = a.em, aceitou_versao = right(a.alvo, 10)
  from (select distinct on (por) por, em, alvo from public.auditoria where alvo like 'Aceitou os termos de uso e a política de privacidade, versão %' order by por, em desc) a where a.por = p.id;

create or replace function public.registrar_aceite(versao text) returns void language plpgsql security definer set search_path = '' as $$
declare p record; v_alvo text := 'Aceitou os termos de uso e a política de privacidade, versão ' || registrar_aceite.versao;
begin
  if public.minha_empresa() is null or registrar_aceite.versao !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return; end if;
  select * into p from public.perfis where id = auth.uid();
  update public.perfis set aceitou_em = now(), aceitou_versao = registrar_aceite.versao where id = p.id and aceitou_em is null;
  if not exists (select 1 from public.auditoria a where a.por = p.id and a.alvo = v_alvo) then
    insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) values (p.empresa, p.id, p.nome, p.funcao, 'acesso', v_alvo);
  end if;
end $$;

create or replace function public.meu_perfil() returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'funcao', p.funcao, 'trocarSenha', p.trocar_senha,
    'aceitarTermos', p.funcao = 'ADM' and p.aceitou_em is null,
    'editaMapa', p.papel = 'EDITOR' or (p.papel = 'ADM' and e.adm_edita),
    'logo', (select extract(epoch from l.alterado_em)::bigint from public.empresas_logo l where l.empresa = p.empresa),
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa and not e.excluida and public.sessao_ok()
$$;
commit;
