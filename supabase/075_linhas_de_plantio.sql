-- Linhas de plantio das culturas perenes, e as ruas que o Escritório corrige. O caminho do GPS nunca é mexido.
alter table public.maps_plugin_items drop constraint if exists maps_plugin_items_kind_check;
alter table public.maps_plugin_items add constraint maps_plugin_items_kind_check check (kind in ('places', 'spots', 'rows'));
drop policy if exists "editor cria" on public.maps_plugin_items; create policy "editor cria" on public.maps_plugin_items for insert with check (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and ((select public.plugin_ativo('locais')) or (select public.plugin_ativo('pecuaria')) or (kind = 'rows' and (select public.plugin_ativo('trajeto')))));
drop policy if exists "editor altera" on public.maps_plugin_items; create policy "editor altera" on public.maps_plugin_items for update using (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and ((select public.plugin_ativo('locais')) or (select public.plugin_ativo('pecuaria')) or (kind = 'rows' and (select public.plugin_ativo('trajeto'))))) with check (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and ((select public.plugin_ativo('locais')) or (select public.plugin_ativo('pecuaria')) or (kind = 'rows' and (select public.plugin_ativo('trajeto')))));

create table if not exists public.servicos_ruas (servico uuid primary key references public.servicos (id) on delete cascade, empresa text not null references public.empresas (codigo) on delete cascade, /* rua: feita ou não, pelo Escritório */ marcas jsonb not null default '{}', /* folha: quantas ruas ela estava para o lado */ desvios jsonb not null default '{}', por_nome text not null default '', mudou_em timestamptz not null default now());
create index if not exists servicos_ruas_empresa on public.servicos_ruas (empresa);
alter table public.servicos_ruas enable row level security; revoke all on public.servicos_ruas from anon, authenticated; grant select on public.servicos_ruas to authenticated;
drop policy if exists "ve" on public.servicos_ruas; create policy "ve" on public.servicos_ruas for select using (empresa = (select public.minha_empresa()));
-- o Escritório e a chefia marcam ruas; o operador só confirma em qual está. `p_feito` é a conta refeita com a correção
create or replace function public.ruas_corrigir(p_servico uuid, p_marcas jsonb default '{}', p_desvios jsonb default '{}', p_feito int default null) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis; s public.servicos; v_chefe boolean := coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false); v_ruas text;
begin
  select * into u from public.perfis where id = auth.uid(); select * into s from public.servicos where id = p_servico and empresa = public.minha_empresa();
  if s.id is null or u.funcao = 'VISITANTE' or (not v_chefe and s.operador is not null and s.operador <> u.id and not coalesce(s.equipe @> jsonb_build_array(jsonb_build_object('id', u.id)), false)) then raise exception 'SERVICO_ACESSO'; end if;
  if not v_chefe then p_marcas := '{}'; p_feito := null; end if;
  if length(p_marcas::text) > 20000 or length(p_desvios::text) > 4000 then raise exception 'SERVICO_LIMITE'; end if;
  -- nulo desfaz a marca
  insert into public.servicos_ruas as r (servico, empresa, marcas, desvios, por_nome) values (s.id, s.empresa, jsonb_strip_nulls(p_marcas), jsonb_strip_nulls(p_desvios), u.nome) on conflict (servico) do update set marcas = jsonb_strip_nulls(r.marcas || p_marcas), desvios = jsonb_strip_nulls(r.desvios || p_desvios), por_nome = u.nome, mudou_em = now();
  if p_feito between 0 and 100 and s.status <> 'feito' then update public.servicos set feito = p_feito where id = s.id and not coalesce(bracal, false); end if;
  if v_chefe and p_marcas <> '{}' then select string_agg(k, ', ' order by k::int) into v_ruas from jsonb_object_keys(p_marcas) k; perform public.solo_audita('acesso', left(format('Corrigiu a pintura de %s, %s: ruas %s', coalesce(s.nome, public.servico_nome(s.tipo)), public.onde(s.empresa, s.campo, s.local), v_ruas), 190)); end if;
