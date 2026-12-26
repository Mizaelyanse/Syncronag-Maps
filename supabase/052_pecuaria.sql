-- Pecuária: currais com mapa próprio, animais, lotes, saúde, trato, ordenha e custo por animal. Rodar depois de 051.
begin;
-- 1. O mapa: as áreas do curral são gravadas como as áreas especiais
alter policy "editor cria" on public.maps_plugin_items with check (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and ((select public.plugin_ativo('locais')) or (select public.plugin_ativo('pecuaria'))));
alter policy "editor altera" on public.maps_plugin_items using (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and ((select public.plugin_ativo('locais')) or (select public.plugin_ativo('pecuaria'))))
  with check (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and ((select public.plugin_ativo('locais')) or (select public.plugin_ativo('pecuaria'))));

-- 2. As tabelas
create table public.lotes (
  id uuid primary key default gen_random_uuid(),
  empresa text not null default public.minha_empresa() references public.empresas (codigo) on delete cascade,
  curral text not null check (length(curral) between 1 and 80), area text check (length(area) <= 80),
  nome text not null check (length(btrim(nome)) between 1 and 60),
  especie text not null default 'bovino' check (especie in ('bovino','bufalo','equino','ovino','caprino','suino','ave','outro')),
  -- cabeças que não têm cadastro uma a uma
  cabecas int not null default 0 check (cabecas between 0 and 100000),
  carencia_ate date, carne_ate date, ativo boolean not null default true, criado_em timestamptz not null default now()
);
create unique index lotes_nome on public.lotes (empresa, curral, lower(btrim(nome))) where ativo;
create table public.animais (
  id uuid primary key default gen_random_uuid(),
  empresa text not null default public.minha_empresa() references public.empresas (codigo) on delete cascade,
  curral text not null check (length(curral) between 1 and 80), area text check (length(area) <= 80),
  lote uuid references public.lotes (id) on delete set null,
  numero text not null check (length(btrim(numero)) between 1 and 20), nome text not null default '' check (length(nome) <= 60),
  especie text not null default 'bovino' check (especie in ('bovino','bufalo','equino','ovino','caprino','suino','ave','outro')),
  raca text not null default '' check (length(raca) <= 60), sexo text not null default 'F' check (sexo in ('F', 'M')),
  nascimento date, mae uuid references public.animais (id) on delete set null, peso numeric check (peso > 0 and peso <= 5000),
  saude text not null default 'saudavel' check (saude in ('saudavel', 'observacao', 'tratamento')),
  prenhe boolean not null default false, parto_previsto date, parto_avisado date, leite boolean not null default false,
  -- último dia em que o leite e a carne não podem ser usados
  carencia_ate date, carne_ate date,
  observacao text not null default '' check (length(observacao) <= 500),
  situacao text not null default 'ativo' check (situacao in ('ativo', 'vendido', 'morto', 'transferido', 'outro')), baixa_em date,
  criado_em timestamptz not null default now()
);
create unique index animais_numero on public.animais (empresa, especie, lower(btrim(numero))) where situacao = 'ativo';
create index animais_lote on public.animais (lote);
create index animais_mae on public.animais (mae);
-- onde cada animal esteve, para dividir a ração e o remédio do lote entre quem estava nele
create table public.animais_passagens (
  id uuid primary key default gen_random_uuid(), empresa text not null references public.empresas (codigo) on delete cascade,
  animal uuid not null references public.animais (id) on delete cascade, curral text not null, lote uuid, desde date not null, ate date
);
create index animais_passagens_animal on public.animais_passagens (animal);
create index animais_passagens_curral on public.animais_passagens (empresa, curral);
create table public.animais_eventos (
  id uuid primary key, empresa text not null references public.empresas (codigo) on delete cascade, curral text not null,
  animal uuid references public.animais (id) on delete cascade, lote uuid references public.lotes (id) on delete cascade,
  tipo text not null check (tipo in ('peso', 'saude', 'vacina', 'medicacao', 'receita', 'prenhez', 'parto', 'baixa', 'nota')),
  data date not null, texto text not null default '' check (length(texto) <= 1000), quantidade numeric, unidade text not null default '', item uuid,
  cabecas int not null default 0, carencia_ate date, carne_ate date,
  -- próxima dose
  proxima date, avisou_em timestamptz,
  veterinario text not null default '' check (length(veterinario) <= 80), crmv text not null default '' check (length(crmv) <= 30), ate date,
  por uuid references auth.users (id) on delete set null, por_nome text not null default '', criado_em timestamptz not null default now(),
  check ((animal is null) <> (lote is null))
);
create index animais_eventos_animal on public.animais_eventos (animal);
create index animais_eventos_lote on public.animais_eventos (lote);
create index animais_eventos_curral on public.animais_eventos (empresa, curral, data);
create index animais_eventos_por on public.animais_eventos (por);
-- dinheiro fica separado: o operador não recebe
create table public.pecuaria_custos (evento uuid primary key references public.animais_eventos (id) on delete cascade, empresa text not null references public.empresas (codigo) on delete cascade, valor numeric, venda numeric);
create index pecuaria_custos_empresa on public.pecuaria_custos (empresa);
create table public.ordenhas (
  id uuid primary key, empresa text not null references public.empresas (codigo) on delete cascade, curral text not null,
  animal uuid references public.animais (id) on delete cascade, lote uuid references public.lotes (id) on delete cascade,
  data date not null, turno text not null check (turno in ('manha', 'tarde', 'noite')), litros numeric not null check (litros > 0 and litros <= 100000),
  destino text not null check (destino in ('tanque', 'medida', 'descarte')), movimento uuid references public.tonel_movimentos (id) on delete set null,
  por uuid references auth.users (id) on delete set null, por_nome text not null default '', criado_em timestamptz not null default now()
);
create index ordenhas_curral on public.ordenhas (empresa, curral, data);
create index ordenhas_animal on public.ordenhas (animal);
create index ordenhas_lote on public.ordenhas (lote);
create index ordenhas_movimento on public.ordenhas (movimento);
create index ordenhas_por on public.ordenhas (por);
-- operadores que podem lançar
create table public.pecuaria_equipe (usuario uuid primary key references public.perfis (id) on delete cascade, empresa text not null default public.minha_empresa() references public.empresas (codigo) on delete cascade);
create index pecuaria_equipe_empresa on public.pecuaria_equipe (empresa);
create table public.pecuaria_fotos (dono uuid primary key references public.animais (id) on delete cascade, empresa text not null default public.minha_empresa() references public.empresas (codigo) on delete cascade, imagem text not null check (length(imagem) <= 120000 and imagem ~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$'));
create index pecuaria_fotos_empresa on public.pecuaria_fotos (empresa);
alter table public.estoque_movimentos add column evento uuid;
create index estoque_movimentos_evento on public.estoque_movimentos (evento) where evento is not null;
alter table public.tonel_movimentos add column curral text, add column lote uuid, add column cabecas int;
create index tonel_movimentos_curral on public.tonel_movimentos (empresa, curral, data) where curral is not null;
-- centro de custo: a fazenda ou o curral dono do tonel
alter table public.toneis add column centro text check (length(centro) <= 80);
grant insert (centro), update (centro) on public.toneis to authenticated;

-- 3. Quem vê e quem lança
create function public.pecuaria_ve() returns boolean language sql stable security definer set search_path = '' as $$
  select public.plugin_ativo('pecuaria') and (coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) or (public.meu_papel() is not null and exists (select 1 from public.pecuaria_equipe where usuario = (select auth.uid()) and empresa = public.minha_empresa())))
$$;
create function public.pecuaria_lanca() returns boolean language sql stable security definer set search_path = '' as $$
  select public.plugin_ativo('pecuaria') and (public.pode_editar() or (public.meu_papel() is not null and exists (select 1 from public.pecuaria_equipe e join public.perfis p on p.id = e.usuario where e.usuario = (select auth.uid()) and e.empresa = public.minha_empresa() and p.funcao in ('OPERADOR', 'TECNICO'))))
$$;
create function public.pecuaria_cuida() returns boolean language sql stable security definer set search_path = '' as $$ select public.plugin_ativo('pecuaria') and public.pode_editar() $$;
create function public.pecuaria_gastos() returns boolean language sql stable security definer set search_path = '' as $$ select public.plugin_ativo('pecuaria') and coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) $$;
create function public.pecuaria_hoje() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function public.curral_nome(p_empresa text, p_curral text) returns text language sql stable security definer set search_path = '' as $$
  select data ->> 'name' from public.maps_items where empresa = p_empresa and kind = 'farms' and id = p_curral and not deleted and data ->> 'tipo' = 'curral'
