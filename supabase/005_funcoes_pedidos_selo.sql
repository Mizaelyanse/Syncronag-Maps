-- Funções (ADM, TI, técnico, visitante), pedidos ao suporte, exclusão em 30 dias e auditoria com selo. Rodar depois de 004.
begin;

-- ---------- Ficha da empresa ----------
alter table public.empresas
  add column proprietario text not null default '' check (length(proprietario) <= 80),
  add column endereco text not null default '' check (length(endereco) <= 160),
  add column cidade text not null default '' check (length(cidade) <= 80),
  add column uf text not null default '' check (uf ~ '^([A-Z]{2})?$'),
  add column excluir_em timestamptz;
update public.empresas set excluir_em = now() + interval '30 days' where excluida;

-- ---------- Funções ----------
-- `papel` é o poder e não muda; `funcao` é o nome de quem o tem. TI pode o mesmo que ADM, e visitante o mesmo que técnico.
alter table public.perfis add column funcao text, add column excluir_em timestamptz;
update public.perfis set funcao = papel;
alter table public.perfis alter column funcao set not null,
  add constraint perfis_funcao check ((papel, funcao) in (('SUPORTE', 'SUPORTE'), ('ADM', 'ADM'), ('ADM', 'TI'), ('TECNICO', 'TECNICO'), ('TECNICO', 'VISITANTE')));

create or replace function public.meu_perfil() returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'funcao', p.funcao, 'trocarSenha', p.trocar_senha,
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa and not e.excluida
$$;
create or replace function public.registrar_entrada(aplicativo boolean) returns void language sql security definer set search_path = '' as $$
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo)
  select p.empresa, p.id, p.nome, p.funcao, 'entrou', case when aplicativo then 'Aplicativo Android' else 'Site' end
  from public.perfis p
  where p.id = (select auth.uid()) and public.minha_empresa() is not null
    and not exists (select 1 from public.auditoria a where a.por = p.id and a.tipo = 'entrou' and a.em > now() - interval '1 minute')
$$;
create or replace function public.registrar_aceite(versao text) returns void language sql security definer set search_path = '' as $$
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo)
  select p.empresa, p.id, p.nome, p.funcao, 'acesso', 'Aceitou os termos de uso e a política de privacidade, versão ' || versao
  from public.perfis p
  where p.id = (select auth.uid()) and public.minha_empresa() is not null and versao ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and not exists (select 1 from public.auditoria a where a.por = p.id and a.alvo = 'Aceitou os termos de uso e a política de privacidade, versão ' || versao)
$$;
create or replace function public.maps_items_audita() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  eu record; ultimo record; v_tipo text; v_alvo text; v_antes jsonb; v_depois jsonb; base jsonb;
  v_item text := new.kind || ':' || new.id;
