-- A cópia que o cliente leva no pen drive, e a volta dela.
-- O servidor entrega em partes e anota a impressão digital de cada uma: arquivo mexido não entra. A volta só acrescenta o que falta.
create table if not exists public.backups (id uuid primary key default gen_random_uuid(), empresa text not null, empresa_nome text not null, por uuid, por_nome text not null, feito_em timestamptz not null default now(), pronto_em timestamptz, partes jsonb not null default '{}', arquivos jsonb not null default '[]', linhas int not null default 0);
create index if not exists backups_empresa on public.backups (empresa, pronto_em desc);
create table if not exists public.restauracoes (id uuid primary key default gen_random_uuid(), backup uuid, empresa text not null references public.empresas (codigo) on delete cascade, por_nome text not null, em timestamptz not null default now(), aplicada_em timestamptz, resultado jsonb, nota text not null default '');
create table if not exists public.restauracoes_partes (restauracao uuid not null references public.restauracoes (id) on delete cascade, nome text not null, dados jsonb not null, primary key (restauracao, nome));
alter table public.backups enable row level security; alter table public.restauracoes enable row level security; alter table public.restauracoes_partes enable row level security;
revoke all on public.backups, public.restauracoes, public.restauracoes_partes from anon, authenticated;
alter table public.empresas add column if not exists backup_lembrado_em timestamptz;

/* o que vai na cópia, na ordem em que volta, e de quem cada coisa é filha. O contrato, as notas do suporte e as senhas não vão */
create or replace function public.backup_tabelas() returns table (ordem int, tabela text, dono text, coluna text) language sql immutable set search_path to '' as $$
  select row_number() over ()::int, t, nullif(d, ''), nullif(c, '') from (values
    ('maps_items','',''),('maps_plugin_items','',''),('empresas_logo','',''),('horarios','',''),
    ('ordens_funcionarios','',''),('ordens_salarios','ordens_funcionarios','funcionario'),('ordens_equipamentos','',''),('estoque_itens','',''),
    ('ordens','',''),('ordens_custos','ordens','ordem'),('ordens_dias','ordens','ordem'),('ordens_produtos','ordens','ordem'),('mudas','ordens','ordem'),('estoque_movimentos','estoque_itens','item'),
    ('solo_laudos','',''),('solo_amostras','solo_laudos','laudo'),('solo_tratos','',''),
    ('servicos','',''),('servicos_pintura','servicos','servico'),('servicos_ruas','servicos','servico'),('servicos_tempos','servicos','servico'),('pinturas_originais','servicos','servico'),('falhas','',''),('falhas_linhas','servicos','servico'),('servicos_horas','servicos','servico'),
    ('colheitas','',''),('lotes','',''),('animais','',''),('animais_passagens','animais','animal'),('animais_eventos','animais','animal'),('pecuaria_custos','animais_eventos','evento'),('pecuaria_giros','',''),('pecuaria_fotos','animais','dono'),
    ('armazens','',''),('armazens_fichas','armazens','armazem'),('toneis','',''),('tonel_movimentos','toneis','tonel'),('tonel_custos','tonel_movimentos','movimento'),('tonel_precos','toneis','tonel'),('tonel_vendas','tonel_movimentos','movimento'),('ordenhas','',''),
    ('rotinas','',''),('rotinas_feitas','rotinas','rotina'),('ocorrencias','',''),('contas','',''),('anotacoes','','')) v (t, d, c)
$$;
revoke all on function public.backup_tabelas() from public, anon, authenticated;

create or replace function public.backup_filtro(p_tabela text) returns text language sql immutable set search_path to '' as $$
  select case p_tabela when 'ordens_produtos' then 'exists (select 1 from public.ordens o where o.id = x.ordem and o.empresa = $1)' else 'x.empresa = $1' end || case p_tabela when 'anotacoes' then ' and x.guardada_em is not null' when 'maps_items' then ' and not x.deleted' when 'maps_plugin_items' then ' and not x.deleted' else '' end
$$;
revoke all on function public.backup_filtro(text) from public, anon, authenticated;

/* a chefia e o Escritório levam a cópia da própria fazenda; o Desenvolvedor, a de qualquer cliente */
create or replace function public.backup_de(p_empresa text) returns text language plpgsql stable security definer set search_path to '' as $$
declare u public.perfis;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.sou_dev() and p_empresa is not null and p_empresa <> 'syncronag' and exists (select 1 from public.empresas where codigo = p_empresa) then return p_empresa; end if;
  if public.minha_empresa() is null or u.papel not in ('ADM', 'EDITOR') or (p_empresa is not null and p_empresa <> u.empresa) then raise exception 'BACKUP_ACESSO'; end if;
  return u.empresa;
