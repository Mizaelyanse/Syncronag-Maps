-- Lista de serviços: o Escritório ou a chefia escreve o que precisa ser feito, e o operador encerra, ou abre a própria ordem, por dia.
-- Por baixo é a mesma ordem de serviço do cronograma: trocar de um jeito para o outro não perde nada.
alter table public.empresas add column if not exists jeito text not null default 'cronograma' check (jeito in ('cronograma', 'lista'));
alter table public.ordens alter column funcionario drop not null;
alter table public.ordens add column if not exists por_dia boolean, add column if not exists aberta_por_operador boolean, add column if not exists falta_produto boolean, add column if not exists sem_conferencia boolean;
comment on column public.ordens.por_dia is 'Da Lista: sem hora. O custo da pessoa é o dia dela, dividido pelos serviços do dia.';
comment on column public.ordens.funcionario is 'Vazio: para quem puder. Quem começar assume.';

create table if not exists public.ordens_dias (ordem uuid not null references public.ordens (id) on delete cascade, funcionario uuid not null references public.ordens_funcionarios (id) on delete cascade, dia date not null, empresa text not null references public.empresas (codigo) on delete cascade, primary key (ordem, funcionario, dia));
comment on table public.ordens_dias is 'Em que dias cada pessoa trabalhou em cada ordem da Lista. Divide a diária.';
create index if not exists ordens_dias_pessoa on public.ordens_dias (funcionario, dia);
alter table public.ordens_dias enable row level security;
revoke all on public.ordens_dias from anon, authenticated;

create table if not exists public.rotinas (id uuid primary key default gen_random_uuid(), empresa text not null default public.minha_empresa() references public.empresas (codigo) on delete cascade, nome text not null check (length(btrim(nome)) between 2 and 60), campo text check (length(campo) <= 120), local text check (length(local) between 1 and 60), dias int[] not null default '{0,1,2,3,4,5,6}', pessoas jsonb, prioridade smallint check (prioridade between 1 and 3), ativa boolean not null default true, por_nome text, criado_em timestamptz not null default now(), desde date not null default (now() at time zone 'America/Sao_Paulo')::date, ate date);
comment on table public.rotinas is 'Serviço que volta sozinho, como ovos e trato. pessoas vazio: quem puder.';
create table if not exists public.rotinas_feitas (rotina uuid not null references public.rotinas (id) on delete cascade, dia date not null, empresa text not null references public.empresas (codigo) on delete cascade, feita boolean not null default true, por uuid references public.perfis (id) on delete set null, por_nome text, em timestamptz not null default now(), primary key (rotina, dia));
alter table public.rotinas enable row level security;
alter table public.rotinas_feitas enable row level security;
revoke all on public.rotinas, public.rotinas_feitas from anon, authenticated;
grant select on public.rotinas, public.rotinas_feitas to authenticated;
drop policy if exists "empresa ve" on public.rotinas;
create policy "empresa ve" on public.rotinas for select using (empresa = (select public.minha_empresa()) and (select public.ve_as_ordens()));
drop policy if exists "empresa ve" on public.rotinas_feitas;
create policy "empresa ve" on public.rotinas_feitas for select using (empresa = (select public.minha_empresa()) and (select public.ve_as_ordens()));
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'rotinas_feitas') then alter publication supabase_realtime add table public.rotinas, public.rotinas_feitas; end if;
end $$;

create or replace function public.minha_lista() returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((select jeito = 'lista' from public.empresas where codigo = public.minha_empresa()), false)
$$;
revoke all on function public.minha_lista() from public, anon;

-- até o cadastro novo do suporte (2C), é por aqui que se liga a Lista
create or replace function public.definir_jeito(p_empresa text, p_jeito text) returns void language plpgsql security definer set search_path to '' as $$
begin
  if public.meu_papel() is distinct from 'SUPORTE' then raise exception 'SEM_PERMISSAO'; end if;
  update public.empresas set jeito = p_jeito where codigo = p_empresa and codigo <> 'syncronag' and jeito is distinct from p_jeito;
  if found then insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) select p_empresa, id, nome, funcao, 'alterou', case when p_jeito = 'lista' then 'Jeito de trabalhar: Lista de serviços' else 'Jeito de trabalhar: Cronograma' end from public.perfis where id = auth.uid(); end if;
end $$;
revoke all on function public.definir_jeito(text, text) from public, anon;
grant execute on function public.definir_jeito(text, text) to authenticated;

-- o cadastro de funcionário nasce com o login do operador
create or replace function public.operador_vira_funcionario() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.funcao in ('OPERADOR', 'TECNICO') and new.empresa <> 'syncronag' and length(btrim(new.nome)) between 3 and 80 and not exists (select 1 from public.ordens_funcionarios where usuario = new.id) then
    begin
      insert into public.ordens_funcionarios (empresa, nome, cargo, usuario) values (new.empresa, btrim(new.nome), 'Operador', new.id)
        on conflict (empresa, lower(btrim(nome))) do update set usuario = excluded.usuario where public.ordens_funcionarios.usuario is null;
    exception when others then raise warning 'funcionário de %: %', new.id, sqlerrm; end;
  end if;
  return null;
end $$;
revoke all on function public.operador_vira_funcionario() from public, anon, authenticated;
drop trigger if exists operador_vira_funcionario on public.perfis;
create trigger operador_vira_funcionario after insert or update of funcao on public.perfis for each row execute function public.operador_vira_funcionario();

