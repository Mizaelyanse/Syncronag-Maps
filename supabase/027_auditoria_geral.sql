-- Correções da auditoria geral de 24/12/2026. Rodar depois de 026.
begin;

-- 1. A cópia diária guardava só os mapas. Agora leva também ordens, estoque, cadastros e análises de solo (sem os PDFs). Só o servidor lê: tem salário.
create table public.copias_gestao (
  id bigint generated always as identity primary key,
  empresa text not null references public.empresas (codigo) on delete cascade,
  feita_em timestamptz not null default now(),
  ate timestamptz not null default now(),
  resumo text not null,
  dados jsonb not null
);
create index copias_gestao_empresa on public.copias_gestao (empresa, feita_em desc);

-- o que alguém apaga do mapa fica 30 dias aqui, inteiro
create table public.maps_lixeira (
  id bigint generated always as identity primary key,
  empresa text not null references public.empresas (codigo) on delete cascade,
  kind text not null,
  item text not null,
  data jsonb not null,
  por uuid,
  em timestamptz not null default now()
);
create index maps_lixeira_empresa on public.maps_lixeira (empresa, em desc);
alter table public.copias_gestao enable row level security;
alter table public.maps_lixeira enable row level security;
revoke all on public.copias_gestao, public.maps_lixeira from anon, authenticated;
grant select, insert, update, delete on public.copias_gestao, public.maps_lixeira to service_role;

create function public.maps_guarda_apagado() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.maps_lixeira (empresa, kind, item, data, por) values (old.empresa, old.kind, old.id, old.data, auth.uid());
  return null;
end $$;
create trigger maps_guarda_apagado after update on public.maps_items for each row when (new.deleted and not old.deleted) execute function public.maps_guarda_apagado();
create trigger maps_guarda_apagado after update on public.maps_plugin_items for each row when (new.deleted and not old.deleted) execute function public.maps_guarda_apagado();

create function public.copiar_gestao(p_empresa text) returns bigint language plpgsql security definer set search_path = '' as $$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text), ''[]'') from public.%I x where x.empresa = $1', t) into l using p_empresa;
    v := v || jsonb_build_object(t, l); n := n + jsonb_array_length(l);
  end loop;
  select coalesce(jsonb_agg(to_jsonb(p) order by to_jsonb(p)::text), '[]') into l from public.ordens_produtos p join public.ordens o on o.id = p.ordem where o.empresa = p_empresa;
  v := v || jsonb_build_object('ordens_produtos', l);
  if n = 0 then return null; end if;
  v_resumo := md5(v::text);
  select id, resumo into u from public.copias_gestao where empresa = p_empresa order by id desc limit 1;
  if u.resumo = v_resumo then
    update public.copias_gestao set ate = now() where id = u.id;
    return u.id;
  end if;
  insert into public.copias_gestao (empresa, resumo, dados) values (p_empresa, v_resumo, v) returning id into v_id;
  return v_id;
end $$;
-- devolve só o que falta hoje; o que existe não é tocado. Usada pelo suporte técnico, direto no servidor
create function public.devolver_gestao(p_id bigint) returns integer language plpgsql security definer set search_path = '' as $$
declare c public.copias_gestao; t text; n int := 0; m int;
begin
  select * into c from public.copias_gestao where id = p_id;
  if not found then raise exception 'COPIA'; end if;
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras'] loop
    -- quem registrou pode já ter saído do sistema
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, case when x ? ''por'' and not exists (select 1 from auth.users w where w.id = (x ->> ''por'')::uuid) then x || ''{"por":null}'' else x end)).* from jsonb_array_elements($1) x on conflict do nothing', t) using c.dados -> t;
    get diagnostics m = row_count; n := n + m;
  end loop;
  return n;
end $$;

create or replace function public.rotina_diaria() returns void language plpgsql security definer set search_path = '' as $$
declare e record;
begin
  for e in select codigo from public.empresas where codigo <> 'syncronag' loop
    -- o problema de uma empresa não pode deixar as outras sem cópia
    begin perform public.copiar_mapas(e.codigo, 'diaria'); exception when others then raise warning 'cópia de %: %', e.codigo, sqlerrm; end;
    begin perform public.copiar_gestao(e.codigo); exception when others then raise warning 'cópia da gestão de %: %', e.codigo, sqlerrm; end;
  end loop;
  delete from public.copias where ate < now() - interval '14 days';
  delete from public.copias_gestao where ate < now() - interval '14 days';
  delete from public.maps_lixeira where em < now() - interval '30 days';
  delete from public.visitas_erros where em < now() - interval '1 day';
  delete from public.erros where ultimo < now() - interval '30 days';
  -- telefone e e-mail de quem pediu só servem para devolver o acesso
  delete from public.recuperacoes where coalesce(respondido_em, em) < now() - interval '30 days';
