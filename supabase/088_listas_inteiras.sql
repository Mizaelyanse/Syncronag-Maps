-- Listas inteiras: o banco entrega no máximo 1.000 linhas por vez, e as somas destas telas saíam de uma lista cortada.
-- E duas pessoas na mesma ordem: a segunda não apaga mais a mudança da primeira sem saber.
begin;

-- a última compra de cada produto. Cada um lê só o que já podia ler: as regras das tabelas continuam valendo
create function public.estoque_ultimas() returns jsonb language sql stable set search_path to '' as $$
  select coalesce(jsonb_object_agg(item, dia), '{}') from (select item, max(data) dia from public.estoque_movimentos where empresa = public.minha_empresa() and tipo = 'entrada' group by item) x
$$;
-- o que ficou sem preço em um tonel, por mais antigo que seja: leite vendido e compra
create function public.tonel_pendentes(p_tonel uuid) returns jsonb language sql stable set search_path to '' as $$
  select coalesce(jsonb_agg(id), '[]') from (select m.id from public.tonel_movimentos m left join public.tonel_vendas v on v.movimento = m.id left join public.tonel_custos c on c.movimento = m.id
    where m.tonel = p_tonel and m.empresa = public.minha_empresa() and (m.tipo = 'saida' and m.motivo is null and m.armazem is not null and v.movimento is null or m.tipo = 'entrada' and c.preco is null and exists (select 1 from public.toneis t where t.id = m.tonel and t.tipo in ('combustivel', 'beneficiamento'))) order by m.data desc, m.criado_em desc limit 300) x
$$;
-- o leite de cada dia, somado aqui
create function public.pecuaria_leite_dias(p_curral text, p_desde date) returns jsonb language sql stable set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('data', data, 'n', n, 'tanque', tanque, 'medida', medida, 'descarte', descarte) order by data desc), '[]') from (
    select data, count(*) n, coalesce(sum(litros) filter (where destino = 'tanque'), 0) tanque, coalesce(sum(litros) filter (where destino = 'medida'), 0) medida, coalesce(sum(litros) filter (where destino = 'descarte'), 0) descarte
    from public.ordenhas where empresa = public.minha_empresa() and curral = p_curral and data >= p_desde group by data) x
$$;
revoke all on function public.estoque_ultimas(), public.tonel_pendentes(uuid), public.pecuaria_leite_dias(text, date) from public, anon;
grant execute on function public.estoque_ultimas(), public.tonel_pendentes(uuid), public.pecuaria_leite_dias(text, date) to authenticated;

CREATE OR REPLACE FUNCTION public.ordem_salvar(p_id uuid, p jsonb, p_editar boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa text := public.minha_empresa(); v_nome text; o public.ordens; f public.ordens_funcionarios; m public.ordens_equipamentos; i public.ordens_equipamentos;
  v_talhao text; v_existe boolean; v_horas numeric; v_valor numeric := 0; v_litros numeric; v_preco numeric; x jsonb; v_q numeric; a public.ordens; v_antes jsonb; v_esperado numeric; v_mudou boolean; v_etapa text; v_final date; v_local text; v_equipe jsonb; v_dia boolean;
begin
  -- na Lista de serviços o operador abre a própria ordem, por ordem_minha
  if v_empresa is null or not (public.mexe_nas_ordens() or coalesce(current_setting('app.lista', true), '') = '1') then raise exception 'OS_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('os:' || v_empresa));
  select * into o from public.ordens where id = p_id;
  v_existe := found;
  if v_existe and o.empresa <> v_empresa then raise exception 'OS_ACESSO'; end if;
  -- a mesma ordem de novo, porque a resposta se perdeu no caminho
  if v_existe and not p_editar then return o.numero; end if;
  if p_editar and not v_existe then raise exception 'OS_SUMIU'; end if;
  -- outra pessoa mudou esta ordem enquanto ela estava aberta na tela. As versões antigas não mandam `visto`, e seguem como eram
  if p_editar and p ? 'visto' and o.mudou_em is distinct from (p ->> 'visto')::timestamptz then raise exception 'OS_MUDOU'; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  -- por dia: sem hora nenhuma, e dá para deixar para quem puder
  v_dia := coalesce((p ->> 'por_dia')::boolean, o.por_dia, false);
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
    if v_dia and v_horas is null then v_horas := null; elsif v_horas is null or v_horas < 0 or v_horas > 5000 then raise exception 'OS_HORAS'; end if;
  end if;
  select * into f from public.ordens_funcionarios where id = (p ->> 'funcionario')::uuid and empresa = v_empresa;
  if not found and not (v_dia and p ->> 'funcionario' is null) then raise exception 'OS_CADASTRO'; end if;
  if p ? 'equipe' then
    if jsonb_typeof(p -> 'equipe') <> 'array' or jsonb_array_length(p -> 'equipe') > 20 then raise exception 'OS_CADASTRO'; end if;
    select nullif(coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'nome', w.nome) order by w.nome), '[]'), '[]') into v_equipe from public.ordens_funcionarios w where w.empresa = v_empresa and w.id is distinct from f.id and (p -> 'equipe') ? w.id::text;
    if coalesce(jsonb_array_length(v_equipe), 0) <> (select count(distinct e) from jsonb_array_elements_text(p -> 'equipe') e where e is distinct from f.id::text) then raise exception 'OS_CADASTRO'; end if;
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
  if not v_dia and p ->> 'tipo' in ('Pulverização', 'Dessecação', 'Aplicação com drone') and jsonb_array_length(coalesce(p -> 'produtos', '[]')) = 0 then raise exception 'OS_PRODUTO'; end if;
  if p ->> 'tanque' is not null and not exists (select 1 from public.estoque_itens where id = (p ->> 'tanque')::uuid and empresa = v_empresa and categoria = 'Combustível' and unidade = 'L') then raise exception 'OS_CADASTRO'; end if;

  if v_existe then
    a := o;
    v_antes := public.ordem_resumo(p_id);
    perform public.estoque_devolve(p_id);
    delete from public.ordens_produtos where ordem = p_id;
    delete from public.ordens_custos where ordem = p_id;
  else
    insert into public.ordens (id, empresa, numero, campo, safra, tipo, data, inicio, fim, funcionario, funcionario_nome, por, por_nome)
    values (p_id, v_empresa, public.ordem_numero(v_empresa), p ->> 'campo', p ->> 'safra', p ->> 'tipo', (p ->> 'data')::date, (p ->> 'inicio')::time, (p ->> 'fim')::time, f.id, coalesce(f.nome, ''), auth.uid(), v_nome);
  end if;
  update public.ordens set campo = p ->> 'campo', tipo = p ->> 'tipo', data = (p ->> 'data')::date, inicio = (p ->> 'inicio')::time, fim = (p ->> 'fim')::time, area = (p ->> 'area')::numeric,
    por_dia = nullif(v_dia, false), falta_produto = case when v_dia and v_etapa = 'aberta' and jsonb_array_length(coalesce(p -> 'produtos', '[]')) = 0 then falta_produto end, funcionario = f.id, funcionario_nome = coalesce(f.nome, ''), maquina = m.id, maquina_nome = coalesce(m.nome, ''), implemento = i.id, implemento_nome = coalesce(i.nome, ''),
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
  if v_dia then perform public.diaria_ordem(p_id); end if;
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