end $$;
revoke all on function public.backup_de(text) from public, anon, authenticated;

create or replace function public.backup_abrir(p_empresa text default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_emp text := public.backup_de(p_empresa); v_id uuid; u text;
begin
  select nome into u from public.perfis where id = auth.uid();
  delete from public.backups where empresa = v_emp and pronto_em is null and feito_em < now() - interval '1 day';
  if (select count(*) from public.backups where empresa = v_emp and feito_em > now() - interval '1 day') >= 20 then raise exception 'BACKUP_LIMITE'; end if;
  insert into public.backups (empresa, empresa_nome, por, por_nome) select v_emp, e.nome, auth.uid(), u from public.empresas e where e.codigo = v_emp returning id into v_id;
  return jsonb_build_object('id', v_id, 'empresa', v_emp, 'nome', (select nome from public.empresas where codigo = v_emp), 'tabelas', (select jsonb_agg(tabela order by ordem) from public.backup_tabelas()));
end $$;

create or replace function public.backup_parte(p_backup uuid, p_tabela text, p_pagina int default 0) returns text language plpgsql security definer set search_path to '' set statement_timeout to '60s' as $$
declare b public.backups; v text; n int; v_de text;
begin
  select * into b from public.backups where id = p_backup and por = auth.uid() and pronto_em is null;
  if not found or public.backup_de(b.empresa) <> b.empresa or not exists (select 1 from public.backup_tabelas() where tabela = p_tabela) or p_pagina not between 0 and 5000 then raise exception 'BACKUP_ACESSO'; end if;
  v_de := public.backup_filtro(p_tabela);
  -- pintura e foto são pesadas: menos linhas por parte
  execute format('select jsonb_agg(j)::text, count(*) from (select to_jsonb(x) j from public.%I x where %s order by (select string_agg(value, ''|'' order by key) from jsonb_each_text(to_jsonb(x)) where key in (''id'', ''kind'', ''ordem'', ''item'', ''servico'', ''por'', ''dia'', ''funcionario'', ''folha'', ''linha'', ''evento'', ''dono'', ''armazem'', ''tonel'', ''movimento'', ''rotina'', ''fazenda'')) limit $2 offset $2 * $3) y', p_tabela, v_de)
    into v, n using b.empresa, case when p_tabela in ('servicos_pintura', 'pinturas_originais', 'pecuaria_fotos') then 40 else 1000 end, p_pagina;
  if coalesce(n, 0) = 0 then return null; end if;
  update public.backups set linhas = linhas + case when partes ? (p_tabela || '-' || p_pagina) then 0 else n end, partes = partes || jsonb_build_object(p_tabela || '-' || p_pagina, encode(extensions.digest(convert_to(v, 'UTF8'), 'sha256'), 'hex')) where id = b.id;
  return v;
end $$;

create or replace function public.backup_fechar(p_backup uuid) returns jsonb language plpgsql security definer set search_path to '' set statement_timeout to '60s' as $$
declare b public.backups; v jsonb; t record; n int; v_total int := 0;
begin
  select * into b from public.backups where id = p_backup and por = auth.uid() and pronto_em is null for update;
  if not found or public.backup_de(b.empresa) <> b.empresa then raise exception 'BACKUP_ACESSO'; end if;
  -- alguém lançou alguma coisa enquanto a cópia saía: o aplicativo refaz, para nada faltar
  for t in select tabela from public.backup_tabelas() loop execute 'select count(*) from public.' || quote_ident(t.tabela) || ' x where ' || public.backup_filtro(t.tabela) into n using b.empresa; v_total := v_total + n; end loop;
  if v_total <> b.linhas then delete from public.backups where id = b.id; return null; end if;
  select coalesce(jsonb_agg(x), '[]') into v from (
    select jsonb_build_object('tipo', 'laudo', 'id', l.id, 'nome', l.arquivo, 'hash', encode(extensions.digest(a.pdf, 'sha256'), 'hex')) x from public.solo_arquivos a join public.solo_laudos l on l.id = a.laudo where l.empresa = b.empresa
    union all
    select jsonb_build_object('tipo', f.tipo, 'id', f.id, 'nome', f.nome, 'anotacao', f.anotacao, 'ordem', f.ordem, 'paginas', f.paginas, 'hash', encode(extensions.digest(convert_to(f.dados, 'UTF8'), 'sha256'), 'hex')) from public.anotacoes_arquivos f join public.anotacoes n on n.id = f.anotacao where f.empresa = b.empresa and n.guardada_em is not null) y;
  update public.backups set arquivos = v, pronto_em = now() where id = b.id returning * into b;
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) select b.empresa, p.id, p.nome, p.papel, 'acesso', 'Baixou a cópia completa da fazenda' from public.perfis p where p.id = auth.uid();
  return jsonb_build_object('id', b.id, 'empresa', b.empresa, 'nome', b.empresa_nome, 'feito_em', b.pronto_em, 'por', b.por_nome, 'linhas', b.linhas, 'partes', b.partes, 'arquivos', b.arquivos);
