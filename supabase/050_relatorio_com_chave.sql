-- Relatório de ordens com chave: qualquer pessoa confere, sem login, se o documento é verdadeiro e se o arquivo não foi alterado. Rodar depois de 049.
begin;
create table public.relatorios (
  codigo text primary key check (codigo ~ '^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){3}$'),
  empresa text not null references public.empresas (codigo) on delete cascade,
  empresa_nome text not null,
  -- as ordens que entraram, e o resumo delas no momento da emissão
  ordens uuid[] not null,
  conteudo text not null,
  qtd integer not null, horas numeric not null, diesel numeric not null, total numeric,
  filtros text not null check (length(filtros) <= 600),
  -- SHA-256 do PDF pronto, gravado uma vez só
  arquivo text check (arquivo ~ '^[0-9a-f]{64}$'),
  por uuid references auth.users (id) on delete set null,
  gerado_por text not null,
  gerado_em timestamptz not null default now()
);
create index relatorios_empresa on public.relatorios (empresa, gerado_em desc);
create index relatorios_por on public.relatorios (por);
alter table public.relatorios enable row level security;
revoke all on public.relatorios from anon, authenticated;
grant select on public.relatorios to authenticated;
grant select, insert, update, delete on public.relatorios to service_role;
create policy "adm ve relatorios" on public.relatorios for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) = 'ADM');

create function public.relatorio_conteudo(p_empresa text, p_ids uuid[]) returns table (qtd integer, hash text) language sql stable security definer set search_path = '' as $$
  select count(*)::integer, encode(sha256(convert_to(coalesce(string_agg(o.numero || '|' || public.ordem_resumo(o.id)::text, E'\n' order by o.numero), ''), 'UTF8')), 'hex') from public.ordens o where o.empresa = p_empresa and o.id = any(p_ids) and not o.aberta
$$;
create function public.relatorio_emitir(p_ids uuid[], p_filtros text, p_custos boolean) returns json language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); v_letras text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; v_codigo text; c record; r public.relatorios; v_nome text; b bytea;
begin
  if v_empresa is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
  if coalesce(array_length(p_ids, 1), 0) not between 1 and 5000 then raise exception 'REL_MUDOU'; end if;
  if (select count(*) from public.relatorios where empresa = v_empresa and gerado_em > now() - interval '1 day') >= 300 then raise exception 'REL_LIMITE'; end if;
  select * into c from public.relatorio_conteudo(v_empresa, p_ids);
  -- alguém apagou ou reabriu uma ordem enquanto a tela estava aberta
  if c.qtd <> (select count(distinct x) from unnest(p_ids) x) then raise exception 'REL_MUDOU'; end if;
  -- dois sorteios juntos: sem poder adivinhar uma chave a partir de outra
  b := sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8'));
  select string_agg(substr(v_letras, 1 + get_byte(b, i) % 31, 1) || case when i in (3, 7, 11) then '-' else '' end, '' order by i) into v_codigo from generate_series(0, 15) i;
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.relatorios (codigo, empresa, empresa_nome, ordens, conteudo, qtd, horas, diesel, total, filtros, por, gerado_por)
  select v_codigo, v_empresa, (select nome from public.empresas where codigo = v_empresa), p_ids, c.hash, c.qtd, round(coalesce(sum(coalesce(k.horas, o.horas, 0)), 0), 2), round(coalesce(sum(coalesce(o.diesel_gasto, o.abastecido, 0)), 0), 2),
    case when p_custos and public.meu_papel() = 'ADM' then round(coalesce(sum(coalesce(k.mao_obra, 0) + coalesce(k.diesel, 0) + coalesce(k.produtos, 0)), 0), 2) end, left(coalesce(p_filtros, ''), 600), auth.uid(), v_nome
  from public.ordens o left join public.ordens_custos k on k.ordem = o.id where o.id = any(p_ids) and o.empresa = v_empresa returning * into r;
  perform public.audita_ordem('acesso', format('Emitiu relatório de %s ordens, chave %s', r.qtd, r.codigo));
  return json_build_object('codigo', r.codigo, 'conteudo', r.conteudo, 'gerado_em', r.gerado_em);
end $$;
create function public.relatorio_selar(p_codigo text, p_arquivo text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.relatorios set arquivo = lower(p_arquivo) where codigo = p_codigo and por = auth.uid() and empresa = public.minha_empresa() and arquivo is null and gerado_em > now() - interval '10 minutes';
  return found;
end $$;
create function public.verificar_relatorio(p_codigo text) returns json language plpgsql stable security definer set search_path = '' as $$
declare r public.relatorios; c record;
begin
  select * into r from public.relatorios where codigo = upper(trim(p_codigo)) and arquivo is not null;
  if not found then return null; end if;
  select * into c from public.relatorio_conteudo(r.empresa, r.ordens);
  return json_build_object('tipo', 'relatorio', 'codigo', r.codigo, 'empresa', r.empresa_nome, 'qtd', r.qtd, 'horas', r.horas, 'diesel', r.diesel, 'total', r.total, 'filtros', r.filtros, 'hash', r.conteudo, 'arquivo', r.arquivo, 'gerado_em', r.gerado_em, 'gerado_por', r.gerado_por, 'integro', c.hash = r.conteudo and c.qtd = r.qtd);
end $$;
CREATE OR REPLACE FUNCTION public.verificar_selo(p_codigo text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s record; c record;
begin
  select * into s from public.auditoria_selos where codigo = upper(trim(p_codigo));
  if s.codigo is null then return public.verificar_relatorio(p_codigo); end if;
  select * into c from public.auditoria_resumida(s.empresa, s.de, s.ate);
  return json_build_object('codigo', s.codigo, 'empresa', s.empresa_nome, 'de', s.de, 'ate', s.ate, 'qtd', s.qtd, 'hash', s.hash, 'gerado_em', s.gerado_em, 'gerado_por', s.gerado_por, 'nota', s.nota,
    'integro', c.hash = s.hash and c.qtd = s.qtd);
end $function$;
revoke execute on function public.relatorio_conteudo(text, uuid[]), public.relatorio_emitir(uuid[], text, boolean), public.relatorio_selar(text, text), public.verificar_relatorio(text) from public, anon, authenticated;
grant execute on function public.relatorio_emitir(uuid[], text, boolean), public.relatorio_selar(text, text) to authenticated;
commit;