/* a pessoa que está com o login, no cadastro de funcionários */
create or replace function public.funcionario_de(p_pessoa uuid) returns uuid language plpgsql security definer set search_path to '' as $$
declare v uuid; u public.perfis;
begin
  select id into v from public.ordens_funcionarios where usuario = p_pessoa order by ativo desc, criado_em limit 1;
  if v is not null then return v; end if;
  select * into u from public.perfis where id = p_pessoa;
  if not found or u.funcao not in ('OPERADOR', 'TECNICO') then return null; end if;
  insert into public.ordens_funcionarios (empresa, nome, cargo, usuario) values (u.empresa, left(rpad(btrim(u.nome), 3, '.'), 80), 'Operador', u.id)
    on conflict (empresa, lower(btrim(nome))) do update set usuario = coalesce(public.ordens_funcionarios.usuario, excluded.usuario) returning id into v;
  return v;
end $$;
revoke all on function public.funcionario_de(uuid) from public, anon, authenticated;

-- a diária: o dia da pessoa (44 horas por semana, em 5 dias) dividido pelos serviços em que ela trabalhou naquele dia
create or replace function public.diaria_ordem(p_ordem uuid) returns void language sql security definer set search_path to '' as $$
  update public.ordens_custos c set mao_obra = x.valor from (
    select case when bool_or(s.mensal is null) then null else coalesce(round(sum(s.mensal * 8.8 / s.horas / n.qtd), 2), 0) end valor
      from public.ordens_dias d left join public.ordens_salarios s on s.funcionario = d.funcionario
      cross join lateral (select count(*) qtd from public.ordens_dias y where y.funcionario = d.funcionario and y.dia = d.dia) n where d.ordem = p_ordem) x
  where c.ordem = p_ordem and exists (select 1 from public.ordens where id = p_ordem and por_dia)
$$;
revoke all on function public.diaria_ordem(uuid) from public, anon, authenticated;
create or replace function public.diaria_divide() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  perform public.diaria_ordem(x.ordem) from (select distinct ordem from public.ordens_dias where funcionario = coalesce(new.funcionario, old.funcionario) and dia = coalesce(new.dia, old.dia)) x;
  return null;
end $$;
revoke all on function public.diaria_divide() from public, anon, authenticated;
drop trigger if exists diaria_divide on public.ordens_dias;
create trigger diaria_divide after insert or delete on public.ordens_dias for each row execute function public.diaria_divide();

-- quem trabalhou, e em que dia. O serviço para quem puder passa a ser de quem começou
create or replace function public.servico_dia() returns trigger language plpgsql security definer set search_path to '' as $$
declare o public.ordens; v_quem uuid[]; p uuid; f uuid; v_dia date; v_nome text;
begin
  select * into o from public.ordens where id = new.ordem;
  if not found or not coalesce(o.por_dia, false) then return null; end if;
  if new.bracal then
    select array_agg((e ->> 'id')::uuid) into v_quem from jsonb_array_elements(coalesce(new.fazendo, '[]')) e;
    if new.feito >= 100 and auth.uid() is not null and v_quem is null then v_quem := array[auth.uid()]; end if;
  elsif new.status = 'andando' or new.terminou_em is distinct from old.terminou_em then v_quem := array[auth.uid()]; end if;
  if v_quem is null then return null; end if;
  v_dia := (case when new.feito >= 100 and new.bracal or new.terminou_em is not null then coalesce(new.terminou_em, now()) else now() end at time zone 'America/Sao_Paulo')::date;
  -- respondeu no outro dia: o dia que tinha entrado como hoje sai
  if new.terminou_em < old.terminou_em then delete from public.ordens_dias where ordem = o.id and dia > v_dia; end if;
  foreach p in array v_quem loop
    f := public.funcionario_de(p);
    if f is null then continue; end if;
    insert into public.ordens_dias (ordem, funcionario, dia, empresa) values (o.id, f, v_dia, o.empresa) on conflict do nothing;
    select nome into v_nome from public.ordens_funcionarios where id = f;
    if o.funcionario is null then update public.ordens set funcionario = f, funcionario_nome = v_nome where id = o.id; o.funcionario := f;
    elsif o.funcionario <> f and not coalesce(o.equipe @> jsonb_build_array(jsonb_build_object('id', f)), false) then
      update public.ordens set equipe = coalesce(equipe, '[]') || jsonb_build_array(jsonb_build_object('id', f, 'nome', v_nome)) where id = o.id returning equipe into o.equipe;
    end if;
  end loop;
  return null;
end $$;
revoke all on function public.servico_dia() from public, anon, authenticated;
drop trigger if exists servico_dia on public.servicos;
create trigger servico_dia after update of status, fazendo, feito, terminou_em on public.servicos for each row when (new.ordem is not null) execute function public.servico_dia();

-- finalizada à mão, sem ninguém ter tocado em iniciar: conta o dia em que terminou, para quem estava nela
create or replace function public.ordem_dia_final() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.ordens_dias where ordem = new.id) then
    insert into public.ordens_dias (ordem, funcionario, dia, empresa)
      select new.id, w.id, coalesce(new.data_final, new.data), new.empresa from (select new.funcionario id union select (e ->> 'id')::uuid from jsonb_array_elements(coalesce(new.equipe, '[]')) e) w where w.id is not null on conflict do nothing;
  end if;
  return null;
end $$;
revoke all on function public.ordem_dia_final() from public, anon, authenticated;
drop trigger if exists ordem_dia_final on public.ordens;
create trigger ordem_dia_final after update on public.ordens for each row when (old.aberta and not new.aberta and new.por_dia) execute function public.ordem_dia_final();