end $$;
/* os PDFs e as fotos da cópia, um por um, na mesma forma em que voltam */
create or replace function public.backup_arquivo(p_backup uuid, p_id uuid) returns text language plpgsql security definer set search_path to '' as $$
declare b public.backups; v text;
begin
  select * into b from public.backups where id = p_backup and por = auth.uid() and pronto_em > now() - interval '1 day';
  if not found or public.backup_de(b.empresa) <> b.empresa or not exists (select 1 from jsonb_array_elements(b.arquivos) x where x ->> 'id' = p_id::text) then raise exception 'BACKUP_ACESSO'; end if;
  select translate(encode(a.pdf, 'base64'), E'\n', '') into v from public.solo_arquivos a join public.solo_laudos l on l.id = a.laudo where a.laudo = p_id and l.empresa = b.empresa;
  if v is null then select dados into v from public.anotacoes_arquivos where id = p_id and empresa = b.empresa; end if;
  return v;
end $$;
create or replace function public.backup_ultimo() returns timestamptz language sql stable security definer set search_path to '' as $$ select max(pronto_em) from public.backups where empresa = public.minha_empresa() and coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) $$;

/* a volta: só o Desenvolvedor. Primeiro recebe as partes e confere cada uma */
create or replace function public.restaurar_abrir(p_backup uuid, p_empresa text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare b public.backups; v_id uuid; u public.perfis := public.do_suporte();
begin
  if not public.sou_dev() or p_empresa = 'syncronag' or not exists (select 1 from public.empresas where codigo = p_empresa and not excluida) then raise exception 'SUPORTE_ACESSO'; end if;
  select * into b from public.backups where id = p_backup and pronto_em is not null;
  if not found then raise exception 'BACKUP_DESCONHECIDO'; end if;
  if b.empresa <> p_empresa and exists (select 1 from public.empresas where codigo = b.empresa) then raise exception 'BACKUP_OUTRA|%', b.empresa_nome; end if;
  delete from public.restauracoes where aplicada_em is null and em < now() - interval '1 day';
  insert into public.restauracoes (backup, empresa, por_nome) values (b.id, p_empresa, u.nome) returning id into v_id;
  return jsonb_build_object('id', v_id, 'partes', b.partes, 'arquivos', b.arquivos, 'de', b.empresa_nome, 'feito_em', b.pronto_em);
end $$;
create or replace function public.restaurar_parte(p_restauracao uuid, p_nome text, p_dados text) returns void language plpgsql security definer set search_path to '' set statement_timeout to '60s' as $$
declare r public.restauracoes; v_hash text;
begin
  if not public.sou_dev() then raise exception 'SUPORTE_ACESSO'; end if;
  select * into r from public.restauracoes where id = p_restauracao and aplicada_em is null; if not found then raise exception 'SUPORTE_ACESSO'; end if;
  select partes ->> p_nome into v_hash from public.backups where id = r.backup;
  if v_hash is null or v_hash <> encode(extensions.digest(convert_to(p_dados, 'UTF8'), 'sha256'), 'hex') then raise exception 'BACKUP_MEXIDO|%', p_nome; end if;
  insert into public.restauracoes_partes values (r.id, p_nome, p_dados::jsonb) on conflict (restauracao, nome) do update set dados = excluded.dados;
end $$;

/* põe de volta o que não existe mais. O que existe fica como está, e nada dele muda: nem o saldo, nem a pintura */
create or replace function public.restaurar_aplicar(p_restauracao uuid, p_ensaio boolean default true) returns jsonb language plpgsql security definer set search_path to '' set statement_timeout to '180s' set lock_timeout to '4s' as $$
declare r public.restauracoes; t record; f record; v_cols text; v_sel text; v_onde text; v_linhas jsonb; v_out jsonb := '{}'; n int; v_total int; u public.perfis := public.do_suporte(); v_pk text; v_nulo boolean;
begin
  if not public.sou_dev() then raise exception 'SUPORTE_ACESSO'; end if;
  select * into r from public.restauracoes where id = p_restauracao and aplicada_em is null for update; if not found then raise exception 'SUPORTE_ACESSO'; end if;
  if (select count(*) from public.restauracoes_partes where restauracao = r.id) <> (select count(*) from public.backups b, jsonb_object_keys(b.partes) where b.id = r.backup) then raise exception 'BACKUP_INCOMPLETO'; end if;
  -- alguém trabalhando nesta fazenda: espera terminar
  if exists (select 1 from public.servicos where empresa = r.empresa and status = 'andando' and not coalesce(bracal, false) and mudou_em > now() - interval '15 minutes') then raise exception 'BACKUP_TRATOR'; end if;
  begin
    -- as travas e os avisos do dia a dia não valem para o que já aconteceu. As outras fazendas só esperam uns instantes
    for t in select tabela from public.backup_tabelas() order by ordem loop execute format('alter table public.%I disable trigger user', t.tabela); end loop;
    create temporary table if not exists volta_ja (tabela text, id text) on commit drop; truncate volta_ja;
    for t in select * from public.backup_tabelas() order by ordem loop
      select jsonb_agg(l) into v_linhas from public.restauracoes_partes p, jsonb_array_elements(p.dados) l where p.restauracao = r.id and p.nome ~ ('^' || t.tabela || '-\d+$');
      continue when v_linhas is null;
      v_total := jsonb_array_length(v_linhas);
      -- só as colunas que estão no arquivo e ainda existem: cópia antiga entra em sistema novo
      select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position), string_agg(case
          when c.column_name = 'empresa' then quote_literal(r.empresa)
          when t.tabela in ('maps_items', 'maps_plugin_items') and c.column_name = 'updated_at' then 'now()'
          when t.tabela = 'servicos' and c.column_name = 'status' then 'case x.status when ''andando'' then ''parado'' else x.status end'
          when fk.alvo is not null and c.is_nullable = 'YES' then format('(select z.id from %s z where z.id = x.%I)', fk.alvo, c.column_name)
          else format('x.%I', c.column_name) end, ', ' order by c.ordinal_position)
        into v_cols, v_sel from information_schema.columns c
        left join lateral (select k.confrelid::regclass::text alvo from pg_catalog.pg_constraint k join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1] where k.contype = 'f' and k.conrelid = ('public.' || t.tabela)::regclass and a.attname = c.column_name and cardinality(k.conkey) = 1 and k.confrelid <> k.conrelid and c.column_name <> 'empresa' and exists (select 1 from pg_catalog.pg_attribute b where b.attrelid = k.confrelid and b.attname = 'id') limit 1) fk on true
        where c.table_schema = 'public' and c.table_name = t.tabela and c.is_generated = 'NEVER' and (v_linhas -> 0) ? c.column_name;
      v_onde := 'true';
      -- o dono já estava aqui: o que é dele não muda. Sem dono, não volta
      if t.dono is not null then v_onde := format('(x.%1$I is null or (exists (select 1 from public.%2$I d where d.%3$I = x.%1$I and %4$s) and not exists (select 1 from volta_ja j where j.tabela = %5$L and j.id = x.%1$I::text)))', t.coluna, t.dono, 'id', format('d.empresa = %L', r.empresa), t.dono); end if;
      for f in select a.attname, k.confrelid::regclass::text alvo from pg_catalog.pg_constraint k join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1] where k.contype = 'f' and k.conrelid = ('public.' || t.tabela)::regclass and cardinality(k.conkey) = 1 and a.attname <> 'empresa' and a.attnotnull and a.attname is distinct from t.coluna loop
        v_onde := v_onde || format(' and exists (select 1 from %s z where z.id = x.%I)', f.alvo, f.attname);
      end loop;
      -- quem já existia antes da volta, para não mexer no que é dele
      if exists (select 1 from public.backup_tabelas() z where z.dono = t.tabela) then execute format('insert into volta_ja select %L, d.id::text from public.%I d where d.empresa = %L', t.tabela, t.tabela, r.empresa); end if;
      execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1) x where %s on conflict %s', t.tabela, v_cols, v_sel, t.tabela, v_onde,
        case when t.tabela in ('maps_items', 'maps_plugin_items') then format('(empresa, kind, id) do update set data = excluded.data, deleted = false, updated_at = now() where %I.deleted', t.tabela) else 'do nothing' end) using v_linhas;
      get diagnostics n = row_count;
      v_out := v_out || jsonb_build_object(t.tabela, jsonb_build_object('arquivo', v_total, 'voltou', n));
    end loop;
    -- o serviço que voltou deixa de constar como apagado, senão o celular não o mostraria
    delete from public.servicos_apagados a using public.servicos s where a.id = s.id and a.empresa = r.empresa and s.empresa = r.empresa;
    for t in select tabela from public.backup_tabelas() order by ordem loop execute format('alter table public.%I enable trigger user', t.tabela); end loop;
    if p_ensaio then raise exception 'ENSAIO' using errcode = 'P0777'; end if;
  exception when sqlstate 'P0777' then return jsonb_build_object('ensaio', true, 'tabelas', v_out);
  end;
  update public.restauracoes set aplicada_em = now(), resultado = v_out where id = r.id;
  delete from public.restauracoes_partes where restauracao = r.id;
  perform public.suporte_audita(u, 'Restaurou a cópia completa de ' || public.empresa_nome(r.empresa));
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) values (r.empresa, u.id, u.nome, u.papel, 'acesso', 'O suporte restaurou a cópia completa da fazenda');
  perform public.avisar_adm(r.empresa, 'Cópia da fazenda restaurada', 'O suporte trouxe de volta o que faltava, a partir do arquivo de cópia. O que já estava aqui não mudou.', 'geral', 'Syncronag Maps');
  return jsonb_build_object('ensaio', false, 'tabelas', v_out);
