-- Auditoria completa das ordens e do estoque, com sinalização de litros a menos, exclusões e baixas à mão. O Editor informa o salário, mas só o ADM vê.
-- Rodar depois de 023.
begin;
alter table public.auditoria drop constraint auditoria_tipo_check;
alter table public.auditoria add constraint auditoria_tipo_check check (tipo in ('criou', 'alterou', 'excluiu', 'acesso', 'entrou', 'sinalizado'));
alter table public.ordens_funcionarios add column tem_salario boolean not null default false;
update public.ordens_funcionarios f set tem_salario = true where exists (select 1 from public.ordens_salarios s where s.funcionario = f.id);

create function public.os_num(n numeric) returns text language sql immutable set search_path = '' as $$ select replace(trim_scale(round(n, 2))::text, '.', ',') $$;
create function public.audita_ordem(p_tipo text, p_alvo text, p_antes jsonb default null, p_depois jsonb default null) returns void language sql security definer set search_path = '' as $$
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo, antes, depois) select p.empresa, p.id, p.nome, p.papel, p_tipo, left(p_alvo, 200), p_antes, p_depois from public.perfis p where p.id = auth.uid()
$$;
-- o que a auditoria guarda de uma ordem. Sem custo nem salário
create function public.ordem_resumo(p_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('talhao', public.solo_talhao(o.empresa, o.campo), 'servico', o.tipo, 'data', o.data, 'inicio', to_char(o.inicio, 'HH24:MI'), 'fim', to_char(o.fim, 'HH24:MI'), 'area', public.os_num(o.area),
    'funcionario', o.funcionario_nome, 'maquina', nullif(o.maquina_nome, ''), 'implemento', nullif(o.implemento_nome, ''), 'hor_inicial', public.os_num(o.hor_inicial), 'hor_final', public.os_num(o.hor_final),
    'diesel_gasto', public.os_num(o.diesel_gasto), 'abastecido', public.os_num(o.abastecido),
    'produtos', (select string_agg(p.nome || ' ' || public.os_num(p.quantidade) || ' ' || p.unidade, ', ' order by p.nome) from public.ordens_produtos p where p.ordem = o.id), 'observacao', nullif(o.observacao, '')))
  from public.ordens o where o.id = p_id
$$;

-- o Editor informa ou troca o salário sem conseguir ler o que está gravado
create function public.salario_informar(p_funcionario uuid, p_mensal numeric, p_horas numeric) returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.minha_empresa() is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
  if not exists (select 1 from public.ordens_funcionarios where id = p_funcionario and empresa = public.minha_empresa()) then raise exception 'OS_CADASTRO'; end if;
  if p_mensal is null or p_mensal < 0 or p_horas is null or p_horas not between 1 and 744 then raise exception 'ESTOQUE_VALOR'; end if;
  update public.ordens_salarios set mensal = p_mensal, horas = p_horas where funcionario = p_funcionario;
  if not found then insert into public.ordens_salarios (funcionario, mensal, horas) values (p_funcionario, p_mensal, p_horas); end if;
end $$;
create function public.ordens_salario_marca() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.ordens_funcionarios set tem_salario = (tg_op <> 'DELETE') where id = coalesce(new.funcionario, old.funcionario);
  return null;
end $$;
create trigger ordens_salario_marca after insert or delete on public.ordens_salarios for each row execute function public.ordens_salario_marca();

create or replace function public.ordens_cadastro() returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb; a jsonb; d jsonb; v_nome text;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'INSERT' then new.empresa := public.minha_empresa(); end if;
  if tg_table_name = 'ordens_salarios' then
    select nome into v_nome from public.ordens_funcionarios where id = coalesce(new.funcionario, old.funcionario) and empresa = public.minha_empresa();
    if v_nome is null and tg_op <> 'DELETE' then raise exception 'OS_CADASTRO'; end if;
    if v_nome is not null then perform public.solo_audita('alterou', 'Salário de ' || v_nome); end if;
    return coalesce(new, old);
  end if;
  r := to_jsonb(coalesce(new, old));
  if tg_op = 'UPDATE' then
    -- o horímetro que a própria ordem atualiza já está na auditoria da ordem
    if current_setting('app.ordem', true) = '1' or to_jsonb(new) - 'saldo' - 'custo' - 'tem_salario' = to_jsonb(old) - 'saldo' - 'custo' - 'tem_salario' then return new; end if;
    a := to_jsonb(old) - 'id' - 'empresa' - 'criado_em' - 'saldo' - 'custo' - 'tem_salario'; d := to_jsonb(new) - 'id' - 'empresa' - 'criado_em' - 'saldo' - 'custo' - 'tem_salario';
  end if;
  v_nome := case tg_table_name when 'ordens_funcionarios' then 'Funcionário ' when 'estoque_itens' then 'Produto ' else case r ->> 'classe' when 'maquina' then 'Máquina ' else 'Implemento ' end end || (r ->> 'nome');
  perform public.audita_ordem(case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'alterou' else 'excluiu' end, v_nome, a, d);
  if tg_table_name = 'ordens_equipamentos' and tg_op = 'UPDATE' then
    if coalesce((d ->> 'consumo')::numeric, 0) < coalesce((a ->> 'consumo')::numeric, 0) then perform public.audita_ordem('sinalizado', format('Sinalizado: %s, consumo baixou de %s para %s L por hora', v_nome, public.os_num((a ->> 'consumo')::numeric), public.os_num(coalesce((d ->> 'consumo')::numeric, 0)))); end if;
    if coalesce((d ->> 'horimetro')::numeric, 0) < coalesce((a ->> 'horimetro')::numeric, 0) then perform public.audita_ordem('sinalizado', format('Sinalizado: %s, horímetro voltou de %s para %s', v_nome, public.os_num((a ->> 'horimetro')::numeric), public.os_num(coalesce((d ->> 'horimetro')::numeric, 0)))); end if;
  end if;
  if tg_table_name = 'estoque_itens' and tg_op = 'DELETE' and (r ->> 'saldo')::numeric > 0 then perform public.audita_ordem('sinalizado', format('Sinalizado: %s excluído com %s %s em estoque', v_nome, public.os_num((r ->> 'saldo')::numeric), r ->> 'unidade')); end if;
  return coalesce(new, old);
