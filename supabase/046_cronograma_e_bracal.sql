-- Exclusão com autorização do ADM, serviço braçal com equipe, prioridade e cronograma, diesel baixo e saída liberada ao operador. Rodar depois de 045.
begin;
-- vazio é o de sempre: mecanizado, uma pessoa, sem prioridade
alter table public.ordens add column bracal boolean, add column prioridade smallint check (prioridade between 1 and 3), add column equipe jsonb check (jsonb_typeof(equipe) = 'array'), add column local text check (length(local) between 1 and 60),
  -- o que vai para o celular quando o cronograma for enviado
  add column missao jsonb check (pg_column_size(missao) < 8000), add column enviada_em timestamptz,
  add column exclusao jsonb;
alter table public.servicos alter column contorno drop not null, add column bracal boolean, add column prioridade smallint check (prioridade between 1 and 3), add column equipe jsonb check (jsonb_typeof(equipe) = 'array'), add column local text check (length(local) between 1 and 60);
alter table public.toneis add column minimo numeric(14, 1) check (minimo > 0), add column avisou_em timestamptz, add column liberados uuid[];
grant insert (minimo, liberados), update (minimo, liberados) on public.toneis to authenticated;

-- "no talhão 5", ou "em Silo 2" quando não é em talhão
create function public.onde(p_empresa text, p_campo text, p_local text) returns text language sql stable security definer set search_path = '' as $$
  select coalesce('em ' || p_local, 'no ' || lower(left(t, 1)) || substr(t, 2), 'em talhão excluído') from (select public.solo_talhao(p_empresa, p_campo) t) x
$$;
create function public.avisar_adm(p_empresa text, p_titulo text, p_texto text, p_categoria text, p_nome text) returns void language sql security definer set search_path = '' as $$
  insert into public.avisos (empresa, titulo, texto, para, por_nome, categoria) values (p_empresa, left(p_titulo, 100), left(p_texto, 2000), 'ADM', coalesce(p_nome, 'Sistema'), p_categoria)
$$;

-- as horas são de cada um: a equipe inteira conta. Falta um salário, falta o custo
create function public.custo_da_equipe(p_horas numeric, p_funcionario uuid, p_equipe jsonb) returns numeric language sql stable security definer set search_path = '' as $$
  select case when bool_or(s.mensal is null) then null else sum(round(p_horas * s.mensal / s.horas, 2)) end
  from (select p_funcionario id union select (e ->> 'id')::uuid from jsonb_array_elements(coalesce(p_equipe, '[]')) e) w left join public.ordens_salarios s on s.funcionario = w.id
