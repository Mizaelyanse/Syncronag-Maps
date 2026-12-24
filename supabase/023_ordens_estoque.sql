-- Plugins Ordem de serviço e Estoque, sempre ativos juntos. ADM e Editor cadastram e lançam; salário e custos são só do ADM.
-- A tabela solo_tratos, de 020 e 021, fica parada: nunca teve registro de cliente. Rodar depois de 022.
begin;
revoke insert, update, delete on public.solo_tratos from authenticated;

create function public.cuida_das_ordens() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) and public.plugin_ativo('ordens')
$$;
create function public.ve_as_ordens() returns boolean language sql stable security definer set search_path = '' as $$
  select public.plugin_ativo('ordens') and exists (select 1 from public.perfis where id = auth.uid() and funcao <> 'VISITANTE')
$$;

create table public.ordens_funcionarios (
  id uuid primary key default gen_random_uuid(),
  empresa text not null references public.empresas (codigo) on delete cascade,
  nome text not null check (length(btrim(nome)) between 3 and 80),
  cargo text not null default '' check (length(cargo) <= 60),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index ordens_funcionarios_nome on public.ordens_funcionarios (empresa, lower(btrim(nome)));
create table public.ordens_salarios (
  funcionario uuid primary key references public.ordens_funcionarios (id) on delete cascade,
  empresa text not null references public.empresas (codigo) on delete cascade,
  mensal numeric(12, 2) not null check (mensal >= 0),
  horas numeric(5, 1) not null default 220 check (horas between 1 and 744)
);
create table public.ordens_equipamentos (
  id uuid primary key default gen_random_uuid(),
  empresa text not null references public.empresas (codigo) on delete cascade,
  classe text not null check (classe in ('maquina', 'implemento')),
  tipo text not null check (length(tipo) between 1 and 40),
  nome text not null check (length(btrim(nome)) between 1 and 80),
  identificacao text not null default '' check (length(identificacao) <= 60),
  -- litros por hora: dá a sugestão do diesel gasto
  consumo numeric(8, 2) check (consumo >= 0),
  horimetro numeric(12, 1) check (horimetro >= 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index ordens_equipamentos_nome on public.ordens_equipamentos (empresa, classe, lower(btrim(nome)), lower(btrim(identificacao)));

create table public.estoque_itens (
  id uuid primary key default gen_random_uuid(),
  empresa text not null references public.empresas (codigo) on delete cascade,
  nome text not null check (length(btrim(nome)) between 2 and 80),
  categoria text not null check (length(categoria) between 1 and 40),
  unidade text not null check (unidade in ('L', 'mL', 'kg', 'g', 't', 'un', 'saco')),
  minimo numeric(14, 3) check (minimo >= 0),
  saldo numeric(14, 3) not null default 0 check (saldo >= 0),
  custo numeric(16, 6) not null default 0 check (custo >= 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index estoque_itens_nome on public.estoque_itens (empresa, lower(btrim(nome)), unidade);

create table public.ordens (
  id uuid primary key,
  empresa text not null references public.empresas (codigo) on delete cascade,
  numero text not null,
  campo text not null check (length(campo) between 1 and 120),
  safra text check (length(safra) <= 80),
  tipo text not null check (length(btrim(tipo)) between 1 and 40),
  data date not null,
  inicio time not null,
  fim time not null,
  area numeric(12, 2) check (area > 0),
  funcionario uuid not null references public.ordens_funcionarios (id),
  funcionario_nome text not null,
  maquina uuid references public.ordens_equipamentos (id),
  maquina_nome text not null default '',
  implemento uuid references public.ordens_equipamentos (id),
  implemento_nome text not null default '',
  hor_inicial numeric(12, 1) check (hor_inicial >= 0),
  hor_final numeric(12, 1),
  diesel_gasto numeric(10, 2) check (diesel_gasto >= 0),
  abastecido numeric(10, 2) check (abastecido >= 0),
  tanque uuid references public.estoque_itens (id),
  diesel_preco numeric(10, 4) check (diesel_preco >= 0),
  observacao text not null default '' check (length(observacao) <= 1000),
  por uuid references auth.users (id) on delete set null,
  por_nome text not null default '',
  criado_em timestamptz not null default now(),
  alterado_em timestamptz,
  unique (empresa, numero),
  check (hor_final >= hor_inicial and (hor_inicial is null) = (hor_final is null))
);
create index ordens_empresa on public.ordens (empresa, data desc);
create index ordens_funcionario on public.ordens (funcionario);
create index ordens_maquina on public.ordens (maquina);
create index ordens_implemento on public.ordens (implemento);
create index ordens_tanque on public.ordens (tanque);
create table public.ordens_produtos (
  ordem uuid not null references public.ordens (id) on delete cascade,
  item uuid not null references public.estoque_itens (id),
  nome text not null,
  unidade text not null,
  quantidade numeric(14, 3) not null check (quantidade > 0),
  primary key (ordem, item)
);
create index ordens_produtos_item on public.ordens_produtos (item);
-- vazio quer dizer que falta um valor para calcular, e não que custou zero
create table public.ordens_custos (
  ordem uuid primary key references public.ordens (id) on delete cascade,
  empresa text not null references public.empresas (codigo) on delete cascade,
  horas numeric(8, 3) not null,
  mao_obra numeric(14, 2),
  diesel numeric(14, 2),
  produtos numeric(14, 2) not null default 0
);
create table public.estoque_movimentos (
  id uuid primary key default gen_random_uuid(),
  empresa text not null references public.empresas (codigo) on delete cascade,
  item uuid not null references public.estoque_itens (id) on delete cascade,
  tipo text not null check (tipo in ('entrada', 'saida', 'ajuste')),
  quantidade numeric(14, 3) not null,
  valor numeric(16, 6) not null check (valor >= 0),
  data date not null,
  ordem uuid references public.ordens (id),
  observacao text not null default '' check (length(observacao) <= 200),
  por_nome text not null default '',
  criado_em timestamptz not null default now()
);
create index estoque_movimentos_item on public.estoque_movimentos (item, criado_em desc);
create index estoque_movimentos_ordem on public.estoque_movimentos (ordem);
create index estoque_movimentos_empresa on public.estoque_movimentos (empresa);

do $$ declare t text; begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
grant insert (id, nome, cargo, ativo), update (nome, cargo, ativo), delete on public.ordens_funcionarios to authenticated;
grant insert (funcionario, mensal, horas), update (funcionario, mensal, horas), delete on public.ordens_salarios to authenticated;
grant insert (id, classe, tipo, nome, identificacao, consumo, horimetro, ativo), update (tipo, nome, identificacao, consumo, horimetro, ativo), delete on public.ordens_equipamentos to authenticated;
-- saldo e custo só mudam por movimento
grant insert (id, nome, categoria, unidade, minimo, ativo), update (nome, categoria, minimo, ativo), delete on public.estoque_itens to authenticated;

create policy "vê" on public.ordens for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.ve_as_ordens()));
create policy "vê" on public.ordens_produtos for select to authenticated using ((select public.ve_as_ordens()) and exists (select 1 from public.ordens o where o.id = ordem and o.empresa = (select public.minha_empresa())));
create policy "adm vê" on public.ordens_custos for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) = 'ADM' and (select public.plugin_ativo('ordens')));
create policy "vê" on public.estoque_movimentos for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.cuida_das_ordens()));
create policy "cuida" on public.ordens_funcionarios for all to authenticated using (empresa = (select public.minha_empresa()) and (select public.cuida_das_ordens())) with check (empresa = (select public.minha_empresa()) and (select public.cuida_das_ordens()));
create policy "cuida" on public.ordens_equipamentos for all to authenticated using (empresa = (select public.minha_empresa()) and (select public.cuida_das_ordens())) with check (empresa = (select public.minha_empresa()) and (select public.cuida_das_ordens()));
create policy "cuida" on public.estoque_itens for all to authenticated using (empresa = (select public.minha_empresa()) and (select public.cuida_das_ordens())) with check (empresa = (select public.minha_empresa()) and (select public.cuida_das_ordens()));
create policy "adm cuida" on public.ordens_salarios for all to authenticated using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) = 'ADM' and (select public.plugin_ativo('ordens')))
  with check (empresa = (select public.minha_empresa()) and (select public.meu_papel()) = 'ADM' and (select public.plugin_ativo('ordens')));

