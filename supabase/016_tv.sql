-- Plugin TV da fazenda: uma tela ligada o dia todo, sem login. A TV mostra um código e o ADM aprova. Rodar depois de 015.
begin;

create table public.tvs (
  id uuid primary key default gen_random_uuid(),
  -- a TV guarda o segredo; aqui fica só o resumo dele
  segredo text not null unique,
  -- só enquanto espera a aprovação
  codigo text unique,
  origem text,
  empresa text references public.empresas (codigo) on delete cascade,
  nome text not null default '' check (length(nome) <= 40),
  -- fazenda, safra, cenas, fundo e tempo
  ajustes jsonb not null default '{}' check (jsonb_typeof(ajustes) = 'object' and pg_column_size(ajustes) < 2000),
  ligada_por text not null default '',
  criada_em timestamptz not null default now(),
  mudou_em timestamptz not null default now(),
  vista_em timestamptz
);
create index tvs_empresa on public.tvs (empresa);
alter table public.tvs enable row level security;
revoke all on public.tvs from anon, authenticated;
grant select (id, empresa, nome, ajustes, ligada_por, criada_em, vista_em) on public.tvs to authenticated;
grant select, insert, update, delete on public.tvs to service_role;

create function public.cuida_da_tv() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.meu_papel() = 'ADM', false) and public.plugin_ativo('tv')
$$;
create policy "adm vê as TVs" on public.tvs for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.cuida_da_tv()));

create function public.tv_resumo(p text) returns text language sql immutable set search_path = '' as $$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;

-- a TV pede para ser ligada: recebe o código que aparece na tela e o segredo que só ela guarda
create function public.tv_pedir() returns json language plpgsql security definer set search_path = '' as $$
declare v_ip text; v_segredo text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); v_codigo text; v_letras text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; b bytea;
begin
  v_ip := coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip', '');
  delete from public.tvs where empresa is null and criada_em < now() - interval '1 hour';
  if (select count(*) from public.tvs where empresa is null) >= 500 or (select count(*) from public.tvs where empresa is null and origem = public.tv_resumo(v_ip || '|tv')) >= 30 then raise exception 'TV_ESPERE'; end if;
  for i in 1..5 loop
    b := uuid_send(gen_random_uuid());
    -- os bytes 6 e 8 do uuid são fixos em parte
    select string_agg(substr(v_letras, get_byte(b, k) % 31 + 1, 1), '') into v_codigo from unnest(array[0, 1, 2, 3, 4, 5]) k;
    begin
      insert into public.tvs (segredo, codigo, origem) values (public.tv_resumo(v_segredo), v_codigo, public.tv_resumo(v_ip || '|tv'));
      return json_build_object('codigo', v_codigo, 'segredo', v_segredo);
    exception when unique_violation then null; end;
  end loop;
  raise exception 'TV_ESPERE';
end $$;

create function public.tv_ligar(p_codigo text, p_nome text, p_ajustes jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); v_id uuid;
begin
  if v_empresa is null or not public.cuida_da_tv() then raise exception 'TV_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('tv:' || v_empresa));
  if (select count(*) from public.tvs where empresa = v_empresa) >= 5 then raise exception 'TV_LIMITE'; end if;
  update public.tvs set empresa = v_empresa, codigo = null, origem = null, nome = coalesce(nullif(btrim(p_nome), ''), 'TV'), ajustes = p_ajustes, mudou_em = now(), ligada_por = (select nome from public.perfis where id = auth.uid())
    where codigo = upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g')) and empresa is null and criada_em > now() - interval '30 minutes' returning id into v_id;
  if v_id is null then raise exception 'TV_CODIGO'; end if;
  perform public.solo_audita('acesso', 'TV ligada: ' || (select nome from public.tvs where id = v_id));
  return v_id;
end $$;

create function public.tv_ajustar(p_id uuid, p_nome text, p_ajustes jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.cuida_da_tv() then raise exception 'TV_ACESSO'; end if;
  update public.tvs set nome = coalesce(nullif(btrim(p_nome), ''), 'TV'), ajustes = p_ajustes, mudou_em = now() where id = p_id and empresa = public.minha_empresa();
end $$;

-- desligar vale mesmo com o plugin desativado
create function public.tv_desligar(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_nome text;
begin
  if public.meu_papel() is distinct from 'ADM' then raise exception 'TV_ACESSO'; end if;
  delete from public.tvs where id = p_id and empresa = public.minha_empresa() returning nome into v_nome;
  if found then perform public.solo_audita('acesso', 'TV desligada: ' || v_nome); end if;
end $$;

-- tudo o que a TV lê. Sem mudança desde a última vez, responde só isso: ela pergunta de poucos em poucos segundos
create function public.tv_dados(p_segredo text, p_versao text default '') returns json language plpgsql security definer set search_path = '' as $$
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
    'solo', case when v_solo then (select coalesce(json_agg(json_build_object('id', a.id, 'laudo', a.laudo, 'campo', a.campo, 'data', a.data, 'laboratorio', a.laboratorio, 'descricao', a.descricao, 'de', a.de, 'ate', a.ate, 'cultura', a.cultura, 'valores', a.valores, 'abaixo', a.abaixo)), '[]') from public.solo_amostras a where a.empresa = t.empresa) else '[]'::json end,
    'novidades', case when t.ajustes -> 'cenas' ? 'novidades' then (select coalesce(json_agg(json_build_object('id', n.id, 'em', n.em, 'quem', n.por_nome, 'tipo', n.tipo, 'alvo', n.alvo) order by n.id desc), '[]') from (
      select id, em, por_nome, tipo, alvo from public.auditoria where empresa = t.empresa and tipo in ('criou', 'alterou', 'excluiu') and em > now() - interval '7 days' order by id desc limit 12) n) else '[]'::json end);
end $$;

revoke execute on function public.cuida_da_tv(), public.tv_resumo(text), public.tv_pedir(), public.tv_ligar(text, text, jsonb), public.tv_ajustar(uuid, text, jsonb), public.tv_desligar(uuid), public.tv_dados(text, text) from public, anon, authenticated;
grant execute on function public.tv_pedir(), public.tv_dados(text, text) to anon, authenticated;
grant execute on function public.cuida_da_tv(), public.tv_ligar(text, text, jsonb), public.tv_ajustar(uuid, text, jsonb), public.tv_desligar(uuid) to authenticated;
commit;