end $$;
create or replace function public.estoque_mover(p_id uuid, p_item uuid, p_tipo text, p_quantidade numeric, p_valor numeric, p_data date, p_observacao text default '') returns void language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); i public.estoque_itens; v_nome text; v_q numeric := round(p_quantidade, 3);
begin
  if v_empresa is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
  select * into i from public.estoque_itens where id = p_item and empresa = v_empresa for update;
  if not found then raise exception 'OS_CADASTRO'; end if;
  if exists (select 1 from public.estoque_movimentos where id = p_id) then return; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'OS_DATA'; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  if p_tipo = 'entrada' then
    if v_q is null or v_q <= 0 or p_valor is null or p_valor < 0 then raise exception 'ESTOQUE_VALOR'; end if;
    perform public.estoque_soma(p_item, v_q, p_valor);
  elsif p_tipo = 'ajuste' then
    if v_q is null or v_q < 0 then raise exception 'ESTOQUE_VALOR'; end if;
    v_q := v_q - i.saldo;
    if v_q = 0 then return; end if;
    update public.estoque_itens set saldo = saldo + v_q where id = p_item;
  else raise exception 'ESTOQUE_VALOR'; end if;
  insert into public.estoque_movimentos (id, empresa, item, tipo, quantidade, valor, data, observacao, por_nome) values (p_id, v_empresa, p_item, p_tipo, v_q, case p_tipo when 'entrada' then p_valor else i.custo end, p_data, coalesce(p_observacao, ''), v_nome);
  perform public.solo_audita('alterou', 'Estoque de ' || i.nome || ': ' || case p_tipo when 'entrada' then 'entrada de ' else 'ajuste de ' end || trim_scale(v_q) || ' ' || i.unidade);
  if v_q < 0 then perform public.audita_ordem('sinalizado', format('Sinalizado: estoque de %s diminuído à mão, de %s para %s %s. Motivo: %s', i.nome, public.os_num(i.saldo), public.os_num(i.saldo + v_q), i.unidade, coalesce(nullif(p_observacao, ''), 'não informado'))); end if;
end $$;
create or replace function public.estoque_desfazer(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); m public.estoque_movimentos; i public.estoque_itens;
begin
  if v_empresa is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
  select * into m from public.estoque_movimentos where id = p_id and empresa = v_empresa and tipo = 'entrada';
  if not found then raise exception 'OS_CADASTRO'; end if;
  select * into i from public.estoque_itens where id = m.item for update;
  delete from public.estoque_movimentos where id = p_id;
  if not found then return; end if;
  if i.saldo < m.quantidade then raise exception 'ESTOQUE_FALTA|%|%|%', i.nome, trim_scale(i.saldo), i.unidade; end if;
  update public.estoque_itens set saldo = saldo - m.quantidade, custo = case when saldo > m.quantidade then greatest(0, (saldo * custo - m.quantidade * m.valor) / (saldo - m.quantidade)) else custo end where id = i.id;
  perform public.solo_audita('excluiu', 'Entrada de ' || trim_scale(m.quantidade) || ' ' || i.unidade || ' de ' || i.nome);
  perform public.audita_ordem('sinalizado', format('Sinalizado: entrada de %s %s de %s, de %s, foi desfeita', public.os_num(m.quantidade), i.unidade, i.nome, to_char(m.data, 'DD/MM/YYYY')));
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
  perform public.audita_ordem('excluiu', 'OS ' || o.numero || ', ' || o.tipo, v_antes);
  perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s excluída, %s de %s, com %s L de diesel gasto e %s L abastecidos', o.numero, o.tipo, to_char(o.data, 'DD/MM/YYYY'), public.os_num(coalesce(o.diesel_gasto, 0)), public.os_num(coalesce(o.abastecido, 0))));
end $$;

revoke execute on function public.os_num(numeric), public.audita_ordem(text, text, jsonb, jsonb), public.ordem_resumo(uuid), public.ordens_salario_marca() from public, anon, authenticated;
revoke execute on function public.salario_informar(uuid, numeric, numeric) from public, anon;
grant execute on function public.salario_informar(uuid, numeric, numeric) to authenticated;
commit;