end $$;
/* os PDFs e as fotos voltam depois dos dados, um por um, também conferidos */
create or replace function public.restaurar_arquivo(p_restauracao uuid, p_id uuid, p_dados text) returns boolean language plpgsql security definer set search_path to '' as $$
declare r public.restauracoes; a jsonb; v_hash text; n int;
begin
  if not public.sou_dev() then raise exception 'SUPORTE_ACESSO'; end if;
  select * into r from public.restauracoes where id = p_restauracao and aplicada_em is not null and em > now() - interval '1 day'; if not found then raise exception 'SUPORTE_ACESSO'; end if;
  select x into a from public.backups b, jsonb_array_elements(b.arquivos) x where b.id = r.backup and x ->> 'id' = p_id::text;
  if a is null then raise exception 'BACKUP_MEXIDO|arquivo'; end if;
  v_hash := case when a ->> 'tipo' = 'laudo' then encode(extensions.digest(decode(p_dados, 'base64'), 'sha256'), 'hex') else encode(extensions.digest(convert_to(p_dados, 'UTF8'), 'sha256'), 'hex') end;
  if v_hash <> a ->> 'hash' then raise exception 'BACKUP_MEXIDO|%', a ->> 'nome'; end if;
  if a ->> 'tipo' = 'laudo' then
    insert into public.solo_arquivos (laudo, pdf) select l.id, decode(p_dados, 'base64') from public.solo_laudos l where l.id = p_id and l.empresa = r.empresa on conflict do nothing;
  else
    insert into public.anotacoes_arquivos (id, anotacao, empresa, tipo, ordem, nome, paginas, dados) select p_id, n.id, r.empresa, a ->> 'tipo', (a ->> 'ordem')::int, a ->> 'nome', (a ->> 'paginas')::int, p_dados from public.anotacoes n where n.id = (a ->> 'anotacao')::uuid and n.empresa = r.empresa and (a ->> 'tipo' = 'pdf' or n.guardada_em > now() - interval '6 months') on conflict do nothing;
  end if;
  get diagnostics n = row_count; return n > 0;