$$;
alter table public.lotes enable row level security;
revoke all on public.lotes from anon, authenticated;
grant select on public.lotes to authenticated;
grant select, insert, update, delete on public.lotes to service_role;
create policy "ve" on public.lotes for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.pecuaria_ve()));
alter table public.animais enable row level security;
revoke all on public.animais from anon, authenticated;
grant select on public.animais to authenticated;
grant select, insert, update, delete on public.animais to service_role;
create policy "ve" on public.animais for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.pecuaria_ve()));
alter table public.animais_passagens enable row level security;
revoke all on public.animais_passagens from anon, authenticated;
grant select on public.animais_passagens to authenticated;
grant select, insert, update, delete on public.animais_passagens to service_role;
create policy "ve" on public.animais_passagens for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.pecuaria_gastos()));
alter table public.animais_eventos enable row level security;
revoke all on public.animais_eventos from anon, authenticated;
grant select on public.animais_eventos to authenticated;
grant select, insert, update, delete on public.animais_eventos to service_role;
create policy "ve" on public.animais_eventos for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.pecuaria_ve()));
alter table public.pecuaria_custos enable row level security;
revoke all on public.pecuaria_custos from anon, authenticated;
grant select on public.pecuaria_custos to authenticated;
grant select, insert, update, delete on public.pecuaria_custos to service_role;
create policy "ve" on public.pecuaria_custos for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.pecuaria_gastos()));
alter table public.ordenhas enable row level security;
revoke all on public.ordenhas from anon, authenticated;
grant select on public.ordenhas to authenticated;
grant select, insert, update, delete on public.ordenhas to service_role;
create policy "ve" on public.ordenhas for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.pecuaria_ve()));
alter table public.pecuaria_equipe enable row level security;
revoke all on public.pecuaria_equipe from anon, authenticated;
grant select on public.pecuaria_equipe to authenticated;
grant select, insert, update, delete on public.pecuaria_equipe to service_role;
create policy "ve" on public.pecuaria_equipe for select to authenticated using (empresa = (select public.minha_empresa()) and (usuario = (select auth.uid()) or (select public.pecuaria_gastos())));
alter table public.pecuaria_fotos enable row level security;
revoke all on public.pecuaria_fotos from anon, authenticated;
grant select on public.pecuaria_fotos to authenticated;
grant select, insert, update, delete on public.pecuaria_fotos to service_role;
create policy "ve" on public.pecuaria_fotos for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.pecuaria_ve()));
create policy "editor cria" on public.lotes for insert to authenticated with check (empresa = (select public.minha_empresa()) and (select public.pecuaria_cuida()));
create policy "editor exclui" on public.lotes for delete to authenticated using (empresa = (select public.minha_empresa()) and (select public.pecuaria_cuida()));
grant delete on public.lotes to authenticated;
create policy "editor muda" on public.lotes for update to authenticated using (empresa = (select public.minha_empresa()) and (select public.pecuaria_cuida())) with check (empresa = (select public.minha_empresa()) and (select public.pecuaria_cuida()));
create policy "editor cria" on public.animais for insert to authenticated with check (empresa = (select public.minha_empresa()) and (select public.pecuaria_cuida()));
create policy "editor exclui" on public.animais for delete to authenticated using (empresa = (select public.minha_empresa()) and (select public.pecuaria_cuida()));
grant delete on public.animais to authenticated;
create policy "editor muda" on public.animais for update to authenticated using (empresa = (select public.minha_empresa()) and (select public.pecuaria_cuida())) with check (empresa = (select public.minha_empresa()) and (select public.pecuaria_cuida()));
create policy "editor cria" on public.pecuaria_equipe for insert to authenticated with check (empresa = (select public.minha_empresa()) and (select public.pecuaria_cuida()));
create policy "editor exclui" on public.pecuaria_equipe for delete to authenticated using (empresa = (select public.minha_empresa()) and (select public.pecuaria_cuida()));
grant delete on public.pecuaria_equipe to authenticated;
create policy "editor cria" on public.pecuaria_fotos for insert to authenticated with check (empresa = (select public.minha_empresa()) and (select public.pecuaria_cuida()));
create policy "editor exclui" on public.pecuaria_fotos for delete to authenticated using (empresa = (select public.minha_empresa()) and (select public.pecuaria_cuida()));
grant delete on public.pecuaria_fotos to authenticated;
create policy "editor muda" on public.pecuaria_fotos for update to authenticated using (empresa = (select public.minha_empresa()) and (select public.pecuaria_cuida())) with check (empresa = (select public.minha_empresa()) and (select public.pecuaria_cuida()));
grant insert (id, curral, area, nome, especie, cabecas), update (curral, area, nome, especie, cabecas, ativo) on public.lotes to authenticated;
grant insert (id, curral, area, lote, numero, nome, especie, raca, sexo, nascimento, mae, leite, observacao, peso), update (curral, area, lote, numero, nome, especie, raca, sexo, nascimento, mae, leite, observacao) on public.animais to authenticated;
grant insert (usuario) on public.pecuaria_equipe to authenticated;
grant insert (dono, imagem), update (dono, imagem) on public.pecuaria_fotos to authenticated;