end $$;

-- 2. Exclusão definitiva: o problema de um não segura os outros, e o nome de quem saiu também sai das ordens, do estoque, dos laudos e das TVs
create or replace function public.limpar_exclusoes() returns void language plpgsql security definer set search_path = '' as $$
declare p record; e record; v_validos text[]; v_marca text;
begin
  for e in select codigo from public.empresas where excluida and excluir_em <= now() and codigo <> 'syncronag' loop
    begin
      delete from public.pedidos where empresa = e.codigo;
      delete from public.auditoria_selos where empresa = e.codigo;
      delete from public.auditoria where empresa = e.codigo;
      delete from public.avisos where empresa = e.codigo;
      delete from public.maps_plugin_items where empresa = e.codigo;
      delete from public.maps_items where empresa = e.codigo;
      delete from public.plugins where empresa = e.codigo;
      delete from auth.users where id in (select id from public.perfis where empresa = e.codigo);
      delete from public.empresas where codigo = e.codigo;
    exception when others then raise warning 'exclusão de %: %', e.codigo, sqlerrm; end;
  end loop;

  for p in select * from public.perfis where excluir_em <= now() or vence_em <= now() loop
    begin
      -- o histórico da empresa continua, sem o nome da pessoa
      select coalesce(array_agg(s.codigo), '{}') into v_validos from public.auditoria_selos s, lateral public.auditoria_resumida(s.empresa, s.de, s.ate) c where s.empresa = p.empresa and c.hash = s.hash;
      v_marca := p.nome || ' (' || p.login || ')';
      update public.auditoria set alvo = replace(replace(alvo, 'Usuário ' || v_marca, 'Usuário excluído'), v_marca, 'usuário excluído') where empresa = p.empresa and position(v_marca in alvo) > 0;
      update public.auditoria set por = null, por_nome = 'Usuário excluído',
        antes = case when tipo = 'acesso' then null else antes end, depois = case when tipo = 'acesso' then null else depois end
        where empresa = p.empresa and por = p.id;
      update public.pedidos set perfil_nome = 'Usuário excluído', motivo = '' where perfil = p.id;
      update public.pedidos set por = null, por_nome = 'Usuário excluído' where por = p.id;
      update public.ordens set por = null, por_nome = 'Usuário excluído' where por = p.id;
      -- estes guardam só o nome: não mexe se outra pessoa da empresa se chama igual
      if not exists (select 1 from public.perfis x where x.empresa = p.empresa and x.nome = p.nome and x.id <> p.id) then
        update public.estoque_movimentos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.solo_laudos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.tvs set ligada_por = 'Usuário excluído' where empresa = p.empresa and ligada_por = p.nome;
      end if;
      update public.auditoria_selos s set hash = c.hash, nota = 'Selo refeito em ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || ': o nome de uma pessoa saiu por exclusão de dados. O restante não mudou.'
        from public.auditoria_selos b, lateral public.auditoria_resumida(b.empresa, b.de, b.ate) c
        where b.codigo = s.codigo and s.codigo = any (v_validos) and c.hash <> s.hash;
      delete from auth.users where id = p.id;
    exception when others then raise warning 'exclusão do perfil %: %', p.id, sqlerrm; end;
  end loop;
end $$;

-- 3. Na auditoria, quem é TI ou Operador aparecia como Administrador ou Técnico
create or replace function public.solo_audita(p_tipo text, p_alvo text) returns void language sql security definer set search_path = '' as $$
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) select p.empresa, p.id, p.nome, p.funcao, p_tipo, left(p_alvo, 200) from public.perfis p where p.id = auth.uid()
$$;
create or replace function public.audita_ordem(p_tipo text, p_alvo text, p_antes jsonb default null, p_depois jsonb default null) returns void language sql security definer set search_path = '' as $$
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo, antes, depois) select p.empresa, p.id, p.nome, p.funcao, p_tipo, left(p_alvo, 200), p_antes, p_depois from public.perfis p where p.id = auth.uid()
$$;