begin
  if tg_op = 'UPDATE' and not old.deleted then v_antes := public.auditoria_resumo(new.empresa, old.data); end if;
  if not new.deleted then v_depois := public.auditoria_resumo(new.empresa, new.data); end if;
  if v_antes is not distinct from v_depois then return null; end if;
  v_tipo := case when v_antes is null then 'criou' when v_depois is null then 'excluiu' else 'alterou' end;

  -- a lista inicial de culturas, a fazenda e a safra de partida não são ação de ninguém
  if tg_op = 'INSERT' and ((new.kind = 'farms' and new.id = 'principal') or (new.kind = 'seasons' and new.id = 's1')
    or (new.kind = 'crops' and new.id in ('soja','milho','algodao','trigo','girassol','canola','sorgo','feijao','arroz','aveia','cana','cafe','pastagem','eucalipto'))) then
    return null;
  end if;

  base := case when new.deleted and tg_op = 'UPDATE' then old.data else new.data end;
  if new.kind = 'plantings' then
    select 'Talhão ' || (f.data ->> 'number') into v_alvo from public.maps_items f
      where f.empresa = new.empresa and f.kind = 'fields' and f.id = split_part(new.id, '|', 1) and not f.deleted;
    if v_alvo is null then return null; end if; -- o talhão foi excluído junto: já está registrado
    v_alvo := v_alvo || coalesce(', ' || (select s.data ->> 'name' from public.maps_items s where s.empresa = new.empresa and s.kind = 'seasons' and s.id = split_part(new.id, '|', 2)), '');
  elsif new.kind = 'fields' then v_alvo := 'Talhão ' || coalesce(base ->> 'number', '');
  else v_alvo := case new.kind when 'farms' then 'Fazenda ' when 'seasons' then 'Safra ' when 'places' then 'Local ' else 'Cultura ' end || coalesce(base ->> 'name', '');
  end if;

  select p.id, p.nome, p.funcao into eu from public.perfis p where p.id = auth.uid();

  -- digitação contínua no mesmo item vira um registro só
  select a.* into ultimo from public.auditoria a where a.empresa = new.empresa and a.item = v_item order by a.id desc limit 1;
  if ultimo.id is not null and ultimo.por is not distinct from eu.id and ultimo.em > now() - interval '5 minutes' and v_tipo = 'alterou' and ultimo.tipo in ('criou', 'alterou') then
    if ultimo.antes is not distinct from v_depois then
      delete from public.auditoria where id = ultimo.id;
    else
      update public.auditoria set depois = v_depois, alvo = left(v_alvo, 200), em = now() where id = ultimo.id;
    end if;
    return null;
  end if;
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo, item, antes, depois)
  values (new.empresa, eu.id, coalesce(eu.nome, 'Servidor'), coalesce(eu.funcao, 'SUPORTE'), v_tipo, left(v_alvo, 200), v_item, v_antes, v_depois);
  return null;
end $$;

-- ---------- Avisos por assunto ----------
alter table public.avisos add column categoria text not null default 'geral' check (categoria in ('geral', 'pagamento', 'manutencao', 'urgente'));

-- ---------- Pedidos dos clientes ao suporte ----------
create table public.pedidos (
  id uuid primary key default gen_random_uuid(),
  empresa text not null references public.empresas (codigo),
  tipo text not null check (tipo in ('plugin', 'excluir_perfil', 'excluir_empresa', 'selo')),
  plugin text,
  perfil uuid references public.perfis (id) on delete set null,
  perfil_nome text not null default '',
  de date,
  ate date,
  motivo text not null default '' check (length(motivo) <= 500),
  por uuid,
  por_nome text not null,
  em timestamptz not null default now(),
  status text not null default 'aberto' check (status in ('aberto', 'atendido', 'recusado')),
  resposta text not null default '' check (length(resposta) <= 500),
  respondido_por text,
  respondido_em timestamptz
);
create index pedidos_abertos on public.pedidos (status, em desc);
create index pedidos_empresa on public.pedidos (empresa, em desc);
create index pedidos_perfil on public.pedidos (perfil);
alter table public.pedidos enable row level security;
revoke all on public.pedidos from anon, authenticated;
grant select on public.pedidos to authenticated;
grant select, insert, update on public.pedidos to service_role;
create policy "ver pedidos" on public.pedidos for select to authenticated
  using ((select public.meu_papel()) = 'SUPORTE'
    or (empresa = (select public.minha_empresa()) and ((select public.meu_papel()) = 'ADM' or por = (select auth.uid()))));
alter publication supabase_realtime add table public.pedidos;
insert into public.pedidos (empresa, tipo, plugin, por_nome, em)
  select empresa, 'plugin', plugin, coalesce(pedido_por, 'Administrador'), alterado_em from public.plugins where status = 'pedido';

