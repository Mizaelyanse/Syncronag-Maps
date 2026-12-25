-- A ordem de serviço pode programar a pintura do talhão, só para o operador escolhido. Rodar depois de 032.
begin;
alter table public.servicos add column operador uuid references public.perfis (id) on delete set null, add column ordem uuid references public.ordens (id) on delete set null;
create index servicos_operador on public.servicos (operador);
create index servicos_ordem on public.servicos (ordem);
-- largura de trabalho, em metros: já vem na pintura
alter table public.ordens_equipamentos add column largura numeric(5, 1) check (largura between 0.5 and 60);
grant insert (largura), update (largura) on public.ordens_equipamentos to authenticated;
-- com que usuário este funcionário entra no aplicativo: aprende na primeira ordem
alter table public.ordens_funcionarios add column usuario uuid references public.perfis (id) on delete set null;
create index ordens_funcionarios_usuario on public.ordens_funcionarios (usuario);

create function public.servico_operadores() returns table (id uuid, nome text) language sql stable security definer set search_path = '' as $$
  select p.id, p.nome from public.perfis p where p.empresa = public.minha_empresa() and p.ativo and p.excluir_em is null and p.funcao in ('OPERADOR', 'TECNICO')
    and public.meu_papel() in ('ADM', 'EDITOR') and public.plugin_ativo('servico') order by p.nome
$$;

create or replace function public.servico_programar(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); v_numero text; v_campo text := p ->> 'campo'; v_geo jsonb;
begin
  if v_empresa is null or not coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  select data -> 'geometry', data ->> 'number' into v_geo, v_numero from public.maps_items where empresa = v_empresa and kind = 'fields' and id = v_campo and not deleted;
  if v_geo is null then raise exception 'SERVICO_TALHAO'; end if;
  if (select count(*) from public.servicos where empresa = v_empresa and status <> 'feito') >= 300 then raise exception 'SERVICO_LIMITE'; end if;
  if exists (select 1 from public.servicos where empresa = v_empresa and campo = v_campo and tipo = p ->> 'tipo' and status <> 'feito' and id <> (p ->> 'id')::uuid) then raise exception 'SERVICO_REPETIDO|%', v_numero; end if;
  if p ->> 'operador' is not null and not exists (select 1 from public.perfis where id = (p ->> 'operador')::uuid and empresa = v_empresa and ativo and funcao in ('OPERADOR', 'TECNICO')) then raise exception 'SERVICO_OPERADOR'; end if;
  if p ->> 'ordem' is not null and not exists (select 1 from public.ordens where id = (p ->> 'ordem')::uuid and empresa = v_empresa) then raise exception 'SERVICO_ACESSO'; end if;
  insert into public.servicos (id, empresa, campo, safra, tipo, cultura, largura, contorno, dia, operador, ordem)
    values ((p ->> 'id')::uuid, v_empresa, v_campo, p ->> 'safra', p ->> 'tipo', case when p ->> 'tipo' = 'plantio' then p ->> 'cultura' end, (p ->> 'largura')::numeric, v_geo, coalesce((p ->> 'dia')::date, current_date), (p ->> 'operador')::uuid, (p ->> 'ordem')::uuid)
    on conflict (id) do nothing;
  if found then perform public.solo_audita('acesso', format('Programou %s no talhão %s', public.servico_nome(p ->> 'tipo'), v_numero)); end if;
end $$;

create or replace function public.servico_enviar(p_id uuid, p_pintura text, p_feito integer, p_estado text, p_lng double precision default null, p_lat double precision default null) returns text language plpgsql security definer set search_path = '' as $$
declare s public.servicos; u public.perfis; v_novo text;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  if p_estado is null or p_estado not in ('andando', 'parado', 'feito') then raise exception 'SERVICO_ESTADO'; end if;
  -- até a 1.30.3 o operador podia terminar: agora só para, e quem encerra é o ADM ou o Editor
  if p_estado = 'feito' then p_estado := 'parado'; end if;
  select * into s from public.servicos where id = p_id and empresa = u.empresa for update;
  if not found then return 'sumiu'; end if;
  if s.operador is not null and s.operador <> u.id and u.papel not in ('ADM', 'EDITOR') then raise exception 'SERVICO_OUTRO'; end if;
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
  update public.servicos set status = v_novo, feito = greatest(feito, least(100, greatest(0, coalesce(p_feito, 0)))), inicio_em = coalesce(inicio_em, now()), fim_em = case when v_novo = 'feito' then now() end, mudou_em = now() where id = p_id;
  if s.status is distinct from v_novo then
    perform public.solo_audita('acesso', format('%s %s, %s%s', case v_novo when 'andando' then case when s.inicio_em is null then 'Começou' else 'Continuou' end when 'parado' then 'Parou' else 'Terminou' end, public.servico_nome(s.tipo), lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído')), case when v_novo = 'andando' then '' else format(', com %s%% feito', greatest(s.feito, coalesce(p_feito, 0))) end));
  end if;
  return 'ok';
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
  -- com a pintura programada, a ordem pode ser de um dia que ainda vem
  if (p ->> 'data')::date > current_date + (case when current_setting('app.programa', true) = '1' then 60 else 1 end) then raise exception 'OS_DATA'; end if;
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

-- a ordem e a pintura, juntas: se uma não pode, a outra também não fica
create function public.ordem_programar(p_id uuid, p jsonb, p_editar boolean, p_servico jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare v_numero text; s public.servicos;
begin
  perform set_config('app.programa', '1', true);
  v_numero := public.ordem_salvar(p_id, p, p_editar);
  perform set_config('app.programa', '', true);
  select * into s from public.servicos where ordem = p_id and empresa = public.minha_empresa() limit 1;
  if not found then
    perform public.servico_programar(p_servico || jsonb_build_object('campo', p ->> 'campo', 'safra', p ->> 'safra', 'dia', p ->> 'data', 'ordem', p_id));
  end if;
  if p_servico ->> 'operador' is not null then
    update public.ordens_funcionarios set usuario = (p_servico ->> 'operador')::uuid where id = (p ->> 'funcionario')::uuid and empresa = public.minha_empresa() and usuario is distinct from (p_servico ->> 'operador')::uuid;
  end if;
  return v_numero;
end $$;
-- excluir a ordem tira da lista do operador o que ele ainda não começou. O que foi pintado fica no talhão
create function public.ordem_leva_servico() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.servicos where ordem = old.id and status = 'programado';
  return old;
end $$;
create trigger ordem_leva_servico before delete on public.ordens for each row execute function public.ordem_leva_servico();
revoke execute on function public.servico_operadores(), public.ordem_programar(uuid, jsonb, boolean, jsonb), public.ordem_leva_servico() from public, anon, authenticated;
grant execute on function public.servico_operadores(), public.ordem_programar(uuid, jsonb, boolean, jsonb) to authenticated;
commit;