-- a empresa vem de quem está logado, nunca do aparelho; tudo fica na auditoria, sem valores
create function public.ordens_cadastro() returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb; v_nome text;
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
  if tg_op = 'UPDATE' and to_jsonb(new) - 'saldo' - 'custo' - 'horimetro' = to_jsonb(old) - 'saldo' - 'custo' - 'horimetro' then return new; end if;
  perform public.solo_audita(case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'alterou' else 'excluiu' end,
    case tg_table_name when 'ordens_funcionarios' then 'Funcionário ' when 'estoque_itens' then 'Produto ' else case r ->> 'classe' when 'maquina' then 'Máquina ' else 'Implemento ' end end || (r ->> 'nome'));
  return coalesce(new, old);
end $$;
create trigger ordens_cadastro before insert or update or delete on public.ordens_funcionarios for each row execute function public.ordens_cadastro();
create trigger ordens_cadastro before insert or update or delete on public.ordens_salarios for each row execute function public.ordens_cadastro();
create trigger ordens_cadastro before insert or update or delete on public.ordens_equipamentos for each row execute function public.ordens_cadastro();
create trigger ordens_cadastro before insert or update or delete on public.estoque_itens for each row execute function public.ordens_cadastro();

-- ordens lançadas antes do salário ganham o custo quando ele é cadastrado; as que já têm custo não mudam
create function public.ordens_salario_novo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.ordens_custos c set mao_obra = round(c.horas * new.mensal / new.horas, 2) from public.ordens o where o.id = c.ordem and o.funcionario = new.funcionario and c.mao_obra is null;
  return null;