-- as funções da ordem aprendem a Lista. O que é do Cronograma continua igual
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
  if v_empresa is null or not (public.cuida_das_ordens() or coalesce(current_setting('app.lista', true), '') = '1') then raise exception 'OS_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('os:' || v_empresa));
  select * into o from public.ordens where id = p_id;
  v_existe := found;
  if v_existe and o.empresa <> v_empresa then raise exception 'OS_ACESSO'; end if;
  -- a mesma ordem de novo, porque a resposta se perdeu no caminho
  if v_existe and not p_editar then return o.numero; end if;
  if p_editar and not v_existe then raise exception 'OS_SUMIU'; end if;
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

CREATE OR REPLACE FUNCTION public.ordem_programar(p_id uuid, p jsonb, p_editar boolean, p_servico jsonb, p_enviar boolean DEFAULT true)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  elsif p_editar and v_status in ('andando', 'parado') and p_servico ? 'operador' then
    -- já começou: troca de operador, largura, recado e dia. A pintura feita continua
    if p_servico ->> 'operador' is not null and not exists (select 1 from public.perfis where id = (p_servico ->> 'operador')::uuid and empresa = public.minha_empresa() and ativo and funcao in ('OPERADOR', 'TECNICO')) then raise exception 'SERVICO_OPERADOR'; end if;
    update public.ordens set missao = coalesce(missao, '{}') || (p_servico - 'id' - 'feito') where id = p_id and empresa = public.minha_empresa();
    update public.servicos s set operador = (p_servico ->> 'operador')::uuid, largura = coalesce((p_servico ->> 'largura')::numeric, s.largura), recado = nullif(left(btrim(coalesce(p_servico ->> 'recado', '')), 300), ''),
        feito = coalesce(least(100, greatest(0, (p_servico ->> 'feito')::int)), s.feito), prioridade = (p ->> 'prioridade')::smallint, dia = (p ->> 'data')::date, mudou_em = now(), avisado_em = case when s.operador is distinct from (p_servico ->> 'operador')::uuid then null else s.avisado_em end
      where s.ordem = p_id and s.empresa = public.minha_empresa() and s.status in ('andando', 'parado') and not coalesce(s.bracal, false);
    delete from public.servicos_posicao x using public.servicos s where x.servico = s.id and s.ordem = p_id and x.por <> s.operador and s.operador is not null;
    update public.servicos s set status = 'parado' where s.ordem = p_id and s.empresa = public.minha_empresa() and s.status = 'andando' and not coalesce(s.bracal, false) and not exists (select 1 from public.servicos_posicao x where x.servico = s.id);
  end if;
  if p_servico ->> 'operador' is not null then
    update public.ordens_funcionarios set usuario = (p_servico ->> 'operador')::uuid where id = (p ->> 'funcionario')::uuid and empresa = public.minha_empresa() and usuario is distinct from (p_servico ->> 'operador')::uuid;
  end if;
  return v_numero;
end $function$;

CREATE OR REPLACE FUNCTION public.ordem_fechar(p_id uuid, p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); o public.ordens; s record;
begin
  if v_empresa is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('os:' || v_empresa));
  select * into o from public.ordens where id = p_id and empresa = v_empresa;
  if not found then raise exception 'OS_SUMIU'; end if;
  -- outra pessoa já fechou, ou a resposta se perdeu no caminho
  if not o.aberta then return o.numero; end if;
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