end $$;
revoke all on function public.ruas_corrigir(uuid, jsonb, jsonb, int) from public, anon; grant execute on function public.ruas_corrigir(uuid, jsonb, jsonb, int) to authenticated;
-- mudas plantadas de verdade, ditas ao fechar a ordem do plantio. A chefia fecha ordem e não edita o mapa: por isso à parte
create table if not exists public.mudas (ordem uuid primary key references public.ordens (id) on delete cascade, empresa text not null references public.empresas (codigo) on delete cascade, campo text not null, quantidade int not null check (quantidade between 1 and 20000000), dia date not null default (now() at time zone 'America/Sao_Paulo')::date, por_nome text not null default '', em timestamptz not null default now());
create index if not exists mudas_empresa on public.mudas (empresa, campo);
alter table public.mudas enable row level security; revoke all on public.mudas from anon, authenticated; grant select on public.mudas to authenticated;
drop policy if exists "ve" on public.mudas; create policy "ve" on public.mudas for select using (empresa = (select public.minha_empresa()));
create or replace function public.mudas_informar(p_ordem uuid, p_quantidade int) returns void language plpgsql security definer set search_path to '' as $$
declare o public.ordens; v_nome text;
begin
  select * into o from public.ordens where id = p_ordem and empresa = public.minha_empresa();
  if o.id is null or o.campo is null or not coalesce(public.cuida_das_ordens(), false) then raise exception 'SERVICO_ACESSO'; end if;
  if p_quantidade is null then delete from public.mudas where ordem = o.id; return; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.mudas (ordem, empresa, campo, quantidade, dia, por_nome) values (o.id, o.empresa, o.campo, p_quantidade, coalesce(o.data_final, o.data), coalesce(v_nome, '')) on conflict (ordem) do update set quantidade = excluded.quantidade, dia = excluded.dia, por_nome = excluded.por_nome, em = now();
end $$;
revoke all on function public.mudas_informar(uuid, int) from public, anon; grant execute on function public.mudas_informar(uuid, int) to authenticated;
do $x$ begin alter publication supabase_realtime add table public.servicos_ruas; exception when others then null; end $x$;