$$;
CREATE OR REPLACE FUNCTION public.ordem_salvar(p_id uuid, p jsonb, p_editar boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa text := public.minha_empresa(); v_nome text; o public.ordens; f public.ordens_funcionarios; m public.ordens_equipamentos; i public.ordens_equipamentos;
  v_talhao text; v_existe boolean; v_horas numeric; v_valor numeric := 0; v_litros numeric; v_preco numeric; x jsonb; v_q numeric; a public.ordens; v_antes jsonb; v_esperado numeric; v_mudou boolean; v_etapa text; v_final date; v_local text; v_equipe jsonb;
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
  -- aberta: só o começo. fechada: com data e horímetro finais. Sem etapa é a ordem com horários, das versões até a 1.34
  v_etapa := case when p ->> 'etapa' in ('aberta', 'fechada') then p ->> 'etapa' when v_existe and o.aberta then 'aberta' when v_existe and o.horas is not null then 'fechada' end;
  if v_etapa = 'aberta' then p := p || jsonb_build_object('hor_final', p -> 'hor_inicial', 'diesel_gasto', null, 'abastecido', null, 'tanque', null, 'diesel_preco', null); end if;
  if v_etapa is not null then p := p || '{"inicio": "00:00", "fim": "00:00"}'; end if;
  -- o serviço braçal também pode ser fora dos talhões: o silo, a sede, o curral
  v_local := case when p ->> 'campo' = 'local' then coalesce(nullif(left(btrim(coalesce(p ->> 'local', '')), 60), ''), o.local) end;
  v_talhao := coalesce(v_local, public.solo_talhao(v_empresa, p ->> 'campo'));
  if v_talhao is null then raise exception 'SOLO_TALHAO'; end if;
  -- com a pintura programada, a ordem pode ser de um dia que ainda vem
  if (p ->> 'data')::date > current_date + (case when v_etapa = 'aberta' or current_setting('app.programa', true) = '1' then 60 else 1 end) then raise exception 'OS_DATA'; end if;
  if v_etapa = 'fechada' then
    v_final := coalesce((p ->> 'data_final')::date, o.data_final);
    if v_final is null or v_final < (p ->> 'data')::date or v_final > current_date + 1 then raise exception 'OS_FINAL'; end if;
    v_horas := coalesce((p ->> 'hor_final')::numeric - (p ->> 'hor_inicial')::numeric, (p ->> 'horas')::numeric, o.horas);
    if v_horas is null or v_horas < 0 or v_horas > 5000 then raise exception 'OS_HORAS'; end if;
  end if;
  select * into f from public.ordens_funcionarios where id = (p ->> 'funcionario')::uuid and empresa = v_empresa;
  if not found then raise exception 'OS_CADASTRO'; end if;
  if p ? 'equipe' then
    if jsonb_typeof(p -> 'equipe') <> 'array' or jsonb_array_length(p -> 'equipe') > 20 then raise exception 'OS_CADASTRO'; end if;
    select nullif(coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'nome', w.nome) order by w.nome), '[]'), '[]') into v_equipe from public.ordens_funcionarios w where w.empresa = v_empresa and w.id <> f.id and (p -> 'equipe') ? w.id::text;
    if coalesce(jsonb_array_length(v_equipe), 0) <> (select count(distinct e) from jsonb_array_elements_text(p -> 'equipe') e where e <> f.id::text) then raise exception 'OS_CADASTRO'; end if;
  else v_equipe := o.equipe; end if;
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
    tanque = (p ->> 'tanque')::uuid, diesel_preco = (p ->> 'diesel_preco')::numeric, observacao = coalesce(p ->> 'observacao', ''), aberta = v_etapa is not distinct from 'aberta', local = v_local, equipe = v_equipe, bracal = case when p ? 'bracal' then (p ->> 'bracal')::boolean else bracal end, prioridade = case when p ? 'prioridade' then (p ->> 'prioridade')::smallint else prioridade end, data_final = v_final, horas = case when v_etapa = 'fechada' then v_horas end, alterado_em = case when v_existe then now() end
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
  if v_etapa is null then
    v_horas := extract(epoch from o.fim - o.inicio) / 3600;
    if v_horas < 0 then v_horas := v_horas + 24; end if;
  end if;
  v_horas := coalesce(v_horas, 0);
  v_litros := coalesce(o.diesel_gasto, o.abastecido, 0);
  v_preco := coalesce((select nullif(custo, 0) from public.estoque_itens where id = o.tanque), o.diesel_preco);
  insert into public.ordens_custos (ordem, empresa, horas, mao_obra, diesel, produtos)
  values (p_id, v_empresa, v_horas, public.custo_da_equipe(v_horas, f.id, v_equipe), case when v_litros = 0 then 0 else round(v_litros * v_preco, 2) end, round(v_valor, 2));
  perform public.audita_ordem(case when v_existe then 'alterou' else 'criou' end, 'OS ' || o.numero || ', ' || o.tipo || ' ' || public.onde(v_empresa, o.campo, o.local) || ', em ' || to_char(o.data, 'DD/MM/YYYY'), v_antes, public.ordem_resumo(p_id));

  -- litros abaixo do que o consumo da máquina dá, ou abaixo do que já constava
  v_esperado := case when m.id is not null and m.tipo <> 'Drone' then m.consumo * (o.hor_final - o.hor_inicial) end;
  v_mudou := not v_existe or (o.abastecido, o.diesel_gasto, o.hor_inicial, o.hor_final, o.maquina) is distinct from (a.abastecido, a.diesel_gasto, a.hor_inicial, a.hor_final, a.maquina);
  if v_mudou and o.abastecido < v_esperado - 0.5 then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, abastecido %s L, abaixo do calculado de %s L', o.numero, public.os_num(o.abastecido), public.os_num(v_esperado))); end if;
  if v_mudou and o.diesel_gasto < v_esperado - 0.5 then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, diesel gasto %s L, abaixo do calculado de %s L', o.numero, public.os_num(o.diesel_gasto), public.os_num(v_esperado))); end if;
  if coalesce(o.abastecido, 0) < coalesce(a.abastecido, 0) then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, litros abastecidos baixaram de %s para %s', o.numero, public.os_num(a.abastecido), public.os_num(coalesce(o.abastecido, 0)))); end if;
  if coalesce(o.diesel_gasto, 0) < coalesce(a.diesel_gasto, 0) then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, diesel gasto baixou de %s para %s L', o.numero, public.os_num(a.diesel_gasto), public.os_num(coalesce(o.diesel_gasto, 0)))); end if;
  return o.numero;