end $$;
create trigger ordens_salario_novo after insert or update on public.ordens_salarios for each row execute function public.ordens_salario_novo();

-- entra no estoque pelo custo médio
create function public.estoque_soma(p_item uuid, p_quantidade numeric, p_valor numeric) returns void language sql security definer set search_path = '' as $$
  update public.estoque_itens set custo = case when saldo + p_quantidade > 0 then (saldo * custo + p_quantidade * p_valor) / (saldo + p_quantidade) else custo end, saldo = saldo + p_quantidade where id = p_item
$$;
-- sai do estoque e devolve quanto valia
create function public.estoque_tira(p_empresa text, p_item uuid, p_quantidade numeric, p_ordem uuid, p_data date, p_nome text) returns numeric language plpgsql security definer set search_path = '' as $$
declare i public.estoque_itens;
begin
  select * into i from public.estoque_itens where id = p_item and empresa = p_empresa for update;
  if not found then raise exception 'OS_CADASTRO'; end if;
  if i.saldo < p_quantidade then raise exception 'ESTOQUE_FALTA|%|%|%', i.nome, trim_scale(i.saldo), i.unidade; end if;
  update public.estoque_itens set saldo = saldo - p_quantidade where id = p_item;
  insert into public.estoque_movimentos (empresa, item, tipo, quantidade, valor, data, ordem, por_nome) values (p_empresa, p_item, 'saida', -p_quantidade, i.custo, p_data, p_ordem, p_nome);
  return p_quantidade * i.custo;