CREATE OR REPLACE FUNCTION public.auditoria_resumo(p_empresa text, d jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_strip_nulls((d - 'id' - 'farmId' - 'geometry' - 'route' - 'cropId' - 'l' - 'g' - 'o' - 'b') || jsonb_build_object(
    'contorno', md5((d -> 'geometry')::text),
    'trajeto', md5((d -> 'route')::text), 'linhas', case when d ? 'l' then jsonb_array_length(d -> 'l') end, 'desenho', md5((d -> 'l')::text),
    'cultura', case when d ? 'cropId' then coalesce((select c.data ->> 'name' from public.maps_items c where c.empresa = p_empresa and c.kind = 'crops' and c.id = d ->> 'cropId'), d ->> 'cropId') end))
$function$;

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
  elsif new.kind = 'rows' then v_alvo := (select 'Linhas do ' || lower(left(t, 1)) || substr(t, 2) from (select coalesce(public.solo_talhao(new.empresa, new.id), 'talhão') t) q);
  elsif new.kind = 'fields' then v_alvo := 'Talhão ' || coalesce(base ->> 'number', '');
  else v_alvo := case new.kind when 'farms' then case when base ->> 'tipo' = 'curral' then 'Curral ' else 'Fazenda ' end when 'seasons' then 'Safra ' when 'places' then 'Local ' when 'spots' then 'Lugar do curral ' else 'Cultura ' end || coalesce(base ->> 'name', '');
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
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'servicos_ruas', 'mudas', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas', 'contas', 'anotacoes', 'clientes', 'clientes_contatos', 'contratos', 'parcelas', 'atendimentos', 'suporte_tarefas', 'para_conferir', 'horarios', 'servicos_horas', 'horario_avisos', 'mudancas'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text), ''[]'') from public.%I x where x.empresa = $1%s', t, case when t = 'anotacoes' then ' and x.guardada_em is not null' else '' end) into l using p_empresa;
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
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'servicos_ruas', 'mudas', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas', 'contas', 'anotacoes', 'clientes', 'clientes_contatos', 'contratos', 'parcelas', 'atendimentos', 'suporte_tarefas', 'para_conferir', 'horarios', 'servicos_horas', 'horario_avisos', 'mudancas'] loop
    -- quem registrou pode já ter saído do sistema
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, case when x ? ''por'' and not exists (select 1 from auth.users w where w.id = (x ->> ''por'')::uuid) then x || ''{"por":null}'' else x end)).* from jsonb_array_elements($1) x on conflict do nothing', t) using c.dados -> t;
    get diagnostics m = row_count; n := n + m;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.tv_dados(p_segredo text, p_versao text DEFAULT ''::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t record; v_versao text; v_solo boolean; v_locais boolean;
begin
  select x.*, e.nome as empresa_nome, e.excluida, e.ativa, e.excluir_em, e.ativa and not e.excluida as vale into t from public.tvs x left join public.empresas e on e.codigo = x.empresa where x.segredo = public.tv_resumo(coalesce(p_segredo, ''));
  if not found then return json_build_object('estado', 'fim'); end if;
  if t.empresa is null then return json_build_object('estado', case when t.criada_em > now() - interval '30 minutes' then 'espera' else 'fim' end); end if;
  if not t.vale or not exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'tv' and status = 'ativo') then return json_build_object('estado', 'parada', 'empresa', t.empresa_nome, 'motivo', case when t.excluida then 'encerrada' when not t.ativa then 'bloqueada' else 'sem_tv' end, 'dia', case when t.excluida then to_char(t.excluir_em - interval '30 days', 'DD/MM/YYYY') end); end if;
  if t.vista_em is null or t.vista_em < now() - interval '1 minute' then update public.tvs set vista_em = now() where id = t.id; end if;
  v_solo := exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'solo' and status = 'ativo');
  v_locais := exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'locais' and status = 'ativo');
  v_versao := md5(concat_ws('|', t.mudou_em, t.empresa_nome, v_solo, v_locais,
    (select max(updated_at) from public.maps_items where empresa = t.empresa), (select max(updated_at) from public.maps_plugin_items where empresa = t.empresa),
    (select string_agg(id::text || campo, ',' order by id) from public.solo_amostras where empresa = t.empresa)));
  if v_versao = p_versao then return json_build_object('estado', 'igual'); end if;
  return json_build_object('estado', 'ok', 'versao', v_versao, 'empresa', t.empresa_nome, 'ajustes', t.ajustes,
    'itens', (select coalesce(json_agg(json_build_object('k', x.kind || ':' || x.id, 'd', x.data - 'phone' - 'notes') order by x.created_at), '[]') from (
      select kind, id, data, created_at from public.maps_items where empresa = t.empresa and not deleted
      union all select kind, id, data, created_at from public.maps_plugin_items where empresa = t.empresa and kind = 'places' and not deleted and v_locais) x),
    -- à parte: a TV antiga não conhece este tipo
    'linhas', (select coalesce(json_agg(x.data - 'g' - 'b'), '[]') from public.maps_plugin_items x where x.empresa = t.empresa and x.kind = 'rows' and not x.deleted),
    'solo', case when v_solo then (select coalesce(json_agg(json_build_object('id', a.id, 'laudo', a.laudo, 'campo', a.campo, 'data', a.data, 'laboratorio', a.laboratorio, 'descricao', a.descricao, 'de', a.de, 'ate', a.ate, 'cultura', a.cultura, 'valores', a.valores, 'abaixo', a.abaixo, 'safra', a.safra)), '[]') from public.solo_amostras a where a.empresa = t.empresa) else '[]'::json end,
    'novidades', '[]'::json);