create function public.lotes_registro() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_curral text;
begin
  if auth.uid() is null or current_setting('app.pecuaria', true) = '1' then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if exists (select 1 from public.animais_eventos where lote = old.id) or exists (select 1 from public.ordenhas where lote = old.id) or exists (select 1 from public.tonel_movimentos where lote = old.id) then raise exception 'PEC_HISTORICO'; end if;
    perform public.solo_audita('excluiu', 'Lote ' || old.nome); return old;
  end if;
  new.nome := btrim(new.nome);
  v_curral := public.curral_nome(new.empresa, new.curral);
  if v_curral is null then raise exception 'PEC_CURRAL'; end if;
  if tg_op = 'INSERT' then
    if (select count(*) from public.lotes where empresa = new.empresa) >= 500 then raise exception 'PEC_LIMITE'; end if;
    perform public.solo_audita('criou', format('Lote %s, %s', new.nome, v_curral));
  elsif new is distinct from old then
    if not new.ativo and old.ativo and (new.cabecas > 0 or exists (select 1 from public.animais where lote = new.id and situacao = 'ativo')) then raise exception 'PEC_CHEIO'; end if;
    perform public.solo_audita('alterou', format('Lote %s%s%s', old.nome, case when new.nome <> old.nome then ', agora ' || new.nome when new.curral <> old.curral then ', foi para ' || v_curral when new.ativo <> old.ativo then case when new.ativo then ', reaberto' else ', encerrado' end else '' end, case when new.cabecas <> old.cabecas then format(', de %s para %s cabeças', old.cabecas, new.cabecas) else '' end));
  end if;
  return new;
end $$;
create trigger lotes_registro before insert or update or delete on public.lotes for each row execute function public.lotes_registro();
create function public.lotes_mudou() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.pecuaria', '1', true);
  update public.animais set curral = new.curral where lote = new.id and situacao = 'ativo';
  perform set_config('app.pecuaria', '', true);
  return null;
end $$;
create trigger lotes_mudou after update of curral on public.lotes for each row when (new.curral <> old.curral) execute function public.lotes_mudou();

create function public.animais_registro() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_curral text; v_que text;
begin
  if auth.uid() is null or current_setting('app.pecuaria', true) = '1' then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if exists (select 1 from public.animais_eventos where animal = old.id) or exists (select 1 from public.ordenhas where animal = old.id) then raise exception 'PEC_HISTORICO'; end if;
    perform public.solo_audita('excluiu', 'Animal ' || old.numero); return old;
  end if;
  new.numero := btrim(new.numero); new.nome := btrim(new.nome); new.raca := btrim(new.raca);
  if new.nascimento > current_date + 1 then raise exception 'PEC_DATA'; end if;
  if new.mae is not null and (new.mae = new.id or not exists (select 1 from public.animais where id = new.mae and empresa = new.empresa and sexo = 'F')) then raise exception 'PEC_MAE'; end if;
  if tg_op = 'INSERT' or (new.curral, new.lote) is distinct from (old.curral, old.lote) then
    v_curral := public.curral_nome(new.empresa, new.curral);
    if v_curral is null then raise exception 'PEC_CURRAL'; end if;
    if new.lote is not null and not exists (select 1 from public.lotes where id = new.lote and empresa = new.empresa and curral = new.curral and ativo) then raise exception 'PEC_LOTE'; end if;
  end if;
  -- quem está em um lote fica onde o lote está
  if new.lote is not null then new.area := null; end if;
  if tg_op = 'INSERT' then
    if (select count(*) from public.animais where empresa = new.empresa) >= 20000 then raise exception 'PEC_LIMITE'; end if;
    perform public.solo_audita('criou', format('Animal %s, %s', new.numero, v_curral));
  elsif new is distinct from old then
    v_que := case when new.numero <> old.numero then ', agora ' || new.numero when new.curral <> old.curral then ', foi para ' || v_curral when new.lote is distinct from old.lote then coalesce(', foi para o lote ' || (select nome from public.lotes where id = new.lote), ', saiu do lote') else '' end;
    perform public.solo_audita('alterou', 'Animal ' || old.numero || v_que);
  end if;
  return new;
end $$;
create trigger animais_registro before insert or update or delete on public.animais for each row execute function public.animais_registro();
create function public.animais_anda() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_hoje date := public.pecuaria_hoje(); v_fim date;
begin
  if current_setting('app.devolve', true) = '1' then return null; end if;
  if tg_op = 'UPDATE' and (new.curral, new.lote, new.situacao) is not distinct from (old.curral, old.lote, old.situacao) then return null; end if;
  if tg_op = 'UPDATE' then
    v_fim := case when new.situacao <> 'ativo' then coalesce(new.baixa_em, v_hoje) else v_hoje end;
    -- entrou e saiu no mesmo dia: não conta
    delete from public.animais_passagens where animal = new.id and ate is null and desde >= v_fim;
    update public.animais_passagens set ate = v_fim where animal = new.id and ate is null;
  end if;
  if new.situacao = 'ativo' then insert into public.animais_passagens (empresa, animal, curral, lote, desde) values (new.empresa, new.id, new.curral, new.lote, v_hoje); end if;
  return null;
end $$;
create trigger animais_anda after insert or update on public.animais for each row execute function public.animais_anda();
create function public.pecuaria_equipe_registro() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_nome text;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select nome into v_nome from public.perfis where id = coalesce(new.usuario, old.usuario) and empresa = public.minha_empresa() and (tg_op = 'DELETE' or funcao in ('OPERADOR', 'TECNICO'));
  if v_nome is null and tg_op = 'INSERT' then raise exception 'PEC_ACESSO'; end if;
  if v_nome is not null then perform public.solo_audita('acesso', format('Pecuária %s para %s', case tg_op when 'INSERT' then 'liberada' else 'fechada' end, v_nome)); end if;
  return coalesce(new, old);
end $$;
create trigger pecuaria_equipe_registro before insert or delete on public.pecuaria_equipe for each row execute function public.pecuaria_equipe_registro();
create function public.pecuaria_foto_dono() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.animais where id = new.dono and empresa = new.empresa) then raise exception 'PEC_SUMIU'; end if;
  return new;
end $$;
create trigger pecuaria_foto_dono before insert or update on public.pecuaria_fotos for each row execute function public.pecuaria_foto_dono();

-- 4. O que acontece com os animais
create function public.pecuaria_carencia(p_animal uuid) returns void language sql security definer set search_path = '' as $$
  update public.animais a set (carencia_ate, carne_ate) = (select max(e.carencia_ate), max(e.carne_ate) from public.animais_eventos e where e.animal = a.id
    or (e.lote is not null and exists (select 1 from public.animais_passagens p where p.animal = a.id and p.lote = e.lote and p.desde <= e.data and (p.ate is null or p.ate > e.data)))) where a.id = p_animal
$$;
create function public.pecuaria_evento(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); v_ed boolean := coalesce(public.pecuaria_cuida(), false); a public.animais; l public.lotes; i public.estoque_itens;
  v_tipo text := p ->> 'tipo'; v_data date := (p ->> 'data')::date; v_q numeric := round((p ->> 'quantidade')::numeric, 3); v_texto text := left(btrim(coalesce(p ->> 'texto', '')), 1000);
  v_leite date; v_carne date; v_nome text; v_alvo text; v_curral text; v_valor numeric; v_unidade text := ''; v_venda numeric := round((p ->> 'venda')::numeric, 2); v_proxima date := (p ->> 'proxima')::date; v_saude text := p ->> 'saude'; v_antes numeric;
