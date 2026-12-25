-- A ordem de serviço em duas etapas: abre com o começo e fecha com a data e o horímetro finais. E o aviso no celular do operador. Rodar depois de 034.
begin;
-- Enquanto aberta, hor_final repete o inicial: a tabela exige os dois, e as versões antigas do aplicativo também.
alter table public.ordens add column aberta boolean not null default false, add column data_final date, add column horas numeric(8, 2);
create index ordens_abertas on public.ordens (empresa) where aberta;

create or replace function public.ordem_resumo(p_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('talhao', public.solo_talhao(o.empresa, o.campo), 'servico', o.tipo, 'data', o.data, 'inicio', case when not o.aberta and o.horas is null then to_char(o.inicio, 'HH24:MI') end, 'fim', case when not o.aberta and o.horas is null then to_char(o.fim, 'HH24:MI') end,
    'situacao', case when o.aberta then 'aberta' when o.horas is not null then 'fechada' end, 'data_final', o.data_final, 'horas', public.os_num(o.horas), 'area', public.os_num(o.area),
    'funcionario', o.funcionario_nome, 'maquina', nullif(o.maquina_nome, ''), 'implemento', nullif(o.implemento_nome, ''), 'hor_inicial', public.os_num(o.hor_inicial), 'hor_final', case when not o.aberta then public.os_num(o.hor_final) end,
    'diesel_gasto', public.os_num(o.diesel_gasto), 'abastecido', public.os_num(o.abastecido),
    'produtos', (select string_agg(p.nome || ' ' || public.os_num(p.quantidade) || ' ' || p.unidade, ', ' order by p.nome) from public.ordens_produtos p where p.ordem = o.id), 'observacao', nullif(o.observacao, '')))
  from public.ordens o where o.id = p_id
$$;

create or replace function public.ordem_salvar(p_id uuid, p jsonb, p_editar boolean default false) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_empresa text := public.minha_empresa(); v_nome text; o public.ordens; f public.ordens_funcionarios; m public.ordens_equipamentos; i public.ordens_equipamentos; s public.ordens_salarios;
  v_talhao text; v_existe boolean; v_horas numeric; v_valor numeric := 0; v_litros numeric; v_preco numeric; x jsonb; v_q numeric; a public.ordens; v_antes jsonb; v_esperado numeric; v_mudou boolean; v_etapa text; v_final date;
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
  v_talhao := public.solo_talhao(v_empresa, p ->> 'campo');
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
    tanque = (p ->> 'tanque')::uuid, diesel_preco = (p ->> 'diesel_preco')::numeric, observacao = coalesce(p ->> 'observacao', ''), aberta = v_etapa is not distinct from 'aberta', data_final = v_final, horas = case when v_etapa = 'fechada' then v_horas end, alterado_em = case when v_existe then now() end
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

-- fechar: o resto da ordem fica como foi aberta. A pintura termina junto, com o que tiver sido feito
create function public.ordem_fechar(p_id uuid, p jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); o public.ordens; s record;
begin
  if v_empresa is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('os:' || v_empresa));
  select * into o from public.ordens where id = p_id and empresa = v_empresa;
  if not found then raise exception 'OS_SUMIU'; end if;
  -- outra pessoa já fechou, ou a resposta se perdeu no caminho
  if not o.aberta then return o.numero; end if;
  perform public.ordem_salvar(p_id, jsonb_build_object('etapa', 'fechada', 'campo', o.campo, 'tipo', o.tipo, 'data', o.data, 'area', o.area, 'funcionario', o.funcionario, 'maquina', o.maquina, 'implemento', o.implemento, 'observacao', o.observacao,
    'hor_inicial', o.hor_inicial, 'hor_final', case when o.hor_inicial is not null then coalesce(p -> 'hor_final', 'null') end, 'data_final', p -> 'data_final', 'horas', p -> 'horas', 'diesel_gasto', p -> 'diesel_gasto', 'abastecido', p -> 'abastecido', 'tanque', p -> 'tanque', 'diesel_preco', p -> 'diesel_preco',
    'produtos', (select coalesce(jsonb_agg(jsonb_build_object('item', x.item, 'quantidade', x.quantidade)), '[]') from public.ordens_produtos x where x.ordem = p_id)), true);
  -- nunca começou: sai da lista do operador
  delete from public.servicos where ordem = p_id and empresa = v_empresa and status <> 'feito' and inicio_em is null;
  for s in update public.servicos set status = 'feito', fim_em = now(), mudou_em = now() where ordem = p_id and empresa = v_empresa and status <> 'feito' returning id loop
    delete from public.servicos_posicao where servico = s.id;
  end loop;
  return o.numero;