-- ---------- Auditoria com selo ----------
create table public.auditoria_selos (
  codigo text primary key,
  empresa text not null references public.empresas (codigo),
  empresa_nome text not null,
  de timestamptz not null,
  ate timestamptz not null,
  qtd integer not null,
  hash text not null,
  gerado_em timestamptz not null default now(),
  gerado_por text not null,
  -- preenchida se nomes saírem por exclusão de dados: o selo é refeito e isso fica dito
  nota text not null default ''
);
create index auditoria_selos_empresa on public.auditoria_selos (empresa, gerado_em desc);
alter table public.auditoria_selos enable row level security;
revoke all on public.auditoria_selos from anon, authenticated;
grant select on public.auditoria_selos to authenticated;
grant select on public.auditoria_selos to service_role;
create policy "ver selos" on public.auditoria_selos for select to authenticated
  using ((select public.meu_papel()) = 'SUPORTE' or ((select public.meu_papel()) = 'ADM' and empresa = (select public.minha_empresa())));

create function public.auditoria_resumida(p_empresa text, p_de timestamptz, p_ate timestamptz) returns table (qtd integer, hash text) language sql stable security definer set search_path = '' as $$
  select count(*)::integer, encode(sha256(convert_to(coalesce(string_agg(
    concat_ws('|', a.id, extract(epoch from a.em), a.por, a.por_nome, a.papel, a.tipo, a.alvo, a.antes::text, a.depois::text), E'\n' order by a.em, a.id), ''), 'UTF8')), 'hex')
  from public.auditoria a where a.empresa = p_empresa and a.em between p_de and p_ate
$$;

-- só a função de servidor chama, depois de conferir que é o suporte
create function public.selar_auditoria(p_empresa text, p_de timestamptz, p_ate timestamptz, p_por text) returns json language plpgsql security definer set search_path = '' as $$
declare
  c record; v_nome text; v_codigo text;
  -- um registro recente ainda pode juntar digitação: fica fora do selo
  v_ate timestamptz := least(p_ate, now() - interval '6 minutes');
begin
  select nome into v_nome from public.empresas where codigo = p_empresa;
  if v_nome is null then raise exception 'EMPRESA'; end if;
  select * into c from public.auditoria_resumida(p_empresa, p_de, v_ate);
  if c.qtd = 0 then raise exception 'VAZIO'; end if;
  v_codigo := upper(regexp_replace(substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 17, 16), '(.{4})(.{4})(.{4})(.{4})', '\1-\2-\3-\4'));
  insert into public.auditoria_selos (codigo, empresa, empresa_nome, de, ate, qtd, hash, gerado_por) values (v_codigo, p_empresa, v_nome, p_de, v_ate, c.qtd, c.hash, p_por);
  return json_build_object('codigo', v_codigo, 'qtd', c.qtd);
end $$;

-- aberta a qualquer pessoa que tenha o código impresso no documento
create function public.verificar_selo(p_codigo text) returns json language plpgsql stable security definer set search_path = '' as $$
declare s record; c record;
begin
  select * into s from public.auditoria_selos where codigo = upper(trim(p_codigo));
  if s.codigo is null then return null; end if;
  select * into c from public.auditoria_resumida(s.empresa, s.de, s.ate);
  return json_build_object('codigo', s.codigo, 'empresa', s.empresa_nome, 'de', s.de, 'ate', s.ate, 'qtd', s.qtd, 'hash', s.hash, 'gerado_em', s.gerado_em, 'gerado_por', s.gerado_por, 'nota', s.nota,
    'integro', c.hash = s.hash and c.qtd = s.qtd);
end $$;

-- ---------- Exclusão definitiva, 30 dias depois ----------
create function public.limpar_exclusoes() returns void language plpgsql security definer set search_path = '' as $$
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

  for p in select * from public.perfis where excluir_em <= now() loop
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
end $$;

revoke execute on function public.auditoria_resumida(text, timestamptz, timestamptz), public.selar_auditoria(text, timestamptz, timestamptz, text), public.verificar_selo(text), public.limpar_exclusoes() from public, anon, authenticated;
grant execute on function public.selar_auditoria(text, timestamptz, timestamptz, text) to service_role;
grant execute on function public.verificar_selo(text) to anon, authenticated;

commit;