begin
  if v_empresa is null or not coalesce(public.pecuaria_lanca(), false) then raise exception 'PEC_ACESSO'; end if;
  if exists (select 1 from public.animais_eventos where id = p_id) then return; end if;
  -- operador lança o dia a dia, com a data de hoje. Receita, prenhez, parto e baixa são do Editor
  if not v_ed then
    if v_tipo not in ('peso', 'saude', 'vacina', 'medicacao', 'nota') then raise exception 'PEC_ACESSO'; end if;
    v_data := public.pecuaria_hoje();
  end if;
  if v_data is null or v_data > public.pecuaria_hoje() then raise exception 'PEC_DATA'; end if;
  if p ->> 'animal' is not null then
    select * into a from public.animais where id = (p ->> 'animal')::uuid and empresa = v_empresa and situacao = 'ativo' for update;
    if not found then raise exception 'PEC_SUMIU'; end if;
    v_curral := a.curral; v_alvo := 'animal ' || a.numero;
  else
    select * into l from public.lotes where id = (p ->> 'lote')::uuid and empresa = v_empresa and ativo for update;
    if not found then raise exception 'PEC_SUMIU'; end if;
    if v_tipo in ('peso', 'prenhez', 'parto') then raise exception 'PEC_VALOR'; end if;
    v_curral := l.curral; v_alvo := 'lote ' || l.nome;
  end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  perform set_config('app.pecuaria', '1', true);
  if v_tipo in ('medicacao', 'vacina') then
    if p ->> 'item' is not null then
      if not public.plugin_ativo('ordens') then raise exception 'PEC_ESTOQUE'; end if;
      if v_q is null or v_q <= 0 then raise exception 'PEC_VALOR'; end if;
      select * into i from public.estoque_itens where id = (p ->> 'item')::uuid and empresa = v_empresa and categoria = 'Medicação' and ativo for update;
      if not found then raise exception 'PEC_ESTOQUE'; end if;
      if i.saldo < v_q then raise exception 'ESTOQUE_FALTA|%|%|%', i.nome, trim_scale(i.saldo), i.unidade; end if;
      update public.estoque_itens set saldo = saldo - v_q where id = i.id;
      insert into public.estoque_movimentos (empresa, item, tipo, quantidade, valor, data, observacao, por_nome, evento) values (v_empresa, i.id, 'saida', -v_q, i.custo, v_data, left('Pecuária, ' || v_alvo, 200), v_nome, p_id);
      v_valor := round(v_q * i.custo, 2); v_unidade := i.unidade; v_texto := i.nome || case when v_texto <> '' then '. ' || v_texto else '' end;
    elsif v_texto = '' then raise exception 'PEC_TEXTO'; end if;
    if (p ->> 'carencia')::int > 0 then v_leite := v_data + least((p ->> 'carencia')::int, 400); end if;
    if (p ->> 'carne')::int > 0 then v_carne := v_data + least((p ->> 'carne')::int, 400); end if;
    if v_proxima <= v_data then raise exception 'PEC_DATA'; end if;
    update public.animais set carencia_ate = greatest(carencia_ate, v_leite), carne_ate = greatest(carne_ate, v_carne) where (id = a.id or lote = l.id) and situacao = 'ativo';
    update public.lotes set carencia_ate = greatest(carencia_ate, v_leite), carne_ate = greatest(carne_ate, v_carne) where id = l.id;
  elsif v_tipo = 'peso' then
    if v_q is null or v_q <= 0 or v_q > 5000 then raise exception 'PEC_VALOR'; end if;
    v_unidade := 'kg';
    if not exists (select 1 from public.animais_eventos where animal = a.id and tipo = 'peso' and data > v_data) then update public.animais set peso = v_q where id = a.id; end if;
  elsif v_tipo = 'saude' then
    if v_saude is null or v_saude not in ('saudavel', 'observacao', 'tratamento') then raise exception 'PEC_VALOR'; end if;
    update public.animais set saude = v_saude where (id = a.id or lote = l.id) and situacao = 'ativo';
    v_texto := case v_saude when 'saudavel' then 'Saudável' when 'observacao' then 'Em observação' else 'Em tratamento' end || case when v_texto <> '' then '. ' || v_texto else '' end;
    if not v_ed and v_saude <> 'saudavel' then perform public.avisar_editor(v_empresa, 'Pecuária: atenção com o ' || v_alvo, format('%s marcou o %s, em %s. %s', v_nome, v_alvo, coalesce(public.curral_nome(v_empresa, v_curral), 'curral'), v_texto), v_nome); end if;
  elsif v_tipo = 'receita' then
    if v_texto = '' or btrim(coalesce(p ->> 'veterinario', '')) = '' then raise exception 'PEC_RECEITA'; end if;
  elsif v_tipo = 'prenhez' then
    if a.sexo <> 'F' then raise exception 'PEC_VALOR'; end if;
    update public.animais set prenhe = coalesce((p ->> 'prenhe')::boolean, true), parto_previsto = case when coalesce((p ->> 'prenhe')::boolean, true) then v_proxima end where id = a.id;
    v_texto := case when coalesce((p ->> 'prenhe')::boolean, true) then 'Prenhe' || coalesce(', parto previsto para ' || to_char(v_proxima, 'DD/MM/YYYY'), '') else 'Não está prenhe' end || case when v_texto <> '' then '. ' || v_texto else '' end;
    v_proxima := null;
  elsif v_tipo = 'parto' then
    if a.sexo <> 'F' then raise exception 'PEC_VALOR'; end if;
    update public.animais set prenhe = false, parto_previsto = null, leite = leite or especie in ('bovino', 'bufalo', 'caprino') where id = a.id;
  elsif v_tipo = 'baixa' then
    if coalesce(p ->> 'motivo', '') not in ('vendido', 'morto', 'transferido', 'outro') or v_venda < 0 then raise exception 'PEC_VALOR'; end if;
    if a.id is not null then update public.animais set situacao = p ->> 'motivo', baixa_em = v_data where id = a.id; v_q := 1;
    else
      if v_q is null or v_q < 1 or v_q <> trunc(v_q) or v_q > l.cabecas then raise exception 'PEC_CABECAS|%', l.cabecas; end if;
      update public.lotes set cabecas = cabecas - v_q::int where id = l.id;
    end if;
    v_unidade := 'cabeça'; if p ->> 'motivo' <> 'vendido' then v_venda := null; end if;
    v_texto := case p ->> 'motivo' when 'vendido' then 'Venda' when 'morto' then 'Morte' when 'transferido' then 'Transferência' else 'Baixa' end || case when v_texto <> '' then '. ' || v_texto else '' end;
  elsif v_tipo = 'nota' then if v_texto = '' then raise exception 'PEC_TEXTO'; end if;
  else raise exception 'PEC_VALOR'; end if;
  insert into public.animais_eventos (id, empresa, curral, animal, lote, tipo, data, texto, quantidade, unidade, item, cabecas, carencia_ate, carne_ate, proxima, veterinario, crmv, ate, por, por_nome)
  values (p_id, v_empresa, v_curral, a.id, l.id, v_tipo, v_data, left(v_texto, 1000), v_q, v_unidade, i.id, coalesce(l.cabecas, 0), v_leite, v_carne, case when v_tipo in ('vacina', 'medicacao') then v_proxima end, left(btrim(coalesce(p ->> 'veterinario', '')), 80), left(btrim(coalesce(p ->> 'crmv', '')), 30), case when v_tipo = 'receita' then (p ->> 'ate')::date end, auth.uid(), v_nome);
  if v_valor is not null or v_venda is not null then insert into public.pecuaria_custos (evento, empresa, valor, venda) values (p_id, v_empresa, v_valor, v_venda); end if;
  perform set_config('app.pecuaria', '', true);
  perform public.solo_audita('acesso', format('%s, %s: %s', case v_tipo when 'peso' then 'Pesagem' when 'saude' then 'Saúde' when 'vacina' then 'Vacina' when 'medicacao' then 'Medicação' when 'receita' then 'Receita' when 'prenhez' then 'Prenhez' when 'parto' then 'Parto' when 'baixa' then 'Baixa' else 'Anotação' end, v_alvo, case when v_tipo = 'peso' then public.os_num(v_q) || ' kg' else v_texto end));
