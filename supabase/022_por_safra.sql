-- Cada análise de solo e cada ordem de serviço pertence a uma safra. Sem marca, vale a primeira safra da empresa: nada do que existe é alterado.
-- Rodar depois de 021.
begin;
alter table public.solo_laudos add column safra text check (length(safra) <= 80);
alter table public.solo_amostras add column safra text check (length(safra) <= 80);
alter table public.solo_tratos add column safra text check (length(safra) <= 80);
grant select (safra) on public.solo_laudos, public.solo_amostras, public.solo_tratos to authenticated;
grant insert (safra) on public.solo_tratos to authenticated;

CREATE OR REPLACE FUNCTION public.solo_salvar(p_laudo jsonb, p_amostras jsonb, p_pdf text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); v_id uuid; a jsonb; v_talhoes text[] := '{}'; v_talhao text;
begin
  if v_empresa is null or not public.cuida_do_solo() then raise exception 'SOLO_ACESSO'; end if;
  if jsonb_typeof(p_amostras) is distinct from 'array' or jsonb_array_length(p_amostras) not between 1 and 200 then raise exception 'SOLO_AMOSTRAS'; end if;
  insert into public.solo_laudos (empresa, laboratorio, numero, data, arquivo, safra, por_nome)
  values (v_empresa, coalesce(p_laudo ->> 'laboratorio', ''), coalesce(p_laudo ->> 'numero', ''), (p_laudo ->> 'data')::date, coalesce(p_laudo ->> 'arquivo', ''), nullif(left(p_laudo ->> 'safra', 80), ''), (select nome from public.perfis where id = auth.uid()))
  returning id into v_id;
  if p_pdf is not null then insert into public.solo_arquivos (laudo, pdf) values (v_id, decode(p_pdf, 'base64')); end if;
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

CREATE OR REPLACE FUNCTION public.tv_dados(p_segredo text, p_versao text DEFAULT ''::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t record; v_versao text; v_solo boolean; v_locais boolean;
begin
  select x.*, e.nome as empresa_nome, e.ativa and not e.excluida as vale into t from public.tvs x left join public.empresas e on e.codigo = x.empresa where x.segredo = public.tv_resumo(coalesce(p_segredo, ''));
  if not found then return json_build_object('estado', 'fim'); end if;
  if t.empresa is null then return json_build_object('estado', case when t.criada_em > now() - interval '30 minutes' then 'espera' else 'fim' end); end if;
  if not t.vale or not exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'tv' and status = 'ativo') then return json_build_object('estado', 'parada'); end if;
  if t.vista_em is null or t.vista_em < now() - interval '1 minute' then update public.tvs set vista_em = now() where id = t.id; end if;
  v_solo := exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'solo' and status = 'ativo');
  v_locais := exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'locais' and status = 'ativo');
  v_versao := md5(concat_ws('|', t.mudou_em, t.empresa_nome, v_solo, v_locais,
    (select max(updated_at) from public.maps_items where empresa = t.empresa), (select max(updated_at) from public.maps_plugin_items where empresa = t.empresa),
    (select string_agg(id::text || campo, ',' order by id) from public.solo_amostras where empresa = t.empresa),
    (select max(id) from public.auditoria where empresa = t.empresa and tipo in ('criou', 'alterou', 'excluiu'))));
  if v_versao = p_versao then return json_build_object('estado', 'igual'); end if;
  return json_build_object('estado', 'ok', 'versao', v_versao, 'empresa', t.empresa_nome, 'ajustes', t.ajustes,
    'itens', (select coalesce(json_agg(json_build_object('k', x.kind || ':' || x.id, 'd', x.data) order by x.created_at), '[]') from (
      select kind, id, data, created_at from public.maps_items where empresa = t.empresa and not deleted
      union all select kind, id, data, created_at from public.maps_plugin_items where empresa = t.empresa and not deleted and v_locais) x),
    'solo', case when v_solo then (select coalesce(json_agg(json_build_object('id', a.id, 'laudo', a.laudo, 'campo', a.campo, 'data', a.data, 'laboratorio', a.laboratorio, 'descricao', a.descricao, 'de', a.de, 'ate', a.ate, 'cultura', a.cultura, 'valores', a.valores, 'abaixo', a.abaixo, 'safra', a.safra)), '[]') from public.solo_amostras a where a.empresa = t.empresa) else '[]'::json end,
    'novidades', case when t.ajustes -> 'cenas' ? 'novidades' then (select coalesce(json_agg(json_build_object('id', n.id, 'em', n.em, 'quem', n.por_nome, 'tipo', n.tipo, 'alvo', n.alvo) order by n.id desc), '[]') from (
      select id, em, por_nome, tipo, alvo from public.auditoria where empresa = t.empresa and tipo in ('criou', 'alterou', 'excluiu') and em > now() - interval '7 days' order by id desc limit 12) n) else '[]'::json end);
end $function$;
commit;