end $function$;
CREATE OR REPLACE FUNCTION public.ordem_resumo(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_strip_nulls(jsonb_build_object('talhao', coalesce(o.local, public.solo_talhao(o.empresa, o.campo)), 'estilo', case when o.bracal then 'braçal' end, 'prioridade', o.prioridade, 'servico', o.tipo, 'data', o.data, 'inicio', case when not o.aberta and o.horas is null then to_char(o.inicio, 'HH24:MI') end, 'fim', case when not o.aberta and o.horas is null then to_char(o.fim, 'HH24:MI') end,
    'situacao', case when o.aberta then 'aberta' when o.horas is not null then 'fechada' end, 'data_final', o.data_final, 'horas', public.os_num(o.horas), 'area', public.os_num(o.area),
    'funcionario', o.funcionario_nome || coalesce((select string_agg(', ' || (e ->> 'nome'), '') from jsonb_array_elements(o.equipe) e), ''), 'maquina', nullif(o.maquina_nome, ''), 'implemento', nullif(o.implemento_nome, ''), 'hor_inicial', public.os_num(o.hor_inicial), 'hor_final', case when not o.aberta then public.os_num(o.hor_final) end,
    'diesel_gasto', public.os_num(o.diesel_gasto), 'abastecido', public.os_num(o.abastecido),
    'produtos', (select string_agg(p.nome || ' ' || public.os_num(p.quantidade) || ' ' || p.unidade, ', ' order by p.nome) from public.ordens_produtos p where p.ordem = o.id), 'observacao', nullif(o.observacao, '')))
  from public.ordens o where o.id = p_id
$function$;
CREATE OR REPLACE FUNCTION public.servico_programar(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); v_numero text; v_campo text := p ->> 'campo'; v_geo jsonb; v_bracal boolean := coalesce((p ->> 'bracal')::boolean, false); v_local text; v_equipe jsonb; v_nome text := nullif(left(btrim(coalesce(p ->> 'nome', '')), 60), '');
begin
  if v_empresa is null or not coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  if v_bracal and v_campo = 'local' then v_local := nullif(left(btrim(coalesce(p ->> 'local', '')), 60), ''); end if;
  select data -> 'geometry', data ->> 'number' into v_geo, v_numero from public.maps_items where empresa = v_empresa and kind = 'fields' and id = v_campo and not deleted;
  if v_geo is null and v_local is null then raise exception 'SERVICO_TALHAO'; end if;
  if (select count(*) from public.servicos where empresa = v_empresa and status <> 'feito') >= 300 then raise exception 'SERVICO_LIMITE'; end if;
  if exists (select 1 from public.servicos where empresa = v_empresa and campo = v_campo and tipo = p ->> 'tipo' and p ->> 'ordem' is null and status <> 'feito' and id <> (p ->> 'id')::uuid) then raise exception 'SERVICO_REPETIDO|%', v_numero; end if;
  if p ->> 'operador' is not null and not exists (select 1 from public.perfis where id = (p ->> 'operador')::uuid and empresa = v_empresa and ativo and funcao in ('OPERADOR', 'TECNICO')) then raise exception 'SERVICO_OPERADOR'; end if;
  if jsonb_typeof(p -> 'equipe') = 'array' and jsonb_array_length(p -> 'equipe') > 0 then
    select jsonb_agg(jsonb_build_object('id', u.id, 'nome', u.nome) order by u.nome) into v_equipe from public.perfis u where u.empresa = v_empresa and u.ativo and u.funcao in ('OPERADOR', 'TECNICO') and (p -> 'equipe') ? u.id::text;
    if coalesce(jsonb_array_length(v_equipe), 0) <> (select count(distinct e) from jsonb_array_elements_text(p -> 'equipe') e) or jsonb_array_length(v_equipe) > 21 then raise exception 'SERVICO_OPERADOR'; end if;
  end if;
  if p ->> 'ordem' is not null and not exists (select 1 from public.ordens where id = (p ->> 'ordem')::uuid and empresa = v_empresa) then raise exception 'SERVICO_ACESSO'; end if;
  insert into public.servicos (id, empresa, campo, safra, tipo, cultura, largura, contorno, dia, operador, ordem, nome, recado, bracal, prioridade, equipe, local)
    values ((p ->> 'id')::uuid, v_empresa, v_campo, p ->> 'safra', p ->> 'tipo', case when p ->> 'tipo' = 'plantio' then p ->> 'cultura' end, (p ->> 'largura')::numeric, v_geo, coalesce((p ->> 'dia')::date, current_date), (p ->> 'operador')::uuid, (p ->> 'ordem')::uuid, v_nome, nullif(left(btrim(coalesce(p ->> 'recado', '')), 300), ''), nullif(v_bracal, false), (p ->> 'prioridade')::smallint, v_equipe, v_local)
    on conflict (id) do nothing;
  if found then perform public.solo_audita('acesso', format('Programou %s %s', coalesce(v_nome, public.servico_nome(p ->> 'tipo')), public.onde(v_empresa, v_campo, v_local))); end if;
end $function$;

-- manda para o celular o que ficou guardado na ordem. Uma ordem, uma missão
create function public.ordem_mandar(p_id uuid, p_servico uuid) returns void language plpgsql security definer set search_path = '' as $$
declare o public.ordens;
begin
  select * into o from public.ordens where id = p_id and empresa = public.minha_empresa() for update;
  if not found then raise exception 'OS_SUMIU'; end if;
  if not o.aberta or o.missao is null or exists (select 1 from public.servicos where ordem = p_id) then return; end if;
  perform public.servico_programar(o.missao || jsonb_build_object('id', p_servico, 'campo', o.campo, 'local', o.local, 'safra', o.safra, 'dia', o.data, 'ordem', p_id, 'bracal', coalesce(o.bracal, false), 'prioridade', o.prioridade,
    'nome', case when o.tipo = 'Outro serviço' then coalesce(nullif(btrim(o.observacao), ''), 'Outro serviço') else o.tipo end));
  update public.ordens set enviada_em = now() where id = p_id;
end $$;
drop function public.ordem_programar(uuid, jsonb, boolean, jsonb);
create function public.ordem_programar(p_id uuid, p jsonb, p_editar boolean, p_servico jsonb, p_enviar boolean default true) returns text language plpgsql security definer set search_path = '' as $$
declare v_numero text; v_status text;
begin
  perform set_config('app.programa', '1', true);
  v_numero := public.ordem_salvar(p_id, p, p_editar);
  perform set_config('app.programa', '', true);
  select status into v_status from public.servicos where ordem = p_id and empresa = public.minha_empresa();
  -- depois de começar, o que está no celular não muda
  if v_status is null or (p_editar and v_status = 'programado') then
    update public.ordens set missao = p_servico - 'id', enviada_em = null where id = p_id and empresa = public.minha_empresa();
    delete from public.servicos where ordem = p_id and empresa = public.minha_empresa();
    if p_enviar then perform public.ordem_mandar(p_id, (p_servico ->> 'id')::uuid); end if;
  end if;
  if p_servico ->> 'operador' is not null then
    update public.ordens_funcionarios set usuario = (p_servico ->> 'operador')::uuid where id = (p ->> 'funcionario')::uuid and empresa = public.minha_empresa() and usuario is distinct from (p_servico ->> 'operador')::uuid;
  end if;
  return v_numero;
end $$;
-- o cronograma inteiro de uma vez: ou vai tudo, ou não vai nada
create function public.ordens_enviar(p_ids uuid[]) returns uuid[] language plpgsql security definer set search_path = '' as $$
begin
  if public.minha_empresa() is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
  if coalesce(array_length(p_ids, 1), 0) not between 1 and 200 then raise exception 'OS_SUMIU'; end if;
  perform public.ordem_mandar(o.id, gen_random_uuid()) from (select id from public.ordens where id = any(p_ids) and empresa = public.minha_empresa() order by data, prioridade nulls last, criado_em) o;
  return (select coalesce(array_agg(id), '{}') from public.servicos where ordem = any(p_ids) and empresa = public.minha_empresa() and avisado_em is null and status = 'programado');
end $$;

CREATE OR REPLACE FUNCTION public.servico_enviar(p_id uuid, p_pintura text, p_feito integer, p_estado text, p_lng double precision DEFAULT NULL::double precision, p_lat double precision DEFAULT NULL::double precision)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos; u public.perfis; v_novo text;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  if p_estado is null or p_estado not in ('andando', 'parado', 'feito') then raise exception 'SERVICO_ESTADO'; end if;
  -- até a 1.30.3 o operador podia terminar: agora só para, e quem encerra é o ADM ou o Editor
  if p_estado = 'feito' then p_estado := 'parado'; end if;
  select * into s from public.servicos where id = p_id and empresa = u.empresa for update;
  if not found then return 'sumiu'; end if;
  if s.operador is not null and s.operador <> u.id and not coalesce(s.equipe @> jsonb_build_array(jsonb_build_object('id', u.id)), false) and u.papel not in ('ADM', 'EDITOR') then raise exception 'SERVICO_OUTRO'; end if;
  insert into public.servicos_pintura (servico, por, empresa, pintura) values (p_id, u.id, u.empresa, coalesce(p_pintura, ''))
    on conflict (servico, por) do update set pintura = excluded.pintura, mudou_em = now() where servicos_pintura.pintura is distinct from excluded.pintura;
  if p_estado = 'andando' and p_lng is not null and p_lat is not null and s.status <> 'feito' then
    insert into public.servicos_posicao (por, servico, empresa, nome, lng, lat) values (u.id, p_id, u.empresa, u.nome, p_lng, p_lat)
      on conflict (por) do update set servico = excluded.servico, nome = excluded.nome, lng = excluded.lng, lat = excluded.lat, mudou_em = now();
  elsif p_estado <> 'andando' then
    delete from public.servicos_posicao where por = u.id;
  end if;
  if s.status = 'feito' then return 'feito'; end if;
  -- quem para não para o serviço do colega que continua no talhão
  v_novo := case when p_estado = 'parado' and exists (select 1 from public.servicos_posicao where servico = p_id and mudou_em > now() - interval '5 minutes') then 'andando' else p_estado end;
  update public.servicos set status = v_novo, feito = case when bracal then least(100, greatest(0, coalesce(p_feito, 0))) else greatest(feito, least(100, greatest(0, coalesce(p_feito, 0)))) end, inicio_em = coalesce(inicio_em, now()), fim_em = case when v_novo = 'feito' then now() end, mudou_em = now() where id = p_id;
  if s.status is distinct from v_novo then
    perform public.solo_audita('acesso', format('%s %s, %s%s', case v_novo when 'andando' then case when s.inicio_em is null then 'Começou' else 'Continuou' end when 'parado' then case when s.bracal and p_feito >= 100 then 'Terminou' else 'Parou' end else 'Terminou' end, coalesce(s.nome, public.servico_nome(s.tipo)), coalesce(s.local, lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído'))), case when v_novo = 'andando' or s.tipo = 'outro' then '' else format(', com %s%% feito', greatest(s.feito, coalesce(p_feito, 0))) end));
  end if;
  return 'ok';
end $function$;
CREATE OR REPLACE FUNCTION public.servico_encerrar(p_id uuid, p_feito boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos;
begin
  if not coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  update public.servicos set status = case when p_feito then 'feito' when inicio_em is null then 'programado' else 'parado' end, fim_em = case when p_feito then now() end, mudou_em = now()
    where id = p_id and empresa = public.minha_empresa() returning * into s;
  if not found then return; end if;
  if p_feito then delete from public.servicos_posicao where servico = p_id; end if;
  perform public.solo_audita('acesso', format('%s o serviço %s, %s', case when p_feito then 'Encerrou' else 'Reabriu' end, coalesce(s.nome, public.servico_nome(s.tipo)), coalesce(s.local, lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído')))));
end $function$;
CREATE OR REPLACE FUNCTION public.servico_excluir(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos;
begin
  if not coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  delete from public.servicos where id = p_id and empresa = public.minha_empresa() returning * into s;
  if found then perform public.solo_audita('acesso', format('Excluiu o serviço %s, %s, com %s%% feito', coalesce(s.nome, public.servico_nome(s.tipo)), coalesce(s.local, lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído'))), s.feito)); end if;
end $function$;
CREATE OR REPLACE FUNCTION public.ordem_leva_servico()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  delete from public.servicos where ordem = old.id and (status = 'programado' or bracal);
  return old;
end $function$;
CREATE OR REPLACE FUNCTION public.tv_servicos(p_segredo text, p_versao text DEFAULT ''::text, p_tem uuid[] DEFAULT '{}'::uuid[])
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tvs; v_versao text;
begin
  select x.* into t from public.tvs x join public.empresas e on e.codigo = x.empresa and e.ativa and not e.excluida where x.segredo = public.tv_resumo(coalesce(p_segredo, ''));
  if not found or coalesce(t.ajustes ->> 'servicos', 'true') = 'false'
    or (select count(*) from public.plugins where empresa = t.empresa and plugin in ('tv', 'servico') and status = 'ativo') < 2 then return json_build_object('estado', 'desligado'); end if;
  select md5(concat_ws('|', count(*), max(s.mudou_em), count(*) filter (where s.status = 'andando' and s.mudou_em > now() - interval '30 minutes'), (select max(p.mudou_em) from public.servicos_pintura p where p.empresa = t.empresa)))
    into v_versao from public.servicos s where s.empresa = t.empresa;
  if v_versao = p_versao then return json_build_object('estado', 'igual'); end if;
  return json_build_object('estado', 'ok', 'versao', v_versao, 'servicos', (
    select coalesce(json_agg(json_build_object('id', s.id, 'campo', s.campo, 'safra', s.safra, 'tipo', s.tipo, 'nome', s.nome, 'cultura', s.cultura, 'largura', s.largura, 'status', s.status, 'feito', s.feito,
      'agora', s.status = 'andando' and s.mudou_em > now() - interval '30 minutes',
      -- o contorno não muda: vai uma vez só
      'contorno', case when s.status <> 'feito' and not s.id = any(coalesce(p_tem, '{}')) then s.contorno end,
      'pintura', case when s.status <> 'feito' then (select coalesce(json_agg(p.pintura order by p.por), '[]') from public.servicos_pintura p where p.servico = s.id) end) order by s.criado_em desc), '[]')
    from (select * from public.servicos where empresa = t.empresa and bracal is null and (status in ('andando', 'parado') or (status = 'feito' and tipo in ('colheita', 'plantio'))) order by criado_em desc limit 1000) s));
end $function$;
CREATE OR REPLACE FUNCTION public.ordem_excluir(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); o public.ordens; v_antes jsonb;
begin
  if v_empresa is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('os:' || v_empresa));
  select * into o from public.ordens where id = p_id and empresa = v_empresa;
  if not found then return; end if;
  -- a que já está no histórico só sai com a autorização do administrador
  if not o.aberta and public.meu_papel() <> 'ADM' then raise exception 'OS_AUTORIZAR'; end if;
  v_antes := public.ordem_resumo(p_id);
  perform public.estoque_devolve(p_id);
  delete from public.ordens where id = p_id;
  perform public.ordem_horimetro(o.maquina, o.hor_inicial, o.hor_final);
  perform public.audita_ordem('excluiu', 'OS ' || o.numero || ', ' || o.tipo, v_antes);
  perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s excluída, %s de %s, com %s L de diesel gasto e %s L abastecidos', o.numero, o.tipo, to_char(o.data, 'DD/MM/YYYY'), public.os_num(coalesce(o.diesel_gasto, 0)), public.os_num(coalesce(o.abastecido, 0))));
end $function$;

create function public.ordem_pedir_exclusao(p_id uuid, p_motivo text) returns void language plpgsql security definer set search_path = '' as $$
declare o public.ordens; v_nome text; v_motivo text := nullif(left(btrim(coalesce(p_motivo, '')), 200), '');
begin
  if public.minha_empresa() is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
  select * into o from public.ordens where id = p_id and empresa = public.minha_empresa() for update;
  if not found then raise exception 'OS_SUMIU'; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  -- sem motivo é desistir do pedido
  if v_motivo is null then
    if o.exclusao is null then return; end if;
    update public.ordens set exclusao = null where id = p_id;
    perform public.audita_ordem('acesso', format('Desistiu de excluir a OS %s', o.numero));
    return;
  end if;
  if o.aberta or (o.exclusao is not null and not o.exclusao ? 'recusou') then return; end if;
  update public.ordens set exclusao = jsonb_build_object('nome', v_nome, 'em', now(), 'motivo', v_motivo) where id = p_id;
  perform public.audita_ordem('acesso', format('Pediu para excluir a OS %s: %s', o.numero, v_motivo));
  perform public.avisar_adm(o.empresa, 'Autorizar exclusão da OS ' || o.numero, format('%s pediu para excluir a OS %s, %s %s, de %s. Motivo: %s. Abra Ordens de serviço para autorizar ou recusar.', v_nome, o.numero, o.tipo, public.onde(o.empresa, o.campo, o.local), to_char(o.data, 'DD/MM/YYYY'), v_motivo), 'geral', v_nome);
end $$;
create function public.ordem_decidir_exclusao(p_id uuid, p_sim boolean) returns void language plpgsql security definer set search_path = '' as $$
declare o public.ordens; v_nome text;
begin
  if public.minha_empresa() is null or coalesce(public.meu_papel(), '') <> 'ADM' or not public.plugin_ativo('ordens') then raise exception 'OS_ACESSO'; end if;
  select * into o from public.ordens where id = p_id and empresa = public.minha_empresa() for update;
  if not found or o.exclusao is null or o.exclusao ? 'recusou' then return; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  perform public.audita_ordem('acesso', format('%s a exclusão da OS %s, pedida por %s', case when p_sim then 'Autorizou' else 'Recusou' end, o.numero, o.exclusao ->> 'nome'));
  if p_sim then perform public.ordem_excluir(p_id); else update public.ordens set exclusao = exclusao || jsonb_build_object('recusou', v_nome, 'recusou_em', now()) where id = p_id; end if;
end $$;

-- aviso no celular: um por pessoa, mesmo com a semana inteira de serviços
create function public.servicos_para_avisar(p_ids uuid[]) returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(id), '{}') from public.servicos where id = any(p_ids) and empresa = public.minha_empresa() and status = 'programado' and avisado_em is null and coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) and public.plugin_ativo('servico')
$$;
create function public.servicos_avisar(p_ids uuid[]) returns json language sql security definer set search_path = '' as $$
  with s as (update public.servicos set avisado_em = now() where id = any(p_ids) and status = 'programado' and avisado_em is null returning *),
  quem as (select p.id, count(*) n, min(s.dia) de, max(s.dia) ate, min(s.prioridade) p1, (array_agg(s.id order by s.dia))[1] sid,
      min(coalesce(s.local, public.solo_talhao(s.empresa, s.campo)) || ': ' || coalesce(s.nome, public.servico_nome(s.tipo))) texto
    from s join public.perfis p on p.empresa = s.empresa and p.ativo and p.excluir_em is null and p.funcao in ('OPERADOR', 'TECNICO') and (s.operador is null or p.id = s.operador or s.equipe @> jsonb_build_array(jsonb_build_object('id', p.id))) group by p.id)
  select coalesce(json_agg(json_build_object('id', q.sid, 'titulo', case when q.n > 1 then 'Seu cronograma chegou' when q.p1 = 1 then 'Serviço urgente' else 'Novo serviço' end,
    'texto', case when q.n > 1 then format('%s serviços, de %s a %s', q.n, to_char(q.de, 'DD/MM'), to_char(q.ate, 'DD/MM')) when q.de <= (now() at time zone 'America/Sao_Paulo')::date then q.texto else q.texto || ', para ' || to_char(q.de, 'DD/MM/YYYY') end,
    'aparelhos', (select json_agg(json_build_object('endpoint', a.endereco, 'keys', json_build_object('p256dh', a.chave, 'auth', a.segredo))) from public.aparelhos_aviso a where a.usuario = q.id))), '[]') from quem q where exists (select 1 from public.aparelhos_aviso a where a.usuario = q.id)
$$;

-- diesel baixo: avisa o administrador uma vez, e de novo só depois que o tonel encher e baixar outra vez
create function public.tonel_confere(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t public.toneis; v numeric;
begin
  if current_setting('app.devolve', true) = '1' then return; end if;
  select * into t from public.toneis where id = p_id;
  if not found then return; end if;
  v := case when t.origem = 'manual' then t.entrou - t.saiu else (select i.saldo * case lower(i.unidade) when 'l' then 0.84 when 'kg' then 1 when 't' then 1000 end from public.estoque_itens i where i.id::text = t.ref and i.empresa = t.empresa) end;
  if t.tipo <> 'combustivel' or t.minimo is null or v is null or (t.origem = 'manual' and t.entrou = 0) or v > t.minimo then
    if t.avisou_em is not null then update public.toneis set avisou_em = null where id = p_id; end if;
  elsif t.avisou_em is null then
    update public.toneis set avisou_em = now() where id = p_id;
    perform public.avisar_adm(t.empresa, 'Diesel baixo: ' || t.nome, format('O %s está com %s kg, cerca de %s litros. O limite é de %s kg. É hora de comprar diesel.', t.nome, public.os_num(round(v)), public.os_num(round(v / 0.84)), public.os_num(t.minimo)), 'urgente', null);
  end if;
end $$;
CREATE OR REPLACE FUNCTION public.tonel_soma()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.toneis; m public.tonel_movimentos; v numeric;
begin
  if tg_op = 'INSERT' then m := new; v := new.quantidade; else m := old; v := -old.quantidade; end if;
  -- a cópia de segurança traz o tonel já com os totais
  if current_setting('app.devolve', true) = '1' then return null; end if;
  update public.toneis set entrou = entrou + case when m.tipo = 'entrada' then v else 0 end, saiu = saiu + case when m.tipo = 'saida' then v else 0 end, mudou_em = now() where id = m.tonel returning * into t;
  if found and t.entrou - t.saiu < -0.05 then raise exception 'TONEL_FALTA|%', public.os_num(greatest(0, t.entrou - t.saiu - v * case when m.tipo = 'entrada' then 1 else -1 end)); end if;
  if found and tg_op = 'INSERT' and m.tipo = 'entrada' and t.entrou - t.saiu > t.capacidade + 0.05 then raise exception 'TONEL_CHEIO|%', public.os_num(greatest(0, t.capacidade - (t.entrou - t.saiu - v))); end if;
  if found then perform public.tonel_confere(t.id); end if;
  return null;
end $function$;
CREATE OR REPLACE FUNCTION public.toneis_registro()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if not old.oculto then perform public.solo_audita('excluiu', 'Silo ou tonel ' || old.nome); end if;
    return old;
  end if;
  new.nome := btrim(new.nome); new.mudou_em := now();
  if new.tipo <> 'combustivel' then new.minimo := null; end if;
  if new.origem <> 'manual' then new.liberados := null; end if;
  -- só operador desta empresa
  if tg_op = 'INSERT' or new.liberados is distinct from old.liberados then select array_agg(p.id order by p.nome) into new.liberados from public.perfis p where p.id = any(new.liberados) and p.empresa = public.minha_empresa() and p.funcao in ('OPERADOR', 'TECNICO'); end if;
  if tg_op = 'INSERT' then
    new.empresa := public.minha_empresa();
    if (select count(*) from public.toneis where empresa = new.empresa and not oculto) >= 24 and not new.oculto then raise exception 'TONEL_LIMITE'; end if;
    perform public.solo_audita(case when new.oculto then 'excluiu' else 'criou' end, 'Silo ou tonel ' || new.nome);
  elsif new.nome <> old.nome then perform public.solo_audita('alterou', format('Silo ou tonel %s, agora %s', old.nome, new.nome));
  elsif (new.quantidade, new.capacidade, new.tipo, new.origem, new.ref, new.minimo) is distinct from (old.quantidade, old.capacidade, old.tipo, old.origem, old.ref, old.minimo) then perform public.solo_audita('alterou', 'Silo ou tonel ' || new.nome);
  end if;
  if new.liberados is distinct from (case when tg_op = 'UPDATE' then old.liberados end) then perform public.solo_audita('acesso', format('Saída de %s liberada para %s', new.nome, coalesce((select string_agg(p.nome, ', ' order by p.nome) from public.perfis p where p.id = any(new.liberados)), 'ninguém'))); end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.tonel_mover(p_id uuid, p_tonel uuid, p_tipo text, p_quilos numeric, p_data date, p_observacao text DEFAULT ''::text, p_colheita uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); t public.toneis; v_nome text;
begin
  if v_empresa is null or not public.plugin_ativo('toneis') then raise exception 'TONEL_ACESSO'; end if;
  if exists (select 1 from public.tonel_movimentos where id = p_id) then return; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'TONEL_DATA'; end if;
  if p_quilos is null or not (p_quilos > 0) then raise exception 'TONEL_VALOR'; end if;
  select * into t from public.toneis where id = p_tonel and empresa = v_empresa for update;
  -- o operador só tira, só do que o Editor liberou, e com a data de hoje
  if not coalesce(public.pode_editar(), false) then
    if not found or p_tipo <> 'saida' or not coalesce(auth.uid() = any(t.liberados), false) or p_colheita is not null or not exists (select 1 from public.perfis where id = auth.uid() and funcao in ('OPERADOR', 'TECNICO')) then raise exception 'TONEL_ACESSO'; end if;
    p_data := (now() at time zone 'America/Sao_Paulo')::date;
  end if;
  if t.id is null or t.origem <> 'manual' then raise exception 'TONEL_SUMIU'; end if;
  if p_colheita is not null and not exists (select 1 from public.colheitas where id = p_colheita and empresa = v_empresa) then raise exception 'TONEL_ACESSO'; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, observacao, colheita, por, por_nome) values (p_id, p_tonel, v_empresa, p_tipo, round(p_quilos, 1), p_data, left(btrim(coalesce(p_observacao, '')), 120), p_colheita, auth.uid(), v_nome);
  perform public.solo_audita('acesso', format('%s de %s kg %s %s', case p_tipo when 'entrada' then 'Entrada' else 'Saída' end, public.os_num(round(p_quilos, 1)), case p_tipo when 'entrada' then 'em' else 'de' end, t.nome));
end $function$;
CREATE OR REPLACE FUNCTION public.servico_operadores()
 RETURNS TABLE(id uuid, nome text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id, p.nome from public.perfis p where p.empresa = public.minha_empresa() and p.ativo and p.excluir_em is null and p.funcao in ('OPERADOR', 'TECNICO')
    and public.meu_papel() in ('ADM', 'EDITOR') and (public.plugin_ativo('servico') or public.plugin_ativo('toneis')) order by p.nome
$function$;

create function public.toneis_confere() returns trigger language plpgsql security definer set search_path = '' as $$ begin perform public.tonel_confere(new.id); return null; end $$;
create trigger toneis_confere after update of minimo, tipo, origem, ref on public.toneis for each row execute function public.toneis_confere();
create function public.estoque_confere() returns trigger language plpgsql security definer set search_path = '' as $$ begin perform public.tonel_confere(t.id) from public.toneis t where t.empresa = new.empresa and t.origem = 'estoque' and t.ref = new.id::text and t.minimo is not null; return null; end $$;
create trigger estoque_confere after update of saldo on public.estoque_itens for each row when (new.saldo is distinct from old.saldo) execute function public.estoque_confere();
create policy "operador ve o tonel liberado" on public.toneis for select to authenticated using (empresa = (select public.minha_empresa()) and (select auth.uid()) = any(liberados) and (select public.plugin_ativo('toneis')));
create policy "cada um ve as suas saidas" on public.tonel_movimentos for select to authenticated using (empresa = (select public.minha_empresa()) and por = (select auth.uid()) and (select public.plugin_ativo('toneis')));

create or replace function public.ordens_salario_novo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.ordens_custos c set mao_obra = public.custo_da_equipe(c.horas, o.funcionario, o.equipe) from public.ordens o where o.id = c.ordem and c.mao_obra is null and (o.funcionario = new.funcionario or o.equipe @> jsonb_build_array(jsonb_build_object('id', new.funcionario)));
  return null;
end $$;

revoke execute on function public.onde(text, text, text), public.avisar_adm(text, text, text, text, text), public.custo_da_equipe(numeric, uuid, jsonb), public.ordem_mandar(uuid, uuid), public.servicos_avisar(uuid[]), public.tonel_confere(uuid), public.toneis_confere(), public.estoque_confere(),
  public.ordem_programar(uuid, jsonb, boolean, jsonb, boolean), public.ordens_enviar(uuid[]), public.ordem_pedir_exclusao(uuid, text), public.ordem_decidir_exclusao(uuid, boolean), public.servicos_para_avisar(uuid[]) from public, anon, authenticated;
grant execute on function public.ordem_programar(uuid, jsonb, boolean, jsonb, boolean), public.ordens_enviar(uuid[]), public.ordem_pedir_exclusao(uuid, text), public.ordem_decidir_exclusao(uuid, boolean), public.servicos_para_avisar(uuid[]) to authenticated;
grant execute on function public.servicos_avisar(uuid[]) to service_role;
commit;
