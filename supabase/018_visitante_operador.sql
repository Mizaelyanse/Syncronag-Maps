-- Visitante entra só com a empresa e um número que vale até 72 horas; operador é liberado, até 80 por empresa. Rodar depois de 017.
begin;
alter table public.perfis drop constraint perfis_funcao;
alter table public.perfis add constraint perfis_funcao check ((papel, funcao) in (('SUPORTE','SUPORTE'), ('ADM','ADM'), ('ADM','TI'), ('EDITOR','EDITOR'), ('TECNICO','TECNICO'), ('TECNICO','OPERADOR'), ('TECNICO','VISITANTE')));

-- o prazo do visitante. Não dá para esticar nem para virar outra função: acabou, cria outro
alter table public.perfis add column vence_em timestamptz;
update public.perfis set vence_em = now() + interval '72 hours' where funcao = 'VISITANTE';
create function public.perfis_visita() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.funcao <> old.funcao and 'VISITANTE' in (new.funcao, old.funcao) then raise exception 'VISITA_FUNCAO'; end if;
  if new.funcao <> 'VISITANTE' then new.vence_em := null;
  elsif tg_op = 'INSERT' then new.vence_em := least(coalesce(new.vence_em, now() + interval '72 hours'), now() + interval '72 hours');
  else new.vence_em := least(coalesce(new.vence_em, old.vence_em), old.vence_em); end if;
  return new;
end $$;
create trigger perfis_visita before insert or update of funcao, vence_em on public.perfis for each row execute function public.perfis_visita();
alter table public.perfis add constraint perfis_vence check ((funcao = 'VISITANTE') = (vence_em is not null));

-- limites: 2 administradores, 2 editores, 4 visitantes com prazo valendo e 80 operadores. Técnico é o nome antigo do operador
create or replace function public.perfis_limite() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_grupo text[] := case when new.funcao in ('OPERADOR', 'TECNICO') then array['OPERADOR', 'TECNICO'] else array[new.funcao] end;
  v_max int := case when new.funcao in ('ADM', 'EDITOR') then 2 when new.funcao = 'VISITANTE' then 4 when new.funcao in ('OPERADOR', 'TECNICO') then 80 end;
begin
  if v_max is not null and new.excluir_em is null and new.empresa <> 'syncronag' and (new.vence_em is null or new.vence_em > now())
    and (tg_op = 'INSERT' or not old.funcao = any (v_grupo) or old.excluir_em is not null) then
    perform pg_advisory_xact_lock(hashtext('limite:' || new.empresa));
    if (select count(*) from public.perfis p where p.empresa = new.empresa and p.funcao = any (v_grupo) and p.excluir_em is null and (p.vence_em is null or p.vence_em > now()) and p.id <> new.id) >= v_max then
      raise exception 'LIMITE_%', v_grupo[1];
    end if;
  end if;
  return new;
end $$;

-- o número do visitante: só o resumo, e só o servidor lê
create table public.visitas (
  perfil uuid primary key references public.perfis (id) on delete cascade,
  empresa text not null references public.empresas (codigo) on delete cascade,
  numero text not null,
  unique (empresa, numero)
);
create table public.visitas_erros (origem text not null, empresa text not null, em timestamptz not null default now());
create index visitas_erros_em on public.visitas_erros (em);
alter table public.visitas enable row level security;
alter table public.visitas_erros enable row level security;
revoke all on public.visitas, public.visitas_erros from anon, authenticated;
grant select, insert, update, delete on public.visitas, public.visitas_erros to service_role;

-- o prazo corta na hora, mesmo com o aplicativo aberto
create or replace function public.minha_empresa() returns text language sql stable security definer set search_path = '' as $$
  select p.empresa from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and (p.vence_em is null or p.vence_em > now()) and e.ativa and not e.excluida and public.sessao_ok()
$$;
create or replace function public.meu_papel() returns text language sql stable security definer set search_path = '' as $$
  select p.papel from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and (p.vence_em is null or p.vence_em > now()) and e.ativa and not e.excluida and public.sessao_ok()
$$;
create or replace function public.meu_perfil() returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'funcao', p.funcao, 'trocarSenha', p.trocar_senha,
    'aceitarTermos', p.funcao = 'ADM' and p.aceitou_em is null, 'venceEm', p.vence_em,
    'editaMapa', p.papel = 'EDITOR' or (p.papel = 'ADM' and e.adm_edita),
    'logo', (select extract(epoch from l.alterado_em)::bigint from public.empresas_logo l where l.empresa = p.empresa),
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and (p.vence_em is null or p.vence_em > now()) and e.ativa and not e.excluida and public.sessao_ok()
$$;

-- visitante vencido é apagado na madrugada seguinte, sem ficar guardado
CREATE OR REPLACE FUNCTION public.limpar_exclusoes()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p record; e record; v_validos text[]; v_marca text;
begin
  for e in select codigo from public.empresas where excluida and excluir_em <= now() and codigo <> 'syncronag' loop
    delete from public.pedidos where empresa = e.codigo;
    delete from public.auditoria_selos where empresa = e.codigo;
    delete from public.auditoria where empresa = e.codigo;
    delete from public.avisos where empresa = e.codigo;
    delete from public.maps_plugin_items where empresa = e.codigo;
    delete from public.maps_items where empresa = e.codigo;
    delete from public.plugins where empresa = e.codigo;
    delete from auth.users where id in (select id from public.perfis where empresa = e.codigo);
    delete from public.empresas where codigo = e.codigo;
  end loop;

  for p in select * from public.perfis where excluir_em <= now() or vence_em <= now() loop
    -- o histórico da empresa continua, sem o nome da pessoa
    select coalesce(array_agg(s.codigo), '{}') into v_validos from public.auditoria_selos s, lateral public.auditoria_resumida(s.empresa, s.de, s.ate) c where s.empresa = p.empresa and c.hash = s.hash;
    v_marca := p.nome || ' (' || p.login || ')';
    update public.auditoria set alvo = replace(replace(alvo, 'Usuário ' || v_marca, 'Usuário excluído'), v_marca, 'usuário excluído') where empresa = p.empresa and position(v_marca in alvo) > 0;
    update public.auditoria set por = null, por_nome = 'Usuário excluído',
      antes = case when tipo = 'acesso' then null else antes end, depois = case when tipo = 'acesso' then null else depois end
      where empresa = p.empresa and por = p.id;
    update public.pedidos set perfil_nome = 'Usuário excluído', motivo = '' where perfil = p.id;
    update public.pedidos set por = null, por_nome = 'Usuário excluído' where por = p.id;
    update public.auditoria_selos s set hash = c.hash, nota = 'Selo refeito em ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || ': o nome de uma pessoa saiu por exclusão de dados. O restante não mudou.'
      from public.auditoria_selos b, lateral public.auditoria_resumida(b.empresa, b.de, b.ate) c
      where b.codigo = s.codigo and s.codigo = any (v_validos) and c.hash <> s.hash;
    delete from auth.users where id = p.id;
  end loop;
end $function$;
commit;
