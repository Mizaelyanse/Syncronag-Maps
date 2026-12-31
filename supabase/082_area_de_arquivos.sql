-- PDFs e fotos saem do banco e vão para a área de arquivos, que é maior e custa menos.
-- Na coluna antiga fica um aviso pequeno, para a versão velha do aplicativo dizer "Atualize" em vez de dar erro. O que já está no banco continua lá.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('arquivos', 'arquivos', false, 6291456, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']) on conflict (id) do nothing;
alter table public.solo_arquivos add column if not exists caminho text unique;
alter table public.anotacoes_arquivos add column if not exists caminho text unique;
alter table public.clientes_arquivos add column if not exists caminho text unique;

create or replace function public.arquivo_aviso(p_tipo text) returns text language sql immutable set search_path to '' as $$ select case p_tipo when 'foto' then 'data:image/jpeg;base64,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' else 'data:application/pdf;base64,JVBERi0xLjQKMSAwIG9iago8PC9UeXBlL0NhdGFsb2cvUGFnZXMgMiAwIFI+PgplbmRvYmoKMiAwIG9iago8PC9UeXBlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PgplbmRvYmoKMyAwIG9iago8PC9UeXBlL1BhZ2UvUGFyZW50IDIgMCBSL01lZGlhQm94WzAgMCA1OTUgODQyXS9Db250ZW50cyA0IDAgUi9SZXNvdXJjZXM8PC9Gb250PDwvRjEgNSAwIFI+Pj4+Pj4KZW5kb2JqCjQgMCBvYmoKPDwvTGVuZ3RoIDc3Pj4Kc3RyZWFtCkJUIC9GMSAyMiBUZiA3MCA3NDAgVGQgKEF0dWFsaXplIG8gYXBsaWNhdGl2byBwYXJhIHZlciBlc3RlIGRvY3VtZW50by4pIFRqIEVUCmVuZHN0cmVhbQplbmRvYmoKNSAwIG9iago8PC9UeXBlL0ZvbnQvU3VidHlwZS9UeXBlMS9CYXNlRm9udC9IZWx2ZXRpY2E+PgplbmRvYmoKeHJlZgowIDYKMDAwMDAwMDAwMCA2NTUzNSBmIAowMDAwMDAwMDA5IDAwMDAwIG4gCjAwMDAwMDAwNTQgMDAwMDAgbiAKMDAwMDAwMDEwNSAwMDAwMCBuIAowMDAwMDAwMjE3IDAwMDAwIG4gCjAwMDAwMDAzNDIgMDAwMDAgbiAKdHJhaWxlcgo8PC9TaXplIDYvUm9vdCAxIDAgUj4+CnN0YXJ0eHJlZgo0MDUKJSVFT0Y=' end $$;
/* quanto a empresa ocupa em PDFs e fotos, nos dois lugares */
create or replace function public.espaco_de(p_empresa text) returns bigint language sql stable security definer set search_path to '' as $$
  select coalesce((select sum((o.metadata ->> 'size')::bigint) from storage.objects o where o.bucket_id = 'arquivos' and o.path_tokens[2] = p_empresa), 0)::bigint
    + coalesce((select sum(octet_length(a.pdf)) from public.solo_arquivos a join public.solo_laudos l on l.id = a.laudo where l.empresa = p_empresa), 0)::bigint
    + coalesce((select sum(length(dados)) from public.anotacoes_arquivos where empresa = p_empresa), 0)::bigint + coalesce((select sum(length(dados)) from public.clientes_arquivos where empresa = p_empresa), 0)::bigint
$$;
create or replace function public.cliente_espaco(p_empresa text) returns bigint language plpgsql stable security definer set search_path to '' as $$ begin if public.meu_papel() is distinct from 'SUPORTE' then raise exception 'SUPORTE_ACESSO'; end if; return public.espaco_de(p_empresa); end $$;

/* laudo/<empresa>/<id>.pdf, nota/<empresa>/<id>.jpg, cliente/<empresa>/<id>.pdf. Quem põe: as mesmas pessoas que já podiam mandar o arquivo */
create or replace function public.arquivo_poe(p_nome text) returns boolean language plpgsql stable security definer set search_path to '' as $$
declare t text[] := string_to_array(p_nome, '/'); u public.perfis; v_emp text := public.minha_empresa();
begin
  if p_nome !~ '^(laudo|nota|cliente)/[a-z0-9-]{1,80}/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$' then return false; end if;
  select * into u from public.perfis where id = auth.uid();
  if public.sou_dev() and t[1] in ('laudo', 'nota') then return exists (select 1 from public.restauracoes where empresa = t[2] and aplicada_em is not null and em > now() - interval '1 day'); end if;
  if t[1] = 'cliente' then return coalesce(public.meu_papel() = 'SUPORTE', false) and exists (select 1 from public.empresas where codigo = t[2]); end if;
  if v_emp is null or t[2] <> v_emp or public.consulta_desde() is not null and t[1] = 'laudo' then return false; end if;
  if t[1] = 'laudo' and not public.cuida_do_solo() or t[1] = 'nota' and u.funcao <> 'VISITANTE' then return false; end if;
  if (select count(*) from storage.objects where bucket_id = 'arquivos' and owner_id = auth.uid()::text and created_at > now() - interval '1 day') >= 500 then return false; end if;
  return public.espaco_de(v_emp) < 5368709120;
end $$;
create or replace function public.arquivo_ve(p_nome text) returns boolean language plpgsql stable security definer set search_path to '' as $$
declare t text[] := string_to_array(p_nome, '/');
begin
  if t[1] = 'laudo' and coalesce(public.cuida_do_solo(), false) and t[2] = public.minha_empresa() then return exists (select 1 from public.solo_arquivos where caminho = p_nome); end if;
  if t[1] = 'nota' and exists (select 1 from public.anotacoes_arquivos f join public.anotacoes a on a.id = f.anotacao where f.caminho = p_nome and public.anotacao_ve(a.empresa, a.por, a.guardada_em)) then return true; end if;
  if t[1] = 'cliente' then return exists (select 1 from public.clientes_arquivos where caminho = p_nome and (public.vejo_valores() or (tipo = 'atendimento' and coalesce(public.meu_papel() = 'SUPORTE', false)))); end if;
  -- o Desenvolvedor só abre o que é do cliente pela cópia completa, que fica na auditoria
  return public.sou_dev() and exists (select 1 from public.backups b where b.por = auth.uid() and b.empresa = t[2] and b.pronto_em > now() - interval '1 day' and b.arquivos @> jsonb_build_array(jsonb_build_object('caminho', p_nome)));
end $$;
drop policy if exists "arquivos: por" on storage.objects; drop policy if exists "arquivos: ver" on storage.objects;
create policy "arquivos: por" on storage.objects for insert to authenticated with check (bucket_id = 'arquivos' and public.arquivo_poe(name));
create policy "arquivos: ver" on storage.objects for select to authenticated using (bucket_id = 'arquivos' and public.arquivo_ve(name));

/* "guardado:<caminho>" no lugar do conteúdo: confere se o arquivo chegou mesmo, e se é de quem está mandando */
create or replace function public.arquivo_chegou(p_dados text, p_comeco text) returns text language plpgsql stable security definer set search_path to '' as $$
declare v text := substr(p_dados, 10);
begin
  if p_dados is null or p_dados not like 'guardado:%' then return null; end if;
  if left(v, length(p_comeco)) <> p_comeco or not exists (select 1 from storage.objects where bucket_id = 'arquivos' and name = v and owner_id = auth.uid()::text) then raise exception 'ARQUIVO_FALTA'; end if;
  return v;
end $$;

CREATE OR REPLACE FUNCTION public.solo_salvar(p_laudo jsonb, p_amostras jsonb, p_pdf text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); v_id uuid; a jsonb; v_talhoes text[] := '{}'; v_talhao text; v_onde text;
begin
  if v_empresa is null or not public.cuida_do_solo() then raise exception 'SOLO_ACESSO'; end if;
  if jsonb_typeof(p_amostras) is distinct from 'array' or jsonb_array_length(p_amostras) not between 1 and 200 then raise exception 'SOLO_AMOSTRAS'; end if;
  insert into public.solo_laudos (empresa, laboratorio, numero, data, arquivo, safra, por_nome)
  values (v_empresa, coalesce(p_laudo ->> 'laboratorio', ''), coalesce(p_laudo ->> 'numero', ''), (p_laudo ->> 'data')::date, coalesce(p_laudo ->> 'arquivo', ''), nullif(left(p_laudo ->> 'safra', 80), ''), (select nome from public.perfis where id = auth.uid()))
  returning id into v_id;
  v_onde := public.arquivo_chegou('guardado:' || (p_laudo ->> 'caminho'), 'laudo/' || v_empresa || '/');
  if v_onde is not null then insert into public.solo_arquivos (laudo, pdf, caminho) values (v_id, decode(split_part(public.arquivo_aviso('pdf'), ',', 2), 'base64'), v_onde);
  elsif p_pdf is not null then insert into public.solo_arquivos (laudo, pdf) values (v_id, decode(p_pdf, 'base64')); end if;
  for a in select * from jsonb_array_elements(p_amostras) loop
    v_talhao := public.solo_talhao(v_empresa, a ->> 'campo');
    if v_talhao is null then raise exception 'SOLO_TALHAO'; end if;
    if not v_talhao = any (v_talhoes) then v_talhoes := v_talhoes || v_talhao; end if;
    insert into public.solo_amostras (laudo, empresa, campo, data, laboratorio, descricao, de, ate, cultura, valores, abaixo, safra)
    select v_id, v_empresa, a ->> 'campo', l.data, l.laboratorio, coalesce(a ->> 'descricao', ''), (a ->> 'de')::int, (a ->> 'ate')::int, coalesce(a ->> 'cultura', ''), a -> 'valores', coalesce(a -> 'abaixo', '[]'), l.safra
    from public.solo_laudos l where l.id = v_id;
  end loop;
  perform public.solo_audita('criou', 'Análise de solo, ' || array_to_string(v_talhoes, ', '));
  return v_id;
end $function$;

create or replace function public.anotacao_arquivo(p_id uuid, p_anotacao uuid, p_tipo text, p_ordem int, p_nome text, p_paginas int, p_dados text) returns void language plpgsql security definer set search_path to '' as $$
declare a public.anotacoes; v_onde text;
begin
  select * into a from public.anotacoes where id = p_anotacao and por = auth.uid() and empresa = public.minha_empresa() for update;
  if not found then raise exception 'ANOTA_ACESSO'; end if;
  if exists (select 1 from public.anotacoes_arquivos where id = p_id) then return; end if;
  if a.guardada_em is not null then raise exception 'ANOTA_GUARDADA'; end if;
  if (select count(*) from public.anotacoes_arquivos where anotacao = a.id and tipo = p_tipo) >= (case p_tipo when 'foto' then 6 else 1 end) then raise exception 'ANOTA_LIMITE'; end if;
  if (select coalesce(sum(length(dados)), 0) from public.anotacoes_arquivos where empresa = a.empresa) > 80000000 then raise exception 'ANOTA_CHEIO'; end if;
  v_onde := public.arquivo_chegou(p_dados, 'nota/' || a.empresa || '/' || p_id || '.');
  insert into public.anotacoes_arquivos (id, anotacao, empresa, tipo, ordem, nome, paginas, dados, caminho) values (p_id, a.id, a.empresa, p_tipo, p_ordem, left(btrim(coalesce(p_nome, '')), 120), p_paginas, case when v_onde is null then p_dados else public.arquivo_aviso(p_tipo) end, v_onde);
  update public.anotacoes set mudou_em = now() where id = a.id;
end $$;

create or replace function public.cliente_arquivo(p_id uuid, p_empresa text, p_tipo text, p_dono uuid, p_nome text, p_dados text) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte(p_tipo <> 'atendimento'); v_onde text := public.arquivo_chegou(p_dados, 'cliente/' || p_empresa || '/' || p_id || '.');
begin
  if (select coalesce(sum(length(dados)), 0) from public.clientes_arquivos where empresa = p_empresa) > 40000000 then raise exception 'SUPORTE_LIMITE'; end if;
  insert into public.clientes_arquivos (id, empresa, tipo, dono, nome, dados, por_nome, caminho) values (p_id, p_empresa, p_tipo, p_dono, left(btrim(p_nome), 120), case when v_onde is null then p_dados else public.arquivo_aviso('pdf') end, u.nome, v_onde) on conflict do nothing;
  perform public.suporte_audita(u, format('Anexou %s em %s', p_nome, public.empresa_nome(p_empresa)));
end $$;

create or replace function public.backup_fechar(p_backup uuid) returns jsonb language plpgsql security definer set search_path to '' set statement_timeout to '60s' as $$
declare b public.backups; v jsonb; t record; n int; v_total int := 0;
begin
  select * into b from public.backups where id = p_backup and por = auth.uid() and pronto_em is null for update;
  if not found or public.backup_de(b.empresa) <> b.empresa then raise exception 'BACKUP_ACESSO'; end if;
  -- alguém lançou alguma coisa enquanto a cópia saía: o aplicativo refaz, para nada faltar
  for t in select tabela from public.backup_tabelas() loop execute 'select count(*) from public.' || quote_ident(t.tabela) || ' x where ' || public.backup_filtro(t.tabela) into n using b.empresa; v_total := v_total + n; end loop;
  if v_total <> b.linhas then delete from public.backups where id = b.id; return null; end if;
  select coalesce(jsonb_agg(x) filter (where x is not null), '[]') into v from (
    select jsonb_build_object('tipo', 'laudo', 'id', l.id, 'nome', l.arquivo, 'hash', encode(extensions.digest(a.pdf, 'sha256'), 'hex')) || case when a.caminho is null then '{}'::jsonb else (select jsonb_build_object('caminho', o.name, 'md5', btrim(o.metadata ->> 'eTag', '"'), 'bytes', (o.metadata ->> 'size')::bigint) from storage.objects o where o.bucket_id = 'arquivos' and o.name = a.caminho) end x from public.solo_arquivos a join public.solo_laudos l on l.id = a.laudo where l.empresa = b.empresa
    union all
    select jsonb_build_object('tipo', f.tipo, 'id', f.id, 'nome', f.nome, 'anotacao', f.anotacao, 'ordem', f.ordem, 'paginas', f.paginas, 'hash', encode(extensions.digest(convert_to(f.dados, 'UTF8'), 'sha256'), 'hex')) || case when f.caminho is null then '{}'::jsonb else (select jsonb_build_object('caminho', o.name, 'md5', btrim(o.metadata ->> 'eTag', '"'), 'bytes', (o.metadata ->> 'size')::bigint) from storage.objects o where o.bucket_id = 'arquivos' and o.name = f.caminho) end from public.anotacoes_arquivos f join public.anotacoes n on n.id = f.anotacao where f.empresa = b.empresa and n.guardada_em is not null) y;
  update public.backups set arquivos = v, pronto_em = now() where id = b.id returning * into b;
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) select b.empresa, p.id, p.nome, p.papel, 'acesso', 'Baixou a cópia completa da fazenda' from public.perfis p where p.id = auth.uid();
  return jsonb_build_object('id', b.id, 'empresa', b.empresa, 'nome', b.empresa_nome, 'feito_em', b.pronto_em, 'por', b.por_nome, 'linhas', b.linhas, 'partes', b.partes, 'arquivos', b.arquivos);