-- 4. Horímetro digitado errado numa ordem continuava na máquina depois de corrigir ou excluir a ordem
create function public.ordem_horimetro(p_maquina uuid, p_inicial numeric, p_final numeric) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_maquina is null or p_final is null then return; end if;
  perform set_config('app.ordem', '1', true);
  -- só se o valor da máquina veio mesmo desta ordem
  update public.ordens_equipamentos set horimetro = coalesce((select max(hor_final) from public.ordens where maquina = p_maquina), p_inicial) where id = p_maquina and horimetro = p_final;
  perform set_config('app.ordem', '', true);
end $$;
create or replace function public.ordem_salvar(p_id uuid, p jsonb, p_editar boolean default false) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_empresa text := public.minha_empresa(); v_nome text; o public.ordens; f public.ordens_funcionarios; m public.ordens_equipamentos; i public.ordens_equipamentos; s public.ordens_salarios;
  v_talhao text; v_existe boolean; v_horas numeric; v_valor numeric := 0; v_litros numeric; v_preco numeric; x jsonb; v_q numeric; a public.ordens; v_antes jsonb; v_esperado numeric; v_mudou boolean;
begin
  if v_empresa is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('os:' || v_empresa));
  select * into o from public.ordens where id = p_id;
  v_existe := found;
  if v_existe and o.empresa <> v_empresa then raise exception 'OS_ACESSO'; end if;
  -- a mesma ordem de novo, porque a resposta se perdeu no caminho
  if v_existe and not p_editar then return o.numero; end if;
  if p_editar and not v_existe then raise exception 'OS_SUMIU'; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  v_talhao := public.solo_talhao(v_empresa, p ->> 'campo');
  if v_talhao is null then raise exception 'SOLO_TALHAO'; end if;
  if (p ->> 'data')::date > current_date + 1 then raise exception 'OS_DATA'; end if;
  select * into f from public.ordens_funcionarios where id = (p ->> 'funcionario')::uuid and empresa = v_empresa;
  if not found then raise exception 'OS_CADASTRO'; end if;
  if p ->> 'maquina' is not null then
    select * into m from public.ordens_equipamentos where id = (p ->> 'maquina')::uuid and empresa = v_empresa and classe = 'maquina';
    if not found then raise exception 'OS_CADASTRO'; end if;
  end if;
  if p ->> 'implemento' is not null then
    select * into i from public.ordens_equipamentos where id = (p ->> 'implemento')::uuid and empresa = v_empresa and classe = 'implemento';
    if not found then raise exception 'OS_CADASTRO'; end if;
  end if;
  if jsonb_typeof(coalesce(p -> 'produtos', '[]')) <> 'array' or jsonb_array_length(coalesce(p -> 'produtos', '[]')) > 40 then raise exception 'ESTOQUE_VALOR'; end if;
  if p ->> 'tipo' in ('Pulverização', 'Dessecação', 'Aplicação com drone') and jsonb_array_length(coalesce(p -> 'produtos', '[]')) = 0 then raise exception 'OS_PRODUTO'; end if;
  if p ->> 'tanque' is not null and not exists (select 1 from public.estoque_itens where id = (p ->> 'tanque')::uuid and empresa = v_empresa and categoria = 'Combustível' and unidade = 'L') then raise exception 'OS_CADASTRO'; end if;

  if v_existe then
    a := o;
    v_antes := public.ordem_resumo(p_id);
    perform public.estoque_devolve(p_id);
    delete from public.ordens_produtos where ordem = p_id;
    delete from public.ordens_custos where ordem = p_id;
  else
    insert into public.ordens (id, empresa, numero, campo, safra, tipo, data, inicio, fim, funcionario, funcionario_nome, por, por_nome)
    values (p_id, v_empresa, public.ordem_numero(v_empresa), p ->> 'campo', p ->> 'safra', p ->> 'tipo', (p ->> 'data')::date, (p ->> 'inicio')::time, (p ->> 'fim')::time, f.id, f.nome, auth.uid(), v_nome);
  end if;
  update public.ordens set campo = p ->> 'campo', tipo = p ->> 'tipo', data = (p ->> 'data')::date, inicio = (p ->> 'inicio')::time, fim = (p ->> 'fim')::time, area = (p ->> 'area')::numeric,
    funcionario = f.id, funcionario_nome = f.nome, maquina = m.id, maquina_nome = coalesce(m.nome, ''), implemento = i.id, implemento_nome = coalesce(i.nome, ''),
    hor_inicial = (p ->> 'hor_inicial')::numeric, hor_final = (p ->> 'hor_final')::numeric, diesel_gasto = (p ->> 'diesel_gasto')::numeric, abastecido = (p ->> 'abastecido')::numeric,
    tanque = (p ->> 'tanque')::uuid, diesel_preco = (p ->> 'diesel_preco')::numeric, observacao = coalesce(p ->> 'observacao', ''), alterado_em = case when v_existe then now() end
  where id = p_id returning * into o;

  for x in select * from jsonb_array_elements(coalesce(p -> 'produtos', '[]')) loop
    v_q := round((x ->> 'quantidade')::numeric, 3);
    if v_q is null or v_q <= 0 then raise exception 'ESTOQUE_VALOR'; end if;
    v_valor := v_valor + public.estoque_tira(v_empresa, (x ->> 'item')::uuid, v_q, p_id, o.data, v_nome);
    insert into public.ordens_produtos (ordem, item, nome, unidade, quantidade) select p_id, id, nome, unidade, v_q from public.estoque_itens where id = (x ->> 'item')::uuid;
  end loop;
  if o.tanque is not null and o.abastecido > 0 then perform public.estoque_tira(v_empresa, o.tanque, o.abastecido, p_id, o.data, v_nome); end if;
  if v_existe then perform public.ordem_horimetro(a.maquina, a.hor_inicial, a.hor_final); end if;
  if m.id is not null and o.hor_final > coalesce(m.horimetro, 0) then
    perform set_config('app.ordem', '1', true);
    update public.ordens_equipamentos set horimetro = o.hor_final where id = m.id;
    perform set_config('app.ordem', '', true);
  end if;

  -- fim antes do começo é virada de noite
  v_horas := extract(epoch from o.fim - o.inicio) / 3600;
  if v_horas < 0 then v_horas := v_horas + 24; end if;
  select * into s from public.ordens_salarios where funcionario = f.id;
  v_litros := coalesce(o.diesel_gasto, o.abastecido, 0);
  v_preco := coalesce((select nullif(custo, 0) from public.estoque_itens where id = o.tanque), o.diesel_preco);
  insert into public.ordens_custos (ordem, empresa, horas, mao_obra, diesel, produtos)
  values (p_id, v_empresa, v_horas, round(v_horas * s.mensal / s.horas, 2), case when v_litros = 0 then 0 else round(v_litros * v_preco, 2) end, round(v_valor, 2));
  perform public.audita_ordem(case when v_existe then 'alterou' else 'criou' end, 'OS ' || o.numero || ', ' || o.tipo || ' no ' || lower(left(v_talhao, 1)) || substr(v_talhao, 2) || ', em ' || to_char(o.data, 'DD/MM/YYYY'), v_antes, public.ordem_resumo(p_id));

  -- litros abaixo do que o consumo da máquina dá, ou abaixo do que já constava
  v_esperado := case when m.id is not null and m.tipo <> 'Drone' then m.consumo * (o.hor_final - o.hor_inicial) end;
  v_mudou := not v_existe or (o.abastecido, o.diesel_gasto, o.hor_inicial, o.hor_final, o.maquina) is distinct from (a.abastecido, a.diesel_gasto, a.hor_inicial, a.hor_final, a.maquina);
  if v_mudou and o.abastecido < v_esperado - 0.5 then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, abastecido %s L, abaixo do calculado de %s L', o.numero, public.os_num(o.abastecido), public.os_num(v_esperado))); end if;
  if v_mudou and o.diesel_gasto < v_esperado - 0.5 then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, diesel gasto %s L, abaixo do calculado de %s L', o.numero, public.os_num(o.diesel_gasto), public.os_num(v_esperado))); end if;
  if coalesce(o.abastecido, 0) < coalesce(a.abastecido, 0) then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, litros abastecidos baixaram de %s para %s', o.numero, public.os_num(a.abastecido), public.os_num(coalesce(o.abastecido, 0)))); end if;
  if coalesce(o.diesel_gasto, 0) < coalesce(a.diesel_gasto, 0) then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, diesel gasto baixou de %s para %s L', o.numero, public.os_num(a.diesel_gasto), public.os_num(coalesce(o.diesel_gasto, 0)))); end if;
  return o.numero;
