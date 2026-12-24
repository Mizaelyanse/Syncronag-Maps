-- A faixa da TV passa a mostrar notícias públicas do agro. O que as pessoas fazem no sistema (estoque, funcionários, ordens) sai da TV e fica só na Auditoria.
-- Rodar depois de 024. Precisa da função de servidor `noticias`.
begin;
create table public.noticias (
  link text primary key check (length(link) <= 500),
  titulo text not null check (length(titulo) between 1 and 300),
  fonte text not null check (length(fonte) <= 60),
  data date not null
);
create index noticias_data on public.noticias (data desc);
create table public.noticias_busca (id int primary key check (id = 1), em timestamptz not null);
insert into public.noticias_busca values (1, '2000-01-01');
alter table public.noticias enable row level security;
alter table public.noticias_busca enable row level security;
revoke all on public.noticias, public.noticias_busca from anon, authenticated;
grant select, insert, update, delete on public.noticias, public.noticias_busca to service_role;

-- as versões antigas ainda leem 'novidades': recebem vazio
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
    (select string_agg(id::text || campo, ',' order by id) from public.solo_amostras where empresa = t.empresa)));
  if v_versao = p_versao then return json_build_object('estado', 'igual'); end if;
  return json_build_object('estado', 'ok', 'versao', v_versao, 'empresa', t.empresa_nome, 'ajustes', t.ajustes,
    'itens', (select coalesce(json_agg(json_build_object('k', x.kind || ':' || x.id, 'd', x.data) order by x.created_at), '[]') from (
      select kind, id, data, created_at from public.maps_items where empresa = t.empresa and not deleted
      union all select kind, id, data, created_at from public.maps_plugin_items where empresa = t.empresa and not deleted and v_locais) x),
    'solo', case when v_solo then (select coalesce(json_agg(json_build_object('id', a.id, 'laudo', a.laudo, 'campo', a.campo, 'data', a.data, 'laboratorio', a.laboratorio, 'descricao', a.descricao, 'de', a.de, 'ate', a.ate, 'cultura', a.cultura, 'valores', a.valores, 'abaixo', a.abaixo, 'safra', a.safra)), '[]') from public.solo_amostras a where a.empresa = t.empresa) else '[]'::json end,
    'novidades', '[]'::json);
end $function$;
commit;