end $$;
create function public.estoque_devolve(p_ordem uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m record;
begin
  for m in delete from public.estoque_movimentos where ordem = p_ordem returning item, quantidade, valor loop perform public.estoque_soma(m.item, -m.quantidade, m.valor); end loop;
end $$;

-- entrada: quantidade comprada e valor de cada unidade. Ajuste: o saldo que foi contado
create function public.estoque_mover(p_id uuid, p_item uuid, p_tipo text, p_quantidade numeric, p_valor numeric, p_data date, p_observacao text default '') returns void language plpgsql security definer set search_path = '' as $$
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
end $$;
create function public.estoque_desfazer(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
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
end $$;

create function public.ordem_numero(p_empresa text) returns text language plpgsql volatile security definer set search_path = '' as $$
declare v text;
begin
  for i in 1..60 loop
    v := case when i <= 40 then (100000 + floor(random() * 900000))::int::text else (10000000 + floor(random() * 90000000))::int::text end;
    if not exists (select 1 from public.ordens where empresa = p_empresa and numero = v) then return v; end if;
  end loop;
  raise exception 'OS_NUMERO';
end $$;

-- grava a ordem, baixa o estoque e calcula o custo de uma vez: ou entra tudo, ou nada
create function public.ordem_salvar(p_id uuid, p jsonb, p_editar boolean default false) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_empresa text := public.minha_empresa(); v_nome text; o public.ordens; f public.ordens_funcionarios; m public.ordens_equipamentos; i public.ordens_equipamentos; s public.ordens_salarios;
  v_talhao text; v_existe boolean; v_horas numeric; v_valor numeric := 0; v_litros numeric; v_preco numeric; x jsonb; v_q numeric;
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
  if m.id is not null and o.hor_final > coalesce(m.horimetro, 0) then update public.ordens_equipamentos set horimetro = o.hor_final where id = m.id; end if;

  -- fim antes do começo é virada de noite
  v_horas := extract(epoch from o.fim - o.inicio) / 3600;
  if v_horas < 0 then v_horas := v_horas + 24; end if;
  select * into s from public.ordens_salarios where funcionario = f.id;
  v_litros := coalesce(o.diesel_gasto, o.abastecido, 0);
  v_preco := coalesce((select nullif(custo, 0) from public.estoque_itens where id = o.tanque), o.diesel_preco);
  insert into public.ordens_custos (ordem, empresa, horas, mao_obra, diesel, produtos)
  values (p_id, v_empresa, v_horas, round(v_horas * s.mensal / s.horas, 2), case when v_litros = 0 then 0 else round(v_litros * v_preco, 2) end, round(v_valor, 2));
  perform public.solo_audita(case when v_existe then 'alterou' else 'criou' end, 'OS ' || o.numero || ', ' || o.tipo || ' no ' || lower(left(v_talhao, 1)) || substr(v_talhao, 2) || ', em ' || to_char(o.data, 'DD/MM/YYYY'));
  return o.numero;
end $$;
create function public.ordem_excluir(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); o public.ordens;
begin
  if v_empresa is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('os:' || v_empresa));
  select * into o from public.ordens where id = p_id and empresa = v_empresa;
  if not found then return; end if;
  perform public.estoque_devolve(p_id);
  delete from public.ordens where id = p_id;
  perform public.solo_audita('excluiu', 'OS ' || o.numero || ', ' || o.tipo);
end $$;

revoke execute on function public.cuida_das_ordens(), public.ve_as_ordens(), public.estoque_mover(uuid, uuid, text, numeric, numeric, date, text), public.estoque_desfazer(uuid), public.ordem_salvar(uuid, jsonb, boolean), public.ordem_excluir(uuid) from public, anon;
grant execute on function public.cuida_das_ordens(), public.ve_as_ordens(), public.estoque_mover(uuid, uuid, text, numeric, numeric, date, text), public.estoque_desfazer(uuid), public.ordem_salvar(uuid, jsonb, boolean), public.ordem_excluir(uuid) to authenticated;
revoke execute on function public.estoque_soma(uuid, numeric, numeric), public.estoque_tira(text, uuid, numeric, uuid, date, text), public.estoque_devolve(uuid), public.ordem_numero(text), public.ordens_cadastro(), public.ordens_salario_novo() from public, anon, authenticated;
alter publication supabase_realtime add table public.ordens;
commit;