end $$;
create or replace function public.ordem_excluir(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); o public.ordens; v_antes jsonb;
begin
  if v_empresa is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('os:' || v_empresa));
  select * into o from public.ordens where id = p_id and empresa = v_empresa;
  if not found then return; end if;
  v_antes := public.ordem_resumo(p_id);
  perform public.estoque_devolve(p_id);
  delete from public.ordens where id = p_id;
  perform public.ordem_horimetro(o.maquina, o.hor_inicial, o.hor_final);
  perform public.audita_ordem('excluiu', 'OS ' || o.numero || ', ' || o.tipo, v_antes);
  perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s excluída, %s de %s, com %s L de diesel gasto e %s L abastecidos', o.numero, o.tipo, to_char(o.data, 'DD/MM/YYYY'), public.os_num(coalesce(o.diesel_gasto, 0)), public.os_num(coalesce(o.abastecido, 0))));
end $$;

-- 5. A TV não recebe mais o telefone e as observações dos locais e talhões: ela não mostra, e fica ligada sem senha
CREATE OR REPLACE FUNCTION public.tv_dados(p_segredo text, p_versao text DEFAULT ''::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t record; v_versao text; v_solo boolean; v_locais boolean;
begin
  select x.*, e.nome as empresa_nome, e.ativa and not e.excluida as vale into t from public.tvs x left join public.empresas e on e.codigo = x.empresa where x.segredo = public.tv_resumo(coalesce(p_segredo, ''));
  if not found then return json_build_object('estado', 'fim'); end if;
  if t.empresa is null then return json_build_object('estado', case when t.criada_em > now() - interval '30 minutes' then 'espera' else 'fim' end); end if;
  if not t.vale or not exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'tv' and status = 'ativo') then return json_build_object('estado', 'parada'); end if;
  if t.vista_em is null or t.vista_em < now() - interval '1 minute' then update public.tvs set vista_em = now() where id = t.id; end if;
  v_solo := exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'solo' and status = 'ativo');
  v_locais := exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'locais' and status = 'ativo');
  v_versao := md5(concat_ws('|', t.mudou_em, t.empresa_nome, v_solo, v_locais,
    (select max(updated_at) from public.maps_items where empresa = t.empresa), (select max(updated_at) from public.maps_plugin_items where empresa = t.empresa),
    (select string_agg(id::text || campo, ',' order by id) from public.solo_amostras where empresa = t.empresa)));
  if v_versao = p_versao then return json_build_object('estado', 'igual'); end if;
  return json_build_object('estado', 'ok', 'versao', v_versao, 'empresa', t.empresa_nome, 'ajustes', t.ajustes,
    'itens', (select coalesce(json_agg(json_build_object('k', x.kind || ':' || x.id, 'd', x.data - 'phone' - 'notes') order by x.created_at), '[]') from (
      select kind, id, data, created_at from public.maps_items where empresa = t.empresa and not deleted
      union all select kind, id, data, created_at from public.maps_plugin_items where empresa = t.empresa and not deleted and v_locais) x),
    'solo', case when v_solo then (select coalesce(json_agg(json_build_object('id', a.id, 'laudo', a.laudo, 'campo', a.campo, 'data', a.data, 'laboratorio', a.laboratorio, 'descricao', a.descricao, 'de', a.de, 'ate', a.ate, 'cultura', a.cultura, 'valores', a.valores, 'abaixo', a.abaixo, 'safra', a.safra)), '[]') from public.solo_amostras a where a.empresa = t.empresa) else '[]'::json end,
    'novidades', '[]'::json);
end $function$;

-- 6. Funções que só gatilhos e o servidor usam
revoke execute on function public.perfis_limite(), public.perfis_primeiro_editor(), public.perfis_senha_inicial(), public.perfis_visita(), public.solo_laudos_audita(), public.solo_tratos_audita(), public.solo_tratos_confere(),
  public.maps_guarda_apagado(), public.copiar_gestao(text), public.devolver_gestao(bigint), public.ordem_horimetro(uuid, numeric, numeric) from public, anon, authenticated;

create index ordens_por on public.ordens (por);
create index ordens_custos_empresa on public.ordens_custos (empresa);
create index ordens_salarios_empresa on public.ordens_salarios (empresa);
create index erros_empresa on public.erros (empresa);
create index recuperacoes_empresa on public.recuperacoes (empresa);
create index recuperacoes_perfil on public.recuperacoes (perfil);
commit;