end $$;

/* o que está na área de arquivos o aplicativo busca de lá. Nulo aqui: a versão anterior avisa que faltou, em vez de guardar o aviso no lugar do PDF */
create or replace function public.backup_arquivo(p_backup uuid, p_id uuid) returns text language plpgsql security definer set search_path to '' as $$
declare b public.backups; v text;
begin
  select * into b from public.backups where id = p_backup and por = auth.uid() and pronto_em > now() - interval '1 day';
  if not found or public.backup_de(b.empresa) <> b.empresa or not exists (select 1 from jsonb_array_elements(b.arquivos) x where x ->> 'id' = p_id::text) then raise exception 'BACKUP_ACESSO'; end if;
  select translate(encode(a.pdf, 'base64'), E'\n', '') into v from public.solo_arquivos a join public.solo_laudos l on l.id = a.laudo where a.laudo = p_id and l.empresa = b.empresa and a.caminho is null;
  if v is null then select dados into v from public.anotacoes_arquivos where id = p_id and empresa = b.empresa and caminho is null; end if;
  return v;
end $$;

create or replace function public.restaurar_arquivo(p_restauracao uuid, p_id uuid, p_dados text) returns boolean language plpgsql security definer set search_path to '' as $$
declare r public.restauracoes; a jsonb; v_hash text; n int; v_onde text;
begin
  if not public.sou_dev() then raise exception 'SUPORTE_ACESSO'; end if;
  select * into r from public.restauracoes where id = p_restauracao and aplicada_em is not null and em > now() - interval '1 day'; if not found then raise exception 'SUPORTE_ACESSO'; end if;
  select x into a from public.backups b, jsonb_array_elements(b.arquivos) x where b.id = r.backup and x ->> 'id' = p_id::text;
  if a is null then raise exception 'BACKUP_MEXIDO|arquivo'; end if;
  -- pergunta antes de subir: falta este?
  if p_dados = '' then
    if a ->> 'tipo' = 'laudo' then return exists (select 1 from public.solo_laudos l where l.id = p_id and l.empresa = r.empresa) and not exists (select 1 from public.solo_arquivos where laudo = p_id); end if;
    return not exists (select 1 from public.anotacoes_arquivos where id = p_id) and exists (select 1 from public.anotacoes n where n.id = (a ->> 'anotacao')::uuid and n.empresa = r.empresa and (a ->> 'tipo' = 'pdf' or n.guardada_em > now() - interval '6 months'));
  end if;
  if p_dados like 'guardado:%' then
    v_onde := substr(p_dados, 10);
    if a ->> 'md5' is null or v_onde !~ ('^' || case a ->> 'tipo' when 'laudo' then 'laudo' else 'nota' end || '/' || r.empresa || '/' || p_id || '\.') or not exists (select 1 from storage.objects o where o.bucket_id = 'arquivos' and o.name = v_onde and btrim(o.metadata ->> 'eTag', '"') = a ->> 'md5' and (o.metadata ->> 'size')::bigint = (a ->> 'bytes')::bigint) then raise exception 'BACKUP_MEXIDO|%', a ->> 'nome'; end if;
    if a ->> 'tipo' = 'laudo' then
      insert into public.solo_arquivos (laudo, pdf, caminho) select l.id, decode(split_part(public.arquivo_aviso('pdf'), ',', 2), 'base64'), v_onde from public.solo_laudos l where l.id = p_id and l.empresa = r.empresa on conflict do nothing;
    else
      insert into public.anotacoes_arquivos (id, anotacao, empresa, tipo, ordem, nome, paginas, dados, caminho) select p_id, n.id, r.empresa, a ->> 'tipo', (a ->> 'ordem')::int, a ->> 'nome', (a ->> 'paginas')::int, public.arquivo_aviso(a ->> 'tipo'), v_onde from public.anotacoes n where n.id = (a ->> 'anotacao')::uuid and n.empresa = r.empresa and (a ->> 'tipo' = 'pdf' or n.guardada_em > now() - interval '6 months') on conflict do nothing;
    end if;
    get diagnostics n = row_count; return n > 0;
  end if;
  v_hash := case when a ->> 'tipo' = 'laudo' then encode(extensions.digest(decode(p_dados, 'base64'), 'sha256'), 'hex') else encode(extensions.digest(convert_to(p_dados, 'UTF8'), 'sha256'), 'hex') end;
  if v_hash <> a ->> 'hash' then raise exception 'BACKUP_MEXIDO|%', a ->> 'nome'; end if;
  if a ->> 'tipo' = 'laudo' then
    insert into public.solo_arquivos (laudo, pdf) select l.id, decode(p_dados, 'base64') from public.solo_laudos l where l.id = p_id and l.empresa = r.empresa on conflict do nothing;
  else
    insert into public.anotacoes_arquivos (id, anotacao, empresa, tipo, ordem, nome, paginas, dados) select p_id, n.id, r.empresa, a ->> 'tipo', (a ->> 'ordem')::int, a ->> 'nome', (a ->> 'paginas')::int, p_dados from public.anotacoes n where n.id = (a ->> 'anotacao')::uuid and n.empresa = r.empresa and (a ->> 'tipo' = 'pdf' or n.guardada_em > now() - interval '6 months') on conflict do nothing;
  end if;
  get diagnostics n = row_count; return n > 0;
end $$;


/* arquivo que ninguém aponta há mais de um dia: laudo excluído, foto vencida, envio que não terminou, empresa que saiu */
create or replace function public.arquivos_sobras() returns setof text language sql stable security definer set search_path to '' as $$
  select o.name from storage.objects o where o.bucket_id = 'arquivos' and o.created_at < now() - interval '1 day'
    and not exists (select 1 from public.solo_arquivos where caminho = o.name) and not exists (select 1 from public.anotacoes_arquivos where caminho = o.name) and not exists (select 1 from public.clientes_arquivos where caminho = o.name) order by o.created_at limit 300
$$;
revoke all on function public.arquivo_aviso(text), public.espaco_de(text), public.arquivo_chegou(text, text), public.arquivos_sobras() from public, anon, authenticated;
grant execute on function public.arquivos_sobras() to service_role;
revoke all on function public.cliente_espaco(text), public.arquivo_poe(text), public.arquivo_ve(text) from public, anon;
grant execute on function public.cliente_espaco(text), public.arquivo_poe(text), public.arquivo_ve(text) to authenticated;