end $$;
create function public.pecuaria_desfazer(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare e public.animais_eventos; m record; r record; v_alvo text;
begin
  if public.minha_empresa() is null or not coalesce(public.pecuaria_cuida(), false) then raise exception 'PEC_ACESSO'; end if;
  select * into e from public.animais_eventos where id = p_id and empresa = public.minha_empresa() for update;
  if not found then return; end if;
  v_alvo := coalesce((select 'animal ' || numero from public.animais where id = e.animal), (select 'lote ' || nome from public.lotes where id = e.lote));
  perform set_config('app.pecuaria', '1', true);
  -- o remédio volta para o estoque
  for m in delete from public.estoque_movimentos where evento = p_id returning item, quantidade, valor loop perform public.estoque_soma(m.item, -m.quantidade, m.valor); end loop;
  if e.tipo = 'baixa' then
    if e.animal is not null then update public.animais set situacao = 'ativo', baixa_em = null where id = e.animal; else update public.lotes set cabecas = cabecas + e.quantidade::int where id = e.lote; end if;
  end if;
  delete from public.animais_eventos where id = p_id;
  if e.carencia_ate is not null or e.carne_ate is not null then
    if e.animal is not null then perform public.pecuaria_carencia(e.animal);
    else
      for r in select distinct animal from public.animais_passagens where lote = e.lote loop perform public.pecuaria_carencia(r.animal); end loop;
      update public.lotes set (carencia_ate, carne_ate) = (select max(x.carencia_ate), max(x.carne_ate) from public.animais_eventos x where x.lote = e.lote) where id = e.lote;
    end if;
  end if;
  if e.tipo = 'peso' then update public.animais set peso = (select quantidade from public.animais_eventos where animal = e.animal and tipo = 'peso' order by data desc, criado_em desc limit 1) where id = e.animal; end if;
  perform set_config('app.pecuaria', '', true);
  perform public.solo_audita('excluiu', format('Registro do %s, de %s: %s', v_alvo, to_char(e.data, 'DD/MM/YYYY'), coalesce(nullif(e.texto, ''), e.tipo)));
end $$;

-- 5. Ordenha: pode ir para o tanque de leite, menos a de vaca em carência
create function public.pecuaria_ordenha(p_id uuid, p_curral text, p_lote uuid, p_animal uuid, p_data date, p_turno text, p_litros numeric, p_destino text, p_tonel uuid default null, p_separadas boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); v_nome text; v_onde text; v_presas text; t public.toneis; v_mov uuid; v_kg numeric := round(p_litros * 1.03, 1);
begin
  if v_empresa is null or not coalesce(public.pecuaria_lanca(), false) then raise exception 'PEC_ACESSO'; end if;
  if exists (select 1 from public.ordenhas where id = p_id) then return; end if;
  if not coalesce(public.pode_editar(), false) then p_data := public.pecuaria_hoje(); end if;
  if p_data is null or p_data > public.pecuaria_hoje() then raise exception 'PEC_DATA'; end if;
  if p_litros is null or p_litros <= 0 then raise exception 'PEC_VALOR'; end if;
  v_onde := public.curral_nome(v_empresa, p_curral);
  if v_onde is null then raise exception 'PEC_CURRAL'; end if;
  if p_animal is not null then
    select 'vaca ' || numero into v_onde from public.animais where id = p_animal and empresa = v_empresa and curral = p_curral and situacao = 'ativo' and sexo = 'F';
    if not found then raise exception 'PEC_SUMIU'; end if;
    p_lote := null;
  elsif p_lote is not null then
    select 'lote ' || nome into v_onde from public.lotes where id = p_lote and empresa = v_empresa and curral = p_curral and ativo;
    if not found then raise exception 'PEC_SUMIU'; end if;
  end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  if p_destino = 'tanque' then
    if not public.plugin_ativo('toneis') then raise exception 'PEC_TANQUE'; end if;
    -- uma vaca só: não vai. Várias: quem ordenhou confirma que separou
    select string_agg(x.n, ', ' order by x.n) into v_presas from (select a.numero n from public.animais a where a.empresa = v_empresa and a.curral = p_curral and a.situacao = 'ativo' and a.sexo = 'F' and a.carencia_ate >= p_data and (a.id = p_animal or (p_animal is null and (p_lote is null or a.lote = p_lote)))
      union all select 'lote ' || l.nome from public.lotes l where p_animal is null and l.empresa = v_empresa and l.curral = p_curral and l.ativo and l.cabecas > 0 and l.carencia_ate >= p_data and (p_lote is null or l.id = p_lote)) x;
    if v_presas is not null and (p_animal is not null or not coalesce(p_separadas, false)) then raise exception 'PEC_CARENCIA|%', v_presas; end if;
    select * into t from public.toneis where id = p_tonel and empresa = v_empresa and tipo = 'leite' and origem = 'manual' for update;
    if not found then raise exception 'PEC_TANQUE'; end if;
    v_mov := gen_random_uuid();
    insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, observacao, curral, lote, por, por_nome) values (v_mov, t.id, v_empresa, 'entrada', v_kg, p_data, left('Ordenha, ' || v_onde, 120), p_curral, p_lote, auth.uid(), v_nome);
  elsif p_destino is null or p_destino not in ('medida', 'descarte') then raise exception 'PEC_VALOR'; end if;
  insert into public.ordenhas (id, empresa, curral, animal, lote, data, turno, litros, destino, movimento, por, por_nome) values (p_id, v_empresa, p_curral, p_animal, p_lote, p_data, p_turno, round(p_litros, 1), p_destino, v_mov, auth.uid(), v_nome);
  perform public.solo_audita('acesso', format('Ordenha de %s litros, %s%s', public.os_num(round(p_litros, 1)), v_onde, case p_destino when 'tanque' then ', para ' || t.nome || case when v_presas is not null then '. Separadas por carência: ' || v_presas else '' end when 'descarte' then ', descartado' else '' end));