end $function$;

CREATE OR REPLACE FUNCTION public.tv_servicos(p_segredo text, p_versao text DEFAULT ''::text, p_tem uuid[] DEFAULT '{}'::uuid[])
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tvs; v_versao text; v_ritmo json; v_fotos boolean;
begin
  select x.* into t from public.tvs x join public.empresas e on e.codigo = x.empresa and e.ativa and not e.excluida where x.segredo = public.tv_resumo(coalesce(p_segredo, ''));
  if not found or coalesce(t.ajustes ->> 'servicos', 'true') = 'false'
    or (select count(*) from public.plugins where empresa = t.empresa and plugin in ('tv', 'servico') and status = 'ativo') < 2 then return json_build_object('estado', 'desligado'); end if;
  select md5(concat_ws('|', count(*), max(s.mudou_em), count(*) filter (where s.status = 'andando' and s.mudou_em > now() - interval '30 minutes'), (select max(p.mudou_em) from public.servicos_pintura p where p.empresa = t.empresa), (select max(r.mudou_em) from public.servicos_ruas r where r.empresa = t.empresa), t.mudou_em, (select max(f.em) from public.pessoas_fotos f where f.empresa = t.empresa)))
    into v_versao from public.servicos s where s.empresa = t.empresa;
  -- a velocidade muda o tempo todo: vai sempre, e o resto só quando muda
  select coalesce(json_object_agg(x.servico, json_build_object('v', x.velocidade, 'media', x.media, 'm', x.metros, 'min', x.minutos, 'ha', round(extract(epoch from now() - x.mudou_em)))), '{}') into v_ritmo
    from (select distinct on (servico) * from public.servicos_posicao where empresa = t.empresa and mudou_em > now() - interval '30 minutes' order by servico, mudou_em desc) x;
  if v_versao = p_versao then return json_build_object('estado', 'igual', 'ritmo', v_ritmo); end if;
  v_fotos := coalesce((t.ajustes ->> 'fotos')::boolean, false);
  return json_build_object('estado', 'ok', 'versao', v_versao, 'ritmo', v_ritmo, 'servicos', (
    select coalesce(json_agg(json_build_object('id', s.id, 'campo', s.campo, 'safra', s.safra, 'tipo', s.tipo, 'nome', s.nome, 'cultura', s.cultura, 'largura', s.largura, 'status', s.status, 'feito', s.feito,
      'mudou_em', s.mudou_em, 'marcas', (select r.marcas from public.servicos_ruas r where r.servico = s.id),
      -- a foto só com a autorização da pessoa e com a opção ligada nesta TV. Nunca o nome
      'foto', case when v_fotos and s.status = 'andando' then (select md5(f.foto) from public.pessoas_fotos f join public.perfis pf on pf.id = f.perfil and pf.ativo where f.perfil = coalesce((select por from public.servicos_posicao where servico = s.id order by mudou_em desc limit 1), s.operador) and f.autorizada) end,
      'agora', s.status = 'andando' and s.mudou_em > now() - interval '30 minutes',
      -- o contorno não muda: vai uma vez só
      'contorno', case when s.status <> 'feito' and not s.id = any(coalesce(p_tem, '{}')) then s.contorno end,
      'pintura', case when s.status <> 'feito' then (select coalesce(json_agg(p.pintura order by p.por), '[]') from public.servicos_pintura p where p.servico = s.id) end) order by s.criado_em desc), '[]')
    from (select * from public.servicos where empresa = t.empresa and bracal is null and (status in ('andando', 'parado') or (status = 'feito' and tipo in ('colheita', 'plantio'))) order by criado_em desc limit 1000) s));
end $function$;