CREATE OR REPLACE FUNCTION public.servico_dizer(p_id uuid, p_terminou boolean, p_motivo text DEFAULT NULL::text, p_em timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos; u public.perfis; v_em timestamptz; v_motivo text := nullif(left(btrim(coalesce(p_motivo, '')), 120), ''); v_nome text; v_numero text; v_lista boolean := public.minha_lista();
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  select * into s from public.servicos where id = p_id and empresa = u.empresa for update;
  if not found then return 'sumiu'; end if;
  if s.operador is not null and s.operador <> u.id and not coalesce(s.equipe @> jsonb_build_array(jsonb_build_object('id', u.id)), false) and u.papel not in ('ADM', 'EDITOR') then return 'outro'; end if;
  if s.status = 'feito' then return 'feito'; end if;
  v_em := least(now(), greatest(coalesce(p_em, now()), coalesce(case when s.bracal then s.comecou_em else s.inicio_em end, '-infinity')));
  -- disse sem sinal e já voltou a trabalhar: vale o que está acontecendo
  if exists (select 1 from public.servicos_posicao where servico = p_id and por = u.id and mudou_em > v_em + interval '30 seconds') then return 'ok'; end if;
  v_nome := coalesce(s.nome, public.servico_nome(s.tipo));
  if not p_terminou then
    update public.servicos set parou_motivo = v_motivo, terminou_em = case when bracal then terminou_em end, terminou_por = case when bracal then terminou_por end, paradas = coalesce(paradas, '[]') || jsonb_build_array(jsonb_build_object('em', v_em, 'motivo', v_motivo, 'por', u.nome)) where id = p_id and coalesce(jsonb_array_length(paradas), 0) < 60;
    if v_motivo is not null then perform public.solo_audita('acesso', format('Deixou para depois %s, %s: %s', v_nome, coalesce(s.local, lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído'))), v_motivo)); end if;
    return 'ok';
  end if;
  -- no braçal quem diz é o pedido para finalizar
  if coalesce(s.bracal, false) then
    -- respondeu só no outro dia: vale o dia em que terminou
    if s.feito >= 100 and v_em < s.terminou_em - interval '1 hour' then update public.servicos set terminou_em = v_em where id = p_id; end if;
    return 'ok';
  end if;
  if s.terminou_em is not null then return 'ok'; end if;
  -- um colega continua no talhão: o serviço ainda não terminou
  if exists (select 1 from public.servicos_posicao where servico = p_id and por <> u.id and mudou_em > now() - interval '5 minutes') then return 'colega'; end if;
  update public.servicos set status = 'parado', terminou_em = v_em, terminou_por = u.nome, parou_motivo = null, devolvido = null, inicio_em = coalesce(inicio_em, v_em), mudou_em = now() where id = p_id;
  delete from public.servicos_posicao where por = u.id;
  select numero into v_numero from public.ordens where id = s.ordem;
  perform public.solo_audita('acesso', format('Terminou %s, %s%s', v_nome, coalesce(s.local, lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído'))), case when s.tipo = 'outro' then '' else format(', com %s%% feito', s.feito) end));
  perform public.avisar_editor(s.empresa, 'Serviço para conferir', format('%s terminou: %s, %s.%s Abra Registro de OS para finalizar, %s.', u.nome, v_nome, public.onde(s.empresa, s.campo, s.local), coalesce(' OS ' || v_numero || '.', ''), case when v_lista then 'ou devolver' else 'passar para outra data ou devolver' end), u.nome);
  return 'ok';
end $function$;

CREATE OR REPLACE FUNCTION public.servico_devolver(p_id uuid, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos;
begin
  if public.minha_empresa() is null or not (coalesce(public.pode_editar(), false) or (public.cuida_das_ordens() and public.minha_lista())) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  update public.servicos set status = 'programado', feito = 0, inicio_em = null, pediu = null, devolvido = coalesce(nullif(left(btrim(coalesce(p_motivo, '')), 200), ''), 'Confira o serviço de novo.'), mudou_em = now()
    where id = p_id and empresa = public.minha_empresa() and bracal and status <> 'feito' and feito >= 100 returning * into s;
  if not found then
    -- trator: volta para a lista com a pintura que já tem, e o recado do que falta
    update public.servicos set status = case when status = 'andando' then status else 'parado' end, terminou_em = null, terminou_por = null, parou_motivo = null, devolvido = coalesce(nullif(left(btrim(coalesce(p_motivo, '')), 200), ''), 'Confira o serviço de novo.'), mudou_em = now()
      where id = p_id and empresa = public.minha_empresa() and not coalesce(bracal, false) and status <> 'feito' and inicio_em is not null returning * into s;
  end if;
  if found then perform public.solo_audita('acesso', format('Devolveu %s, %s: %s', coalesce(s.nome, public.servico_nome(s.tipo)), coalesce(s.local, lower(public.solo_talhao(s.empresa, s.campo))), s.devolvido)); end if;
end $function$;

CREATE OR REPLACE FUNCTION public.servico_situa()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if coalesce(new.bracal, false) then
    if new.feito >= 100 then new.terminou_em := case when old.feito >= 100 then coalesce(new.terminou_em, old.terminou_em, now()) else now() end; new.terminou_por := new.pediu;
    else new.terminou_em := null; new.terminou_por := null; end if;
    if new.status = 'andando' then new.comecou_em := coalesce(new.comecou_em, now()); end if;
  elsif new.status = 'andando' and old.status <> 'andando' then
    -- voltou a trabalhar. Um envio atrasado do celular, logo depois do Terminei, não conta como volta
    if old.terminou_em < now() - interval '2 minutes' then new.terminou_em := null; new.terminou_por := null; end if;
    if new.terminou_em is null then new.parou_motivo := null; new.devolvido := null; end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.ordens_salario_novo()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.ordens_custos c set mao_obra = public.custo_da_equipe(c.horas, o.funcionario, o.equipe) from public.ordens o where o.id = c.ordem and c.mao_obra is null and o.por_dia is null and (o.funcionario = new.funcionario or o.equipe @> jsonb_build_array(jsonb_build_object('id', new.funcionario)));
  perform public.diaria_ordem(x.ordem) from (select distinct d.ordem from public.ordens_dias d where d.funcionario = new.funcionario) x;
  return null;
end $function$;

-- o operador abre a própria ordem: surgiu outra coisa. Vale de hoje ou de ontem, e pode chegar depois, quando houver sinal
create or replace function public.ordem_minha(p_id uuid, p jsonb) returns text language plpgsql security definer set search_path to '' as $$
declare u public.perfis; f uuid; v_em timestamptz; v_dia date; v_oque text := nullif(left(btrim(coalesce(p ->> 'oque', '')), 60), ''); v_tipo text; v_numero text; v_feito boolean := coalesce((p ->> 'feito')::boolean, false); v_kind text := coalesce(p ->> 'kind', 'outro'); v_geo jsonb; v_serv uuid := coalesce((p ->> 'servico')::uuid, gen_random_uuid()); v_maq boolean := coalesce((p ->> 'maquina_no_talhao')::boolean, false); o public.ordens;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao not in ('OPERADOR', 'TECNICO') or not public.plugin_ativo('ordens') or not public.plugin_ativo('servico') or not public.minha_lista() then raise exception 'OS_ACESSO'; end if;
  select * into o from public.ordens where id = p_id;
  if found then if o.empresa <> u.empresa then raise exception 'OS_ACESSO'; end if; return o.numero; end if;
  if v_oque is null then raise exception 'LISTA_OQUE'; end if;
  v_em := least(now(), greatest(coalesce((p ->> 'em')::timestamptz, now()), now() - interval '10 days'));
  v_dia := coalesce((p ->> 'dia')::date, (v_em at time zone 'America/Sao_Paulo')::date);
  if v_dia > (v_em at time zone 'America/Sao_Paulo')::date or v_dia < (v_em at time zone 'America/Sao_Paulo')::date - 1 then raise exception 'OS_DATA'; end if;
  if (select count(*) from public.ordens where por = u.id and criado_em > now() - interval '1 day') >= 60 then raise exception 'SERVICO_LIMITE'; end if;
  f := public.funcionario_de(u.id);
  v_tipo := coalesce(nullif(left(btrim(coalesce(p ->> 'tipo', '')), 40), ''), 'Outro serviço');
  perform set_config('app.lista', '1', true); perform set_config('app.programa', '1', true);
  v_numero := public.ordem_salvar(p_id, jsonb_build_object('campo', case when p ->> 'local' is not null then 'local' else p ->> 'campo' end, 'local', p ->> 'local', 'safra', coalesce(p ->> 'safra', ''), 'tipo', v_tipo, 'data', v_dia, 'etapa', 'aberta', 'por_dia', true, 'funcionario', f, 'equipe', '[]'::jsonb, 'bracal', case when not v_maq then true end, 'prioridade', null, 'observacao', case when v_tipo = 'Outro serviço' then v_oque else '' end, 'produtos', '[]'::jsonb), false);
  perform set_config('app.lista', '', true); perform set_config('app.programa', '', true);
  update public.ordens set aberta_por_operador = true, enviada_em = now(), falta_produto = case when v_tipo in ('Pulverização', 'Dessecação', 'Aplicação com drone') then true end where id = p_id;
  if v_maq then
    select data -> 'geometry' into v_geo from public.maps_items where empresa = u.empresa and kind = 'fields' and id = p ->> 'campo' and not deleted;
    if v_geo is null then raise exception 'SERVICO_TALHAO'; end if;
  end if;
  insert into public.servicos (id, empresa, campo, safra, tipo, largura, contorno, dia, operador, ordem, nome, bracal, local, avisado_em)
    values (v_serv, u.empresa, case when p ->> 'local' is not null then 'local' else p ->> 'campo' end, coalesce(nullif(p ->> 'safra', ''), '-'), case when v_maq then v_kind else 'outro' end, least(60, greatest(0.5, coalesce((p ->> 'largura')::numeric, 3))), v_geo, v_dia, u.id, p_id, v_oque, case when not v_maq then true end, (select local from public.ordens where id = p_id), now());
  if v_feito then
    update public.servicos set status = 'parado', feito = 100, inicio_em = v_em, pediu = u.nome where id = v_serv;
    update public.servicos set terminou_em = least(now(), (v_dia + time '18:00') at time zone 'America/Sao_Paulo') where id = v_serv and v_dia < (now() at time zone 'America/Sao_Paulo')::date;
  end if;
  perform public.avisar_editor(u.empresa, case when v_feito then 'Serviço para conferir' else 'O operador abriu uma OS' end, format('%s abriu a OS %s: %s, %s%s.', u.nome, v_numero, v_oque, public.onde(u.empresa, coalesce(p ->> 'campo', 'local'), p ->> 'local'), case when v_feito then ', já feito' else '' end), u.nome);
  return v_numero;
end $$;
revoke all on function public.ordem_minha(uuid, jsonb) from public, anon;
grant execute on function public.ordem_minha(uuid, jsonb) to authenticated;

-- serviço com produto pede a quantidade antes de encerrar. O operador escolhe na lista, sem ver saldo nem preço
create or replace function public.lista_apoio() returns json language plpgsql stable security definer set search_path to '' as $$
begin
  if public.minha_empresa() is null or not public.ve_as_ordens() or not public.minha_lista() then return json_build_object('produtos', '[]'::json, 'implementos', '[]'::json); end if;
  return json_build_object(
    'produtos', (select coalesce(json_agg(json_build_object('id', id, 'nome', nome, 'unidade', unidade) order by nome), '[]') from public.estoque_itens where empresa = public.minha_empresa() and ativo and categoria not in ('Combustível', 'Medicação')),
    'implementos', (select coalesce(json_agg(json_build_object('id', id, 'nome', nome, 'largura', largura) order by nome), '[]') from public.ordens_equipamentos where empresa = public.minha_empresa() and ativo and largura is not null));
end $$;
revoke all on function public.lista_apoio() from public, anon;
grant execute on function public.lista_apoio() to authenticated;

create or replace function public.ordem_produtos_usados(p_id uuid, p_produtos jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare o public.ordens; u public.perfis;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or not public.minha_lista() or not public.ve_as_ordens() then raise exception 'OS_ACESSO'; end if;
  select * into o from public.ordens where id = p_id and empresa = u.empresa for update;
  if not found then raise exception 'OS_SUMIU'; end if;
  if not o.aberta or not coalesce(o.por_dia, false) then return; end if;
  if not public.cuida_das_ordens() and not exists (select 1 from public.servicos where ordem = p_id and (operador = u.id or operador is null or equipe @> jsonb_build_array(jsonb_build_object('id', u.id)))) then raise exception 'OS_ACESSO'; end if;
  if jsonb_typeof(p_produtos) <> 'array' or jsonb_array_length(p_produtos) not between 1 and 20 then raise exception 'ESTOQUE_VALOR'; end if;
  perform set_config('app.lista', '1', true); perform set_config('app.programa', '1', true);
  perform public.ordem_salvar(p_id, jsonb_build_object('etapa', 'aberta', 'campo', o.campo, 'local', o.local, 'tipo', o.tipo, 'data', o.data, 'area', o.area, 'funcionario', o.funcionario, 'maquina', o.maquina, 'implemento', o.implemento, 'observacao', o.observacao, 'hor_inicial', o.hor_inicial, 'produtos', p_produtos), true);
  perform set_config('app.lista', '', true); perform set_config('app.programa', '', true);
  update public.ordens set falta_produto = null where id = p_id;
end $$;
revoke all on function public.ordem_produtos_usados(uuid, jsonb) from public, anon;
grant execute on function public.ordem_produtos_usados(uuid, jsonb) to authenticated;

-- terminou sem dizer o produto: fica marcada, e não encerra sozinha
create or replace function public.lista_falta_produto() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  update public.ordens o set falta_produto = true where o.id = new.ordem and o.aberta and o.por_dia and o.tipo in ('Pulverização', 'Dessecação', 'Aplicação com drone') and not exists (select 1 from public.ordens_produtos where ordem = o.id);
  return null;
end $$;
revoke all on function public.lista_falta_produto() from public, anon, authenticated;
drop trigger if exists lista_falta_produto on public.servicos;
create trigger lista_falta_produto after update of terminou_em on public.servicos for each row when (new.ordem is not null and new.terminou_em is not null and old.terminou_em is null) execute function public.lista_falta_produto();

-- fim de semana não conta
create or replace function public.dias_uteis(p_de date, p_ate date) returns int language sql immutable set search_path to '' as $$
  select count(*)::int from generate_series(p_de + 1, p_ate, interval '1 day') d where extract(isodow from d) < 6
$$;
create or replace function public.lista_encerra() returns int language plpgsql security definer set search_path to '' as $$
declare o record; n int := 0; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform set_config('app.sozinha', '1', true);
  for o in select x.*, (s.terminou_em at time zone 'America/Sao_Paulo')::date acabou from public.ordens x join public.empresas e on e.codigo = x.empresa and e.jeito = 'lista' and not e.excluida
      join lateral (select max(terminou_em) terminou_em, count(*) filter (where terminou_em is null) faltam from public.servicos where ordem = x.id) s on s.terminou_em is not null and s.faltam = 0
      where x.aberta and x.por_dia and x.falta_produto is not true and public.dias_uteis((s.terminou_em at time zone 'America/Sao_Paulo')::date, v_hoje) >= 2 loop
    update public.ordens set aberta = false, data = least(data, o.acabou), data_final = o.acabou, horas = null, hor_final = hor_inicial, sem_conferencia = true, alterado_em = now() where id = o.id;
    update public.servicos set status = 'feito', fim_em = now(), mudou_em = now() where ordem = o.id and status <> 'feito';
    insert into public.auditoria (empresa, por_nome, papel, tipo, alvo) values (o.empresa, 'Sistema', 'SUPORTE', 'alterou', format('OS %s finalizada sem conferência, depois de 2 dias úteis', o.numero));
    n := n + 1;
  end loop;
  perform set_config('app.sozinha', '', true);
  return n;
end $$;
revoke all on function public.lista_encerra(), public.dias_uteis(date, date) from public, anon, authenticated;

create or replace function public.rotina_salvar(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_nome text := nullif(left(btrim(coalesce(p ->> 'nome', '')), 60), ''); v_pessoas jsonb; v_dias int[];
begin
  if public.minha_empresa() is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
  if v_nome is null then raise exception 'LISTA_OQUE'; end if;
  select array_agg(distinct d::int) into v_dias from jsonb_array_elements_text(coalesce(p -> 'dias', '[0,1,2,3,4,5,6]')) d where d::int between 0 and 6;
  if v_dias is null then raise exception 'LISTA_DIAS'; end if;
  select jsonb_agg(jsonb_build_object('id', u.id, 'nome', u.nome) order by u.nome) into v_pessoas from public.perfis u where u.empresa = public.minha_empresa() and (p -> 'pessoas') ? u.id::text;
  insert into public.rotinas (id, empresa, nome, campo, local, dias, pessoas, prioridade, por_nome) values (p_id, public.minha_empresa(), v_nome, p ->> 'campo', nullif(left(btrim(coalesce(p ->> 'local', '')), 60), ''), v_dias, v_pessoas, (p ->> 'prioridade')::smallint, (select nome from public.perfis where id = auth.uid()))
    on conflict (id) do update set nome = excluded.nome, campo = excluded.campo, local = excluded.local, dias = excluded.dias, pessoas = excluded.pessoas, prioridade = excluded.prioridade, ativa = coalesce((p ->> 'ativa')::boolean, true), ate = case when (p ->> 'ativa')::boolean is false then (now() at time zone 'America/Sao_Paulo')::date end where public.rotinas.empresa = public.minha_empresa();
  perform public.audita_ordem('alterou', format('Rotina %s%s', v_nome, case when (p ->> 'ativa')::boolean is false then ', encerrada' else '' end));
end $$;
revoke all on function public.rotina_salvar(uuid, jsonb) from public, anon;
grant execute on function public.rotina_salvar(uuid, jsonb) to authenticated;

-- um toque em Feito. De ontem ainda vale; o que ninguém marcou fica como "Não feito", sem acumular
create or replace function public.rotina_marcar(p_rotina uuid, p_dia date, p_feita boolean, p_em timestamptz default null) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis; r public.rotinas; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or not public.ve_as_ordens() then raise exception 'OS_ACESSO'; end if;
  select * into r from public.rotinas where id = p_rotina and empresa = u.empresa;
  if not found then return; end if;
  if u.papel not in ('ADM', 'EDITOR') and r.pessoas is not null and not r.pessoas @> jsonb_build_array(jsonb_build_object('id', u.id)) then raise exception 'OS_ACESSO'; end if;
  if p_dia > v_hoje or p_dia < v_hoje - 10 then raise exception 'OS_DATA'; end if;
  insert into public.rotinas_feitas as t (rotina, dia, empresa, feita, por, por_nome, em) values (p_rotina, p_dia, u.empresa, p_feita, u.id, u.nome, least(now(), coalesce(p_em, now())))
    on conflict (rotina, dia) do update set feita = excluded.feita, por = excluded.por, por_nome = excluded.por_nome, em = excluded.em where excluded.em >= t.em;
end $$;
revoke all on function public.rotina_marcar(uuid, date, boolean, timestamptz) from public, anon;
grant execute on function public.rotina_marcar(uuid, date, boolean, timestamptz) to authenticated;

-- bloqueou ou excluiu alguém com serviço aberto: pergunta para quem passar
create or replace function public.servicos_da_pessoa(p_pessoa uuid) returns table (id uuid, nome text, onde text) language sql stable security definer set search_path to '' as $$
  select s.id, coalesce(s.nome, public.servico_nome(s.tipo)), public.onde(s.empresa, s.campo, s.local) from public.servicos s join public.perfis u on u.id = p_pessoa and u.empresa = s.empresa
  where s.status <> 'feito' and s.terminou_em is null and (s.operador = p_pessoa) and (public.meu_papel() = 'SUPORTE' or (public.meu_papel() in ('ADM', 'EDITOR') and s.empresa = public.minha_empresa())) order by s.dia
$$;
create or replace function public.servicos_repassar(p_de uuid, p_para uuid) returns int language plpgsql security definer set search_path to '' as $$
declare de public.perfis; para public.perfis; f uuid; s record; n int := 0;
begin
  select * into de from public.perfis where id = p_de;
  if not found or not (public.meu_papel() = 'SUPORTE' or (public.meu_papel() in ('ADM', 'EDITOR') and de.empresa = public.minha_empresa())) then raise exception 'OS_ACESSO'; end if;
  if p_para is not null then
    select * into para from public.perfis where id = p_para and empresa = de.empresa and ativo and funcao in ('OPERADOR', 'TECNICO') and id <> p_de;
    if not found then raise exception 'SERVICO_OPERADOR'; end if;
    f := public.funcionario_de(p_para);
  end if;
  for s in select x.id, x.ordem from public.servicos x where x.operador = p_de and x.empresa = de.empresa and x.status <> 'feito' and x.terminou_em is null loop
    -- na Lista, sem escolher ninguém, fica para quem puder. No cronograma, a ordem precisa de um nome
    if p_para is null and not exists (select 1 from public.ordens where id = s.ordem and por_dia) then continue; end if;
    delete from public.servicos_posicao where servico = s.id and por = p_de;
    update public.servicos set operador = p_para, status = case when status = 'andando' then 'parado' else status end, equipe = (select nullif(coalesce(jsonb_agg(e), '[]'), '[]') from jsonb_array_elements(coalesce(equipe, '[]')) e where e ->> 'id' <> p_de::text), avisado_em = null, mudou_em = now() where id = s.id;
    if p_para is not null then update public.ordens set funcionario = f, funcionario_nome = (select nome from public.ordens_funcionarios where id = f), missao = case when missao is not null then missao || jsonb_build_object('operador', p_para) end where id = s.ordem and aberta;
    else update public.ordens set funcionario = null, funcionario_nome = '' where id = s.ordem and aberta and por_dia; end if;
    n := n + 1;
  end loop;
  if n > 0 then insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) select de.empresa, id, nome, funcao, 'alterou', format('%s serviços de %s passados para %s', n, de.nome, coalesce(para.nome, 'quem puder')) from public.perfis where id = auth.uid(); end if;
  return n;
end $$;
revoke all on function public.servicos_da_pessoa(uuid), public.servicos_repassar(uuid, uuid) from public, anon;
grant execute on function public.servicos_da_pessoa(uuid), public.servicos_repassar(uuid, uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.tv_semana(p_segredo text, p_versao text DEFAULT ''::text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tvs; v_cenas jsonb; v_seg date := date_trunc('week', now() at time zone 'America/Sao_Paulo')::date; v_ordens json := '[]'; v_toneis json := '[]'; v_estoque json := '[]'; v_versao text; v_jeito text; v_rotinas json := '[]'; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select x.* into t from public.tvs x join public.empresas e on e.codigo = x.empresa and e.ativa and not e.excluida where x.segredo = public.tv_resumo(coalesce(p_segredo, ''));
  if not found or not exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'tv' and status = 'ativo') then return json_build_object('estado', 'desligado'); end if;
  v_cenas := coalesce(t.ajustes -> 'cenas', '[]');
  if (v_cenas ? 'agenda' or v_cenas ? 'resumo') then
    select coalesce(json_agg(x order by x.dia, x.prioridade nulls last, x.id), '[]') into v_ordens from (
      -- vai também a semana seguinte: no domingo, a agenda já mostra ela
      -- a que ainda está no rascunho do cronograma não aparece
      (select o.id, o.campo, o.local, case when o.aberta then o.data else coalesce(o.data_final, o.data) end dia, case when o.tipo = 'Outro serviço' then coalesce(nullif(left(btrim(o.observacao), 60), ''), o.tipo) else o.tipo end nome, o.prioridade, not o.aberta feita, coalesce(o.bracal, false) bracal, o.area, o.numero, coalesce(o.por_dia, false) por_dia, (select e.v ->> 'de' from jsonb_array_elements(o.mudancas) with ordinality e(v, n) order by e.n desc limit 1) veio_de, public.servico_situacao(s.status, s.feito, s.bracal, s.terminou_em, s.comecou_em, o.aberta) situacao,
          s.status = 'andando' and (s.bracal or s.mudou_em > now() - interval '30 minutes') andando, public.servico_situacao(s.status, s.feito, s.bracal, s.terminou_em, s.comecou_em, o.aberta) = 'conferir' conferir
        from public.ordens o left join lateral (select * from public.servicos s where s.ordem = o.id order by s.criado_em desc limit 1) s on true
        where o.empresa = t.empresa and exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'ordens' and status = 'ativo') and case when o.aberta then o.data <= v_seg + 13 and not (o.missao is not null and o.enviada_em is null) else coalesce(o.data_final, o.data) between v_seg and v_seg + 6 end order by o.aberta desc, o.data desc limit 400)
      union all
      (select s.id, s.campo, s.local, case when s.status = 'feito' then coalesce((coalesce(s.terminou_em, s.fim_em) at time zone 'America/Sao_Paulo')::date, s.dia) else s.dia end, coalesce(s.nome, public.servico_nome(s.tipo)), s.prioridade, s.status = 'feito', coalesce(s.bracal, false), null, null, false, null, public.servico_situacao(s.status, s.feito, s.bracal, s.terminou_em, s.comecou_em, true), s.status = 'andando' and (s.bracal or s.mudou_em > now() - interval '30 minutes'), public.servico_situacao(s.status, s.feito, s.bracal, s.terminou_em, s.comecou_em, true) = 'conferir'
        from public.servicos s where s.empresa = t.empresa and s.ordem is null and exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'servico' and status = 'ativo') and s.dia <= v_seg + 13 and (s.status <> 'feito' or coalesce((coalesce(s.terminou_em, s.fim_em) at time zone 'America/Sao_Paulo')::date, s.dia) >= v_seg) order by s.dia desc limit 200)) x;
  end if;
  if v_cenas ? 'toneis' and exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'toneis' and status = 'ativo') then
    select coalesce(json_agg(json_build_object('id', x.id, 'nome', x.nome, 'tipo', x.tipo, 'capacidade', x.capacidade, 'origem', x.origem, 'ref', x.ref, 'entrou', x.entrou, 'saiu', x.saiu, 'minimo', x.minimo, 'cultura', x.cultura, 'centro', x.centro) order by x.criado_em), '[]') into v_toneis from public.toneis x where x.empresa = t.empresa and not coalesce(x.oculto, false);
    select coalesce(json_agg(json_build_object('id', i.id, 'nome', i.nome, 'categoria', i.categoria, 'unidade', i.unidade, 'saldo', i.saldo)), '[]') into v_estoque from public.estoque_itens i where i.empresa = t.empresa and i.id::text in (select ref from public.toneis where empresa = t.empresa and origem = 'estoque');
  end if;
  select jeito into v_jeito from public.empresas where codigo = t.empresa;
  if v_jeito = 'lista' and v_cenas ? 'agenda' then
    select coalesce(json_agg(json_build_object('id', r.id, 'nome', r.nome, 'local', r.local, 'campo', r.campo, 'feita', coalesce(m.feita, false)) order by r.nome), '[]') into v_rotinas
      from public.rotinas r left join public.rotinas_feitas m on m.rotina = r.id and m.dia = v_hoje where r.empresa = t.empresa and r.ativa and extract(dow from v_hoje)::int = any(r.dias);
  end if;
  v_versao := md5(concat_ws('|', v_seg, v_jeito, v_rotinas, v_ordens, v_toneis, v_estoque));
  if v_versao = p_versao then return json_build_object('estado', 'igual'); end if;
  return json_build_object('estado', 'ok', 'versao', v_versao, 'segunda', v_seg, 'jeito', v_jeito, 'rotinas', v_rotinas, 'ordens', v_ordens, 'toneis', v_toneis, 'estoque', v_estoque);
end $function$;

CREATE OR REPLACE FUNCTION public.meu_perfil()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'funcao', p.funcao, 'trocarSenha', p.trocar_senha,
    'jeito', e.jeito, 'aceitarTermos', p.funcao = 'ADM' and p.aceitou_em is null, 'venceEm', p.vence_em,
    'editaMapa', p.papel = 'EDITOR' or (p.papel = 'ADM' and e.adm_edita),
    'logo', (select extract(epoch from l.alterado_em)::bigint from public.empresas_logo l where l.empresa = p.empresa),
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and (p.vence_em is null or p.vence_em > now()) and e.ativa and not e.excluida and public.sessao_ok()
$function$;

CREATE OR REPLACE FUNCTION public.rotina_diaria()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- celular que descarregou ou sumiu no meio do serviço
  update public.servicos set status = 'parado', mudou_em = now() where status = 'andando' and mudou_em < now() - interval '6 hours';
  delete from public.servicos_posicao where mudou_em < now() - interval '1 hour';
  delete from public.visitas_erros where em < now() - interval '1 day';
  delete from public.erros where ultimo < now() - interval '30 days';
  begin perform public.lista_encerra(); exception when others then raise warning 'lista de serviços: %', sqlerrm; end;
  begin perform public.pecuaria_avisar(); exception when others then raise warning 'avisos da pecuária: %', sqlerrm; end;
  -- telefone e e-mail de quem pediu só servem para devolver o acesso
  delete from public.recuperacoes where coalesce(respondido_em, em) < now() - interval '30 days';
  delete from public.servicos_apagados where em < now() - interval '90 days';
  delete from public.entregas where usada_em < now() - interval '60 days';
end $function$;

CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas'] loop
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
end $function$;