end $$;
revoke all on function public.backup_abrir(text), public.backup_parte(uuid, text, int), public.backup_fechar(uuid), public.backup_ultimo(), public.backup_arquivo(uuid, uuid), public.restaurar_abrir(uuid, text), public.restaurar_parte(uuid, text, text), public.restaurar_aplicar(uuid, boolean), public.restaurar_arquivo(uuid, uuid, text) from public, anon;
grant execute on function public.backup_abrir(text), public.backup_parte(uuid, text, int), public.backup_fechar(uuid), public.backup_ultimo(), public.backup_arquivo(uuid, uuid), public.restaurar_abrir(uuid, text), public.restaurar_parte(uuid, text, text), public.restaurar_aplicar(uuid, boolean), public.restaurar_arquivo(uuid, uuid, text) to authenticated;

/* um ano sem guardar cópia: lembra a chefia e o Escritório, no máximo uma vez por mês */
create or replace function public.backup_lembrar() returns void language plpgsql security definer set search_path to '' as $$
declare e record;
begin
  for e in select x.codigo, x.nome, (select max(b.pronto_em) from public.backups b where b.empresa = x.codigo) ultimo from public.empresas x where x.codigo <> 'syncronag' and x.ativa and not x.excluida and coalesce((select max(b.pronto_em) from public.backups b where b.empresa = x.codigo), x.criada_em) < now() - interval '1 year' and (x.backup_lembrado_em is null or x.backup_lembrado_em < now() - interval '30 days') loop
    update public.empresas set backup_lembrado_em = now() where codigo = e.codigo;
    perform public.avisar_editor(e.codigo, 'Guarde uma cópia da fazenda', 'Faz mais de um ano da última cópia, ou nenhuma foi feita. No computador, abra Arquivo e toque em Guardar cópia completa. Leva talhões, ordens, estoque e laudos em um arquivo só, para o pen drive.', 'Syncronag Maps');
    perform public.avisar_adm(e.codigo, 'Guarde uma cópia da fazenda', 'Faz mais de um ano da última cópia, ou nenhuma foi feita. No computador, abra Arquivo e toque em Guardar cópia completa.', 'geral', 'Syncronag Maps');
  end loop;