end $$;

-- celulares que aceitaram receber aviso. Ninguém lê esta tabela pelo aplicativo
create table public.aparelhos_aviso (
  endereco text primary key check (length(endereco) <= 1000 and endereco ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)/'),
  usuario uuid not null references public.perfis (id) on delete cascade,
  chave text not null check (length(chave) between 40 and 200),
  segredo text not null check (length(segredo) between 10 and 100),
  criado_em timestamptz not null default now()
);
create index aparelhos_aviso_usuario on public.aparelhos_aviso (usuario);
alter table public.aparelhos_aviso enable row level security;
revoke all on public.aparelhos_aviso from anon, authenticated;
grant select, insert, update, delete on public.aparelhos_aviso to service_role;
create function public.aviso_ligar(p_endereco text, p_chave text, p_segredo text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.minha_empresa() is null then raise exception 'AVISO_ACESSO'; end if;
  -- o mesmo celular com outra pessoa passa a ser dela
  insert into public.aparelhos_aviso (endereco, usuario, chave, segredo) values (p_endereco, auth.uid(), p_chave, p_segredo)
    on conflict (endereco) do update set usuario = excluded.usuario, chave = excluded.chave, segredo = excluded.segredo, criado_em = now();
  delete from public.aparelhos_aviso where usuario = auth.uid() and endereco not in (select endereco from public.aparelhos_aviso where usuario = auth.uid() order by criado_em desc limit 5);
end $$;
create function public.aviso_desligar(p_endereco text) returns void language sql security definer set search_path = '' as $$
  delete from public.aparelhos_aviso where endereco = p_endereco and usuario = auth.uid()
$$;

-- um aviso por serviço. Quem pede precisa poder programar
alter table public.servicos add column avisado_em timestamptz;
create function public.servico_pode_avisar(p_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) and public.plugin_ativo('servico') and exists (select 1 from public.servicos where id = p_id and empresa = public.minha_empresa() and status = 'programado' and avisado_em is null)
$$;
create function public.servico_avisar(p_id uuid) returns json language plpgsql security definer set search_path = '' as $$
declare s public.servicos;
begin
  update public.servicos set avisado_em = now() where id = p_id and status = 'programado' and avisado_em is null returning * into s;
  if not found then return null; end if;
  return json_build_object('talhao', public.solo_talhao(s.empresa, s.campo), 'servico', public.servico_nome(s.tipo), 'dia', s.dia, 'hoje', s.dia <= (now() at time zone 'America/Sao_Paulo')::date,
    'aparelhos', (select coalesce(json_agg(json_build_object('endpoint', a.endereco, 'keys', json_build_object('p256dh', a.chave, 'auth', a.segredo))), '[]') from public.aparelhos_aviso a join public.perfis p on p.id = a.usuario
      where p.empresa = s.empresa and p.ativo and p.excluir_em is null and p.funcao in ('OPERADOR', 'TECNICO') and (s.operador is null or p.id = s.operador)));
end $$;

revoke execute on function public.ordem_fechar(uuid, jsonb), public.aviso_ligar(text, text, text), public.aviso_desligar(text), public.servico_pode_avisar(uuid), public.servico_avisar(uuid) from public, anon, authenticated;
grant execute on function public.ordem_fechar(uuid, jsonb), public.aviso_ligar(text, text, text), public.aviso_desligar(text), public.servico_pode_avisar(uuid) to authenticated;
grant execute on function public.servico_avisar(uuid) to service_role;
commit;