end $$;
create function public.pecuaria_ordenha_desfazer(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare o public.ordenhas;
begin
  if public.minha_empresa() is null or not coalesce(public.pecuaria_cuida(), false) then raise exception 'PEC_ACESSO'; end if;
  delete from public.ordenhas where id = p_id and empresa = public.minha_empresa() returning * into o;
  if not found then return; end if;
  delete from public.tonel_movimentos where id = o.movimento;
  perform public.solo_audita('excluiu', format('Ordenha de %s litros, de %s', public.os_num(o.litros), to_char(o.data, 'DD/MM/YYYY')));
end $$;

-- 6. Listas para quem lança
create function public.pecuaria_toneis() returns table (id uuid, nome text, tipo text, capacidade numeric, tem numeric, centro text) language sql stable security definer set search_path = '' as $$
  select t.id, t.nome, t.tipo, t.capacidade, t.entrou - t.saiu, t.centro from public.toneis t where t.empresa = public.minha_empresa() and t.origem = 'manual' and t.tipo in ('leite', 'beneficiamento') and public.plugin_ativo('toneis') and public.pecuaria_ve() order by t.criado_em
$$;
create function public.medicacoes() returns table (id uuid, nome text, unidade text, saldo numeric) language sql stable security definer set search_path = '' as $$
  select i.id, i.nome, i.unidade, i.saldo from public.estoque_itens i where i.empresa = public.minha_empresa() and i.categoria = 'Medicação' and i.ativo and public.plugin_ativo('ordens') and public.pecuaria_ve() order by i.nome
$$;
create function public.pecuaria_destinos() returns table (curral text, lote uuid, nome text) language sql stable security definer set search_path = '' as $$
  select x.curral, x.lote, x.nome from (select l.curral, l.id lote, l.nome || ', ' || (f.data ->> 'name') nome from public.lotes l join public.maps_items f on f.empresa = l.empresa and f.kind = 'farms' and f.id = l.curral and not f.deleted where l.empresa = public.minha_empresa() and l.ativo
    union all select f.id, null, f.data ->> 'name' from public.maps_items f where f.empresa = public.minha_empresa() and f.kind = 'farms' and not f.deleted and f.data ->> 'tipo' = 'curral') x
  where public.plugin_ativo('pecuaria') and (public.usa_toneis() or public.pecuaria_ve()) order by x.nome
$$;

-- 7. Custos do curral: o que o lote comeu ou tomou é dividido por quem estava nele naquele dia
create function public.pecuaria_resumo(p_curral text, p_de date, p_ate date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); r jsonb;
begin
  if v_empresa is null or not coalesce(public.pecuaria_gastos(), false) then raise exception 'PEC_ACESSO'; end if;
  with trato as (select m.id, m.lote, m.curral, m.data, m.quantidade kg, coalesce(m.cabecas, 0) cab, c.valor from public.tonel_movimentos m join public.toneis t on t.id = m.tonel left join public.tonel_custos c on c.movimento = m.id
      where m.empresa = v_empresa and t.tipo = 'beneficiamento' and m.tipo = 'saida' and coalesce(m.curral, t.centro) = p_curral and m.data between p_de and p_ate),
    remedio as (select e.id, e.lote, e.animal, e.data, e.cabecas cab, c.valor from public.animais_eventos e join public.pecuaria_custos c on c.evento = e.id where e.empresa = v_empresa and e.curral = p_curral and e.tipo in ('vacina', 'medicacao') and e.data between p_de and p_ate),
    grupo as (select id, lote, data, cab, valor, kg, true comeu from trato where curral is not null union all select id, lote, data, cab, valor, 0, false from remedio where lote is not null),
    parte as (select g.id, p.animal from grupo g join public.animais_passagens p on p.empresa = v_empresa and p.curral = p_curral and (g.lote is null or p.lote = g.lote) and p.desde <= g.data and (p.ate is null or p.ate > g.data)),
    quantos as (select g.id, g.cab + (select count(*) from parte p where p.id = g.id) n from grupo g),
    cada as (select p.animal, case when g.comeu then g.kg / n.n else 0 end kg, case when g.comeu then g.valor / n.n end racao, case when not g.comeu then g.valor / n.n end remedio from parte p join grupo g on g.id = p.id join quantos n on n.id = g.id
      union all select animal, 0, null, valor from remedio where animal is not null),
    leite as (select o.animal, o.lote, o.litros, o.destino from public.ordenhas o where o.empresa = v_empresa and o.curral = p_curral and o.data between p_de and p_ate)
  select jsonb_build_object(
    'racao', (select coalesce(sum(valor), 0) from trato), 'racao_kg', (select coalesce(sum(kg), 0) from trato), 'sem_preco', (select coalesce(sum(kg), 0) from trato where valor is null),
    'remedio', (select coalesce(sum(valor), 0) from remedio),
    'diesel', (select coalesce(sum(c.valor), 0) from public.tonel_movimentos m join public.toneis t on t.id = m.tonel join public.tonel_custos c on c.movimento = m.id where m.empresa = v_empresa and t.tipo = 'combustivel' and t.centro = p_curral and m.tipo = 'saida' and m.data between p_de and p_ate),
    'vendas', (select coalesce(sum(c.venda), 0) from public.animais_eventos e join public.pecuaria_custos c on c.evento = e.id where e.empresa = v_empresa and e.curral = p_curral and e.tipo = 'baixa' and e.data between p_de and p_ate),
    'tanque', (select coalesce(sum(litros), 0) from leite where destino = 'tanque'), 'descarte', (select coalesce(sum(litros), 0) from leite where destino = 'descarte'),
    'lotes', (select coalesce(jsonb_agg(x), '[]') from (select g.lote, sum(g.kg) kg, sum(g.valor) filter (where g.comeu) racao, sum(g.valor) filter (where not g.comeu) remedio from grupo g group by g.lote) x),
    'animais', (select coalesce(jsonb_agg(x), '[]') from (select y.animal, round(sum(y.kg), 1) kg, round(sum(y.racao), 2) racao, round(sum(y.remedio), 2) remedio, round(sum(y.litros), 1) litros from (select animal, kg, racao, remedio, null::numeric litros from cada union all select animal, 0, null, null, litros from leite where animal is not null) y group by y.animal) x)
  ) into r;
  return r;
end $$;

-- 8. Avisos da manhã
create function public.pecuaria_avisar() returns void language plpgsql security definer set search_path = '' as $$
declare r record; v_hoje date := public.pecuaria_hoje();
begin
  for r in select e.id, e.empresa, e.proxima, e.texto, coalesce('animal ' || a.numero, 'lote ' || l.nome) alvo from public.animais_eventos e join public.plugins g on g.empresa = e.empresa and g.plugin = 'pecuaria' and g.status = 'ativo' left join public.animais a on a.id = e.animal left join public.lotes l on l.id = e.lote
    where e.proxima between v_hoje and v_hoje + 3 and e.avisou_em is null and coalesce(a.situacao = 'ativo', l.ativo) loop
    perform public.avisar_editor(r.empresa, 'Próxima dose: ' || r.alvo, format('O %s tem dose marcada para %s: %s.', r.alvo, to_char(r.proxima, 'DD/MM/YYYY'), r.texto), 'Sistema');
    update public.animais_eventos set avisou_em = now() where id = r.id;
  end loop;
  for r in select a.id, a.empresa, a.numero, a.parto_previsto from public.animais a join public.plugins g on g.empresa = a.empresa and g.plugin = 'pecuaria' and g.status = 'ativo' where a.situacao = 'ativo' and a.prenhe and a.parto_previsto between v_hoje and v_hoje + 7 and a.parto_avisado is distinct from a.parto_previsto loop
    perform public.avisar_editor(r.empresa, 'Parto previsto: animal ' || r.numero, format('O parto do animal %s está previsto para %s.', r.numero, to_char(r.parto_previsto, 'DD/MM/YYYY')), 'Sistema');
    update public.animais set parto_avisado = parto_previsto where id = r.id;
  end loop;
end $$;

-- 9. O que já existia e passa a conhecer a pecuária
drop function public.tonel_mover(uuid, uuid, text, numeric, date, text, uuid, numeric, uuid, text, text, uuid, text);
CREATE FUNCTION public.tonel_mover(p_id uuid, p_tonel uuid, p_tipo text, p_quilos numeric, p_data date, p_observacao text DEFAULT ''::text, p_colheita uuid DEFAULT NULL::uuid, p_preco numeric DEFAULT NULL::numeric, p_maquina uuid DEFAULT NULL::uuid, p_fornecedor text DEFAULT ''::text, p_nota text DEFAULT ''::text, p_armazem uuid DEFAULT NULL::uuid, p_destino text DEFAULT ''::text, p_curral text DEFAULT NULL::text, p_lote uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); t public.toneis; v_nome text; v_frota text := ''; v_destino text := ''; v_cabecas int;
begin
  if v_empresa is null or not public.plugin_ativo('toneis') then raise exception 'TONEL_ACESSO'; end if;
  if exists (select 1 from public.tonel_movimentos where id = p_id) then return; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'TONEL_DATA'; end if;
  if p_quilos is null or not (p_quilos > 0) then raise exception 'TONEL_VALOR'; end if;
  select * into t from public.toneis where id = p_tonel and empresa = v_empresa for update;
  -- o operador só tira, só do que o Editor liberou, e com a data de hoje
  if not coalesce(public.pode_editar(), false) then
    if not found or p_tipo <> 'saida' or not (coalesce(auth.uid() = any(t.liberados), false) or (t.tipo = 'beneficiamento' and p_curral is not null and coalesce(public.pecuaria_lanca(), false))) or p_colheita is not null or not exists (select 1 from public.perfis where id = auth.uid() and funcao in ('OPERADOR', 'TECNICO')) then raise exception 'TONEL_ACESSO'; end if;
    p_data := (now() at time zone 'America/Sao_Paulo')::date;
  end if;
  if t.id is null or t.origem <> 'manual' then raise exception 'TONEL_SUMIU'; end if;
  if p_colheita is not null and not exists (select 1 from public.colheitas where id = p_colheita and empresa = v_empresa) then raise exception 'TONEL_ACESSO'; end if;
  if p_tipo = 'entrada' then
    p_maquina := null; p_armazem := null; p_curral := null; p_lote := null;
    if (p_preco is null and (t.tipo = 'combustivel' or (t.tipo = 'beneficiamento' and public.plugin_ativo('pecuaria')))) or p_preco <= 0 then raise exception 'TONEL_PRECO'; end if;
  else
    p_preco := null; p_fornecedor := ''; p_nota := '';
    if p_maquina is not null then
      select e.nome || case when e.identificacao <> '' then ' (' || e.identificacao || ')' else '' end into v_frota from public.ordens_equipamentos e where e.id = p_maquina and e.empresa = v_empresa and e.classe = 'maquina' and e.ativo;
      if not found then raise exception 'TONEL_FROTA'; end if;
    -- diesel sempre sai para uma frota. Só o Editor lança perda ou acerto, e diz o que foi
    elsif t.tipo = 'combustivel' and public.plugin_ativo('ordens') and (not coalesce(public.pode_editar(), false) or btrim(coalesce(p_observacao, '')) = '') then raise exception 'TONEL_FROTA'; end if;
    if t.tipo in ('leite', 'colheita') then
      if p_armazem is not null then
        select a.nome into v_destino from public.armazens a where a.id = p_armazem and a.empresa = v_empresa and a.ativo;
        if not found then raise exception 'TONEL_ARMAZEM'; end if;
      elsif not coalesce(public.pode_editar(), false) or btrim(coalesce(p_observacao, '')) = '' then raise exception 'TONEL_ARMAZEM'; end if;
    else p_armazem := null; end if;
    if t.tipo <> 'beneficiamento' or not public.plugin_ativo('pecuaria') then p_curral := null; p_lote := null; end if;
    if p_curral is not null then
      v_destino := public.curral_nome(v_empresa, p_curral);
      if v_destino is null then raise exception 'TONEL_DESTINO'; end if;
      if p_lote is not null then
        select left(l.nome || ', ' || v_destino, 80), l.cabecas into v_destino, v_cabecas from public.lotes l where l.id = p_lote and l.empresa = v_empresa and l.curral = p_curral and l.ativo;
        if not found then raise exception 'TONEL_DESTINO'; end if;
      else select coalesce(sum(l.cabecas), 0) into v_cabecas from public.lotes l where l.empresa = v_empresa and l.curral = p_curral and l.ativo; end if;
    elsif t.tipo = 'beneficiamento' then
      v_destino := left(btrim(regexp_replace(coalesce(p_destino, ''), '\s+', ' ', 'g')), 80);
      if v_destino = '' and (not coalesce(public.pode_editar(), false) or btrim(coalesce(p_observacao, '')) = '') then raise exception 'TONEL_DESTINO'; end if;
      -- "curral" e "Curral" são o mesmo lugar
      v_destino := coalesce((select l.nome from public.lugares_da_fazenda() l where lower(l.nome) = lower(v_destino) limit 1), upper(left(v_destino, 1)) || substr(v_destino, 2));
    end if;
  end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, observacao, colheita, maquina, maquina_nome, armazem, destino, curral, lote, cabecas, fornecedor, nota, por, por_nome) values (p_id, p_tonel, v_empresa, p_tipo, round(p_quilos, 1), p_data, left(btrim(coalesce(p_observacao, '')), 120), p_colheita, p_maquina, left(v_frota, 140), p_armazem, left(v_destino, 80), p_curral, p_lote, v_cabecas, left(btrim(coalesce(p_fornecedor, '')), 80), left(btrim(coalesce(p_nota, '')), 40), auth.uid(), v_nome);
  if p_preco is not null then insert into public.tonel_custos (movimento, empresa, preco) values (p_id, v_empresa, p_preco); end if;
  perform public.tonel_custeia(p_tonel);
  perform public.solo_audita('acesso', format('%s de %s %s %s %s%s', case p_tipo when 'entrada' then 'Entrada' else 'Saída' end, public.os_num(round(p_quilos, 1)), public.tonel_medida(t.tipo), case p_tipo when 'entrada' then 'em' else 'de' end, t.nome, case when p_preco is not null then ', a ' || public.reais(p_preco) when v_frota || v_destino <> '' then ', para ' || v_frota || v_destino else '' end));