end $$;

-- foto guardada pelo Escritório fica 6 meses. O texto e o PDF continuam para sempre
alter table public.anotacoes add column if not exists fotos_aviso_em timestamptz;
alter table public.anotacoes add column if not exists fotos_sairam_em timestamptz;
create or replace function public.fotos_vencer() returns void language plpgsql security definer set search_path to '' as $$
declare a record;
begin
  -- só sai quem foi avisado há pelo menos 14 dias: se a rotina parar, a foto espera
  for a in select n.id from public.anotacoes n where n.guardada_em < now() - interval '6 months' and n.fotos_aviso_em < now() - interval '14 days' and exists (select 1 from public.anotacoes_arquivos f where f.anotacao = n.id and f.tipo = 'foto') loop
    delete from public.anotacoes_arquivos where anotacao = a.id and tipo = 'foto'; update public.anotacoes set fotos_sairam_em = now() where id = a.id;
  end loop;
  for a in update public.anotacoes n set fotos_aviso_em = now() where n.guardada_em < now() - interval '6 months' + interval '15 days' and n.fotos_aviso_em is null and exists (select 1 from public.anotacoes_arquivos f where f.anotacao = n.id and f.tipo = 'foto') returning n.empresa, n.campo, n.por_nome, n.guardada_em, (select count(*) from public.anotacoes_arquivos f where f.anotacao = n.id and f.tipo = 'foto') fotos loop
    perform public.avisar_editor(a.empresa, 'Fotos de anotação perto do prazo', format('%s de %s, no %s, %s em %s. O texto e o PDF continuam. Para ficar com as fotos, abra Anotações e baixe, ou guarde a cópia completa da fazenda.', case a.fotos when 1 then 'A foto' else format('As %s fotos', a.fotos) end, a.por_nome, lower(coalesce(public.solo_talhao(a.empresa, a.campo), 'talhão')), case a.fotos when 1 then 'sai' else 'saem' end, to_char(greatest(a.guardada_em + interval '6 months', now() + interval '14 days') at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')), 'Syncronag Maps');
  end loop;
end $$;
revoke all on function public.backup_lembrar(), public.fotos_vencer() from public, anon, authenticated;

/* a pessoa excluída sai também do registro de quem fez a cópia */
create or replace function public.backups_sem_nome() returns trigger language plpgsql security definer set search_path to '' as $$ begin update public.backups set por = null, por_nome = 'Usuário excluído' where por = old.id; return old; end $$;
revoke all on function public.backups_sem_nome() from public, anon, authenticated;
drop trigger if exists backups_sem_nome on public.perfis;
create trigger backups_sem_nome before delete on public.perfis for each row execute function public.backups_sem_nome();