CREATE OR REPLACE FUNCTION public.ordem_fechar(p_id uuid, p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); o public.ordens; s record;
begin
  if v_empresa is null or not public.mexe_nas_ordens() then raise exception 'OS_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('os:' || v_empresa));
  select * into o from public.ordens where id = p_id and empresa = v_empresa;
  if not found then raise exception 'OS_SUMIU'; end if;
  -- outra pessoa já fechou, ou a resposta se perdeu no caminho
  if not o.aberta then
    -- a mesma resposta de novo, tudo bem. Com outros números, foi outra pessoa: antes, os de quem chegou depois sumiam sem aviso
    if (p ->> 'data_final')::date is distinct from o.data_final and p ->> 'data_final' is not null or p ->> 'hor_final' is not null and (p ->> 'hor_final')::numeric is distinct from o.hor_final then raise exception 'OS_FECHADA'; end if;
    return o.numero;
  end if;
  if o.falta_produto and jsonb_typeof(p -> 'produtos') is distinct from 'array' then raise exception 'OS_PRODUTO'; end if;
  if o.por_dia then p := jsonb_build_object('data_final', coalesce(p ->> 'data_final', (select max((x.terminou_em at time zone 'America/Sao_Paulo')::date)::text from public.servicos x where x.ordem = p_id), (now() at time zone 'America/Sao_Paulo')::date::text)) || (p - 'data_final'); end if;
  perform public.ordem_salvar(p_id, jsonb_build_object('etapa', 'fechada', 'campo', o.campo, 'tipo', o.tipo, 'data', least(o.data, coalesce((select min((x.inicio_em at time zone 'America/Sao_Paulo')::date) from public.servicos x where x.ordem = p_id), (p ->> 'data_final')::date)), 'area', o.area, 'funcionario', o.funcionario, 'maquina', o.maquina, 'implemento', o.implemento, 'observacao', o.observacao,
    'hor_inicial', o.hor_inicial, 'hor_final', case when o.hor_inicial is not null then coalesce(p -> 'hor_final', case when o.por_dia then to_jsonb(o.hor_inicial) else 'null' end) end, 'data_final', p -> 'data_final', 'horas', p -> 'horas', 'diesel_gasto', p -> 'diesel_gasto', 'abastecido', p -> 'abastecido', 'tanque', p -> 'tanque', 'diesel_preco', p -> 'diesel_preco',
    'produtos', case when jsonb_typeof(p -> 'produtos') = 'array' then p -> 'produtos' else (select coalesce(jsonb_agg(jsonb_build_object('item', x.item, 'quantidade', x.quantidade)), '[]') from public.ordens_produtos x where x.ordem = p_id) end), true);
  -- nunca começou: sai da lista do operador
  delete from public.servicos where ordem = p_id and empresa = v_empresa and status <> 'feito' and inicio_em is null;
  for s in update public.servicos set status = 'feito', fim_em = now(), mudou_em = now() where ordem = p_id and empresa = v_empresa and status <> 'feito' returning id loop
    delete from public.servicos_posicao where servico = s.id;
  end loop;
  return o.numero;
end $function$;
commit;