end $function$;
CREATE OR REPLACE FUNCTION public.lugares_da_fazenda()
 RETURNS TABLE(nome text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select min(x.nome) from (select m.destino nome from public.tonel_movimentos m join public.toneis t on t.id = m.tonel where m.empresa = public.minha_empresa() and t.tipo = 'beneficiamento' and m.destino <> '' and m.curral is null union all select o.local from public.ordens o where o.empresa = public.minha_empresa() and o.local is not null) x
  where public.usa_toneis() group by lower(btrim(x.nome)) order by 1 limit 300
$function$;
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
  if new.tipo not in ('combustivel', 'beneficiamento') then new.minimo := null; end if;
  if new.origem <> 'manual' then new.liberados := null; end if;
  -- só operador desta empresa
  if tg_op = 'INSERT' or new.liberados is distinct from old.liberados then select array_agg(p.id order by p.nome) into new.liberados from public.perfis p where p.id = any(new.liberados) and p.empresa = public.minha_empresa() and p.funcao in ('OPERADOR', 'TECNICO'); end if;
  if tg_op = 'INSERT' then
    new.empresa := public.minha_empresa();
    if (select count(*) from public.toneis where empresa = new.empresa and not oculto) >= 24 and not new.oculto then raise exception 'TONEL_LIMITE'; end if;
    perform public.solo_audita(case when new.oculto then 'excluiu' else 'criou' end, 'Silo ou tonel ' || new.nome);
  elsif new.nome <> old.nome then perform public.solo_audita('alterou', format('Silo ou tonel %s, agora %s', old.nome, new.nome));
  elsif (new.quantidade, new.capacidade, new.tipo, new.origem, new.ref, new.minimo, new.centro) is distinct from (old.quantidade, old.capacidade, old.tipo, old.origem, old.ref, old.minimo, old.centro) then perform public.solo_audita('alterou', 'Silo ou tonel ' || new.nome);
  end if;
  if new.liberados is distinct from (case when tg_op = 'UPDATE' then old.liberados end) then perform public.solo_audita('acesso', format('Saída de %s liberada para %s', new.nome, coalesce((select string_agg(p.nome, ', ' order by p.nome) from public.perfis p where p.id = any(new.liberados)), 'ninguém'))); end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.tonel_confere(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.toneis; v numeric;
begin
  if current_setting('app.devolve', true) = '1' then return; end if;
  select * into t from public.toneis where id = p_id;
  if not found then return; end if;
  v := case when t.origem = 'manual' then t.entrou - t.saiu else (select i.saldo * case lower(i.unidade) when 'l' then 1 when 'kg' then 1 / 0.84 when 't' then 1000 / 0.84 end from public.estoque_itens i where i.id::text = t.ref and i.empresa = t.empresa) end;
  if t.tipo not in ('combustivel', 'beneficiamento') or t.minimo is null or v is null or (t.origem = 'manual' and t.entrou = 0) or v > t.minimo then
    if t.avisou_em is not null then update public.toneis set avisou_em = null where id = p_id; end if;
  elsif t.avisou_em is null then
    update public.toneis set avisou_em = now() where id = p_id;
    if t.tipo = 'beneficiamento' then perform public.avisar_adm(t.empresa, 'Ração acabando: ' || t.nome, format('O %s está com %s kg. O limite é de %s kg. É hora de repor a ração.', t.nome, public.os_num(round(v)), public.os_num(t.minimo)), 'urgente', null); return; end if;
    perform public.avisar_adm(t.empresa, 'Diesel baixo: ' || t.nome, format('O %s está com %s litros. O limite é de %s litros. É hora de comprar diesel.', t.nome, public.os_num(round(v)), public.os_num(t.minimo)), 'urgente', null);
  end if;
end $function$;
CREATE OR REPLACE FUNCTION public.maps_items_audita()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  else v_alvo := case new.kind when 'farms' then case when base ->> 'tipo' = 'curral' then 'Curral ' else 'Fazenda ' end when 'seasons' then 'Safra ' when 'places' then 'Local ' else 'Cultura ' end || coalesce(base ->> 'name', '');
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
end $function$;
CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas'] loop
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
CREATE OR REPLACE FUNCTION public.devolver_gestao(p_id bigint)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.copias_gestao; t text; n int := 0; m int;
begin
  select * into c from public.copias_gestao where id = p_id;
  if not found then raise exception 'COPIA'; end if;
  perform set_config('app.devolve', '1', true);
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas'] loop
    -- quem registrou pode já ter saído do sistema
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, case when x ? ''por'' and not exists (select 1 from auth.users w where w.id = (x ->> ''por'')::uuid) then x || ''{"por":null}'' else x end)).* from jsonb_array_elements($1) x on conflict do nothing', t) using c.dados -> t;
    get diagnostics m = row_count; n := n + m;
  end loop;
  return n;
end $function$;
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
  begin perform public.pecuaria_avisar(); exception when others then raise warning 'avisos da pecuária: %', sqlerrm; end;
  -- telefone e e-mail de quem pediu só servem para devolver o acesso
  delete from public.recuperacoes where coalesce(respondido_em, em) < now() - interval '30 days';
end $function$;
CREATE OR REPLACE FUNCTION public.limpar_exclusoes()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        update public.tonel_movimentos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.animais_eventos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.ordenhas set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.solo_laudos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.tvs set ligada_por = 'Usuário excluído' where empresa = p.empresa and ligada_por = p.nome;
      end if;
      update public.auditoria_selos s set hash = c.hash, nota = 'Selo refeito em ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || ': o nome de uma pessoa saiu por exclusão de dados. O restante não mudou.'
        from public.auditoria_selos b, lateral public.auditoria_resumida(b.empresa, b.de, b.ate) c
        where b.codigo = s.codigo and s.codigo = any (v_validos) and c.hash <> s.hash;
      delete from auth.users where id = p.id;
    exception when others then raise warning 'exclusão do perfil %: %', p.id, sqlerrm; end;
  end loop;
end $function$;
revoke execute on function public.curral_nome(text, text), public.lotes_registro(), public.lotes_mudou(), public.animais_registro(), public.animais_anda(), public.pecuaria_equipe_registro(), public.pecuaria_foto_dono(), public.pecuaria_carencia(uuid), public.pecuaria_avisar(), public.pecuaria_ve(), public.pecuaria_lanca(), public.pecuaria_cuida(), public.pecuaria_gastos(), public.pecuaria_hoje(), public.pecuaria_evento(uuid, jsonb), public.pecuaria_desfazer(uuid), public.pecuaria_ordenha(uuid, text, uuid, uuid, date, text, numeric, text, uuid, boolean), public.pecuaria_ordenha_desfazer(uuid), public.pecuaria_toneis(), public.medicacoes(), public.pecuaria_destinos(), public.pecuaria_resumo(text, date, date), public.tonel_mover(uuid, uuid, text, numeric, date, text, uuid, numeric, uuid, text, text, uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.pecuaria_ve(), public.pecuaria_lanca(), public.pecuaria_cuida(), public.pecuaria_gastos(), public.pecuaria_hoje(), public.pecuaria_evento(uuid, jsonb), public.pecuaria_desfazer(uuid), public.pecuaria_ordenha(uuid, text, uuid, uuid, date, text, numeric, text, uuid, boolean), public.pecuaria_ordenha_desfazer(uuid), public.pecuaria_toneis(), public.medicacoes(), public.pecuaria_destinos(), public.pecuaria_resumo(text, date, date), public.tonel_mover(uuid, uuid, text, numeric, date, text, uuid, numeric, uuid, text, text, uuid, text, text, uuid) to authenticated;
alter publication supabase_realtime add table public.animais, public.lotes;
commit;
