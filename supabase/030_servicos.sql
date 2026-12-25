-- Plugin Acompanhamento de serviço. ADM e Editor programam; o operador executa com o celular no bolso, e o talhão vai sendo pintado. Rodar depois de 029.
begin;
create table public.servicos (
  id uuid primary key,
  empresa text not null default public.minha_empresa() references public.empresas (codigo) on delete cascade,
  campo text not null check (length(campo) between 1 and 120),
  safra text not null check (length(safra) between 1 and 80),
  tipo text not null check (tipo in ('preparo', 'plantio', 'adubacao', 'pulverizacao', 'colheita')),
  -- só no plantio: a cultura que dá a cor
  cultura text check (length(cultura) <= 80),
  largura numeric(5, 1) not null check (largura between 0.5 and 60),
  -- o talhão como era ao programar: a pintura depende dele
  contorno jsonb not null check (contorno ->> 'type' = 'Polygon' and pg_column_size(contorno) < 200000),
  dia date not null default current_date,
  status text not null default 'programado' check (status in ('programado', 'andando', 'parado', 'feito')),
  feito smallint not null default 0 check (feito between 0 and 100),
  criado_em timestamptz not null default now(),
  inicio_em timestamptz,
  fim_em timestamptz,
  mudou_em timestamptz not null default now()
);
create index servicos_empresa on public.servicos (empresa, criado_em desc);
-- quanto cada pessoa pintou: quem vê soma tudo. O caminho andado não é guardado
create table public.servicos_pintura (
  servico uuid not null references public.servicos (id) on delete cascade,
  por uuid not null,
  empresa text not null references public.empresas (codigo) on delete cascade,
  pintura text not null check (length(pintura) <= 200000),
  mudou_em timestamptz not null default now(),
  primary key (servico, por)
);
create index servicos_pintura_empresa on public.servicos_pintura (empresa);
-- onde a pessoa está agora: só durante o serviço, só para ADM e Editor, e sem histórico
create table public.servicos_posicao (
  por uuid primary key references public.perfis (id) on delete cascade,
  servico uuid not null references public.servicos (id) on delete cascade,
  empresa text not null references public.empresas (codigo) on delete cascade,
  nome text not null,
  lng double precision not null check (lng between -180 and 180),
  lat double precision not null check (lat between -90 and 90),
  mudou_em timestamptz not null default now()
);
create index servicos_posicao_empresa on public.servicos_posicao (empresa);
create index servicos_posicao_servico on public.servicos_posicao (servico);

alter table public.servicos enable row level security;
alter table public.servicos_pintura enable row level security;
alter table public.servicos_posicao enable row level security;
revoke all on public.servicos, public.servicos_pintura, public.servicos_posicao from anon, authenticated;
grant select on public.servicos, public.servicos_pintura, public.servicos_posicao to authenticated;
grant select, insert, update, delete on public.servicos, public.servicos_pintura, public.servicos_posicao to service_role;
create policy "empresa ve servicos" on public.servicos for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.plugin_ativo('servico')));
create policy "empresa ve pintura" on public.servicos_pintura for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.plugin_ativo('servico')));
create policy "adm e editor veem posicao" on public.servicos_posicao for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR') and (select public.plugin_ativo('servico')));

create function public.servico_nome(p_tipo text) returns text language sql immutable set search_path = '' as $$
  select case p_tipo when 'preparo' then 'Preparo do solo' when 'plantio' then 'Plantio' when 'adubacao' then 'Adubação' when 'pulverizacao' then 'Pulverização' else 'Colheita' end
$$;
create function public.servico_programar(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); v_numero text; v_campo text := p ->> 'campo'; v_geo jsonb;
begin
  if v_empresa is null or not coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  select data -> 'geometry', data ->> 'number' into v_geo, v_numero from public.maps_items where empresa = v_empresa and kind = 'fields' and id = v_campo and not deleted;
  if v_geo is null then raise exception 'SERVICO_TALHAO'; end if;
  if (select count(*) from public.servicos where empresa = v_empresa and status <> 'feito') >= 300 then raise exception 'SERVICO_LIMITE'; end if;
  if exists (select 1 from public.servicos where empresa = v_empresa and campo = v_campo and tipo = p ->> 'tipo' and status <> 'feito' and id <> (p ->> 'id')::uuid) then raise exception 'SERVICO_REPETIDO|%', v_numero; end if;
  insert into public.servicos (id, empresa, campo, safra, tipo, cultura, largura, contorno, dia)
    values ((p ->> 'id')::uuid, v_empresa, v_campo, p ->> 'safra', p ->> 'tipo', case when p ->> 'tipo' = 'plantio' then p ->> 'cultura' end, (p ->> 'largura')::numeric, v_geo, coalesce((p ->> 'dia')::date, current_date))
    on conflict (id) do nothing;
  if found then perform public.solo_audita('acesso', format('Programou %s no talhão %s', public.servico_nome(p ->> 'tipo'), v_numero)); end if;
end $$;
create function public.servico_excluir(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s public.servicos;
begin
  if not coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  delete from public.servicos where id = p_id and empresa = public.minha_empresa() returning * into s;
  if found then perform public.solo_audita('acesso', format('Excluiu o serviço %s, %s, com %s%% feito', public.servico_nome(s.tipo), lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído')), s.feito)); end if;
end $$;
-- ADM ou Editor encerra, ou reabre o que foi encerrado por engano
create function public.servico_encerrar(p_id uuid, p_feito boolean) returns void language plpgsql security definer set search_path = '' as $$
declare s public.servicos;
begin
  if not coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  update public.servicos set status = case when p_feito then 'feito' when inicio_em is null then 'programado' else 'parado' end, fim_em = case when p_feito then now() end, mudou_em = now()
    where id = p_id and empresa = public.minha_empresa() returning * into s;
  if not found then return; end if;
  if p_feito then delete from public.servicos_posicao where servico = p_id; end if;
  perform public.solo_audita('acesso', format('%s o serviço %s, %s', case when p_feito then 'Encerrou' else 'Reabriu' end, public.servico_nome(s.tipo), lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído'))));
end $$;
-- o celular de quem está no serviço manda como está, a cada poucos segundos
create function public.servico_enviar(p_id uuid, p_pintura text, p_feito integer, p_estado text, p_lng double precision default null, p_lat double precision default null) returns text language plpgsql security definer set search_path = '' as $$
declare s public.servicos; u public.perfis; v_novo text;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  if p_estado is null or p_estado not in ('andando', 'parado', 'feito') then raise exception 'SERVICO_ESTADO'; end if;
  select * into s from public.servicos where id = p_id and empresa = u.empresa for update;
  if not found then return 'sumiu'; end if;
  insert into public.servicos_pintura (servico, por, empresa, pintura) values (p_id, u.id, u.empresa, coalesce(p_pintura, ''))
    on conflict (servico, por) do update set pintura = excluded.pintura, mudou_em = now() where servicos_pintura.pintura is distinct from excluded.pintura;
  if p_estado = 'andando' and p_lng is not null and p_lat is not null and s.status <> 'feito' then
    insert into public.servicos_posicao (por, servico, empresa, nome, lng, lat) values (u.id, p_id, u.empresa, u.nome, p_lng, p_lat)
      on conflict (por) do update set servico = excluded.servico, nome = excluded.nome, lng = excluded.lng, lat = excluded.lat, mudou_em = now();
  elsif p_estado <> 'andando' then
    delete from public.servicos_posicao where por = u.id;
  end if;
  if s.status = 'feito' then return 'feito'; end if;
  -- quem para não para o serviço do colega que continua no talhão
  v_novo := case when p_estado = 'parado' and exists (select 1 from public.servicos_posicao where servico = p_id and mudou_em > now() - interval '5 minutes') then 'andando' else p_estado end;
  update public.servicos set status = v_novo, feito = greatest(feito, least(100, greatest(0, coalesce(p_feito, 0)))), inicio_em = coalesce(inicio_em, now()), fim_em = case when v_novo = 'feito' then now() end, mudou_em = now() where id = p_id;
  if s.status is distinct from v_novo then
    perform public.solo_audita('acesso', format('%s %s, %s%s', case v_novo when 'andando' then case when s.inicio_em is null then 'Começou' else 'Continuou' end when 'parado' then 'Parou' else 'Terminou' end, public.servico_nome(s.tipo), lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído')), case when v_novo = 'andando' then '' else format(', com %s%% feito', greatest(s.feito, coalesce(p_feito, 0))) end));
  end if;
  return 'ok';
end $$;
revoke execute on function public.servico_nome(text), public.servico_programar(jsonb), public.servico_excluir(uuid), public.servico_encerrar(uuid, boolean), public.servico_enviar(uuid, text, integer, text, double precision, double precision) from public, anon;
grant execute on function public.servico_programar(jsonb), public.servico_excluir(uuid), public.servico_encerrar(uuid, boolean), public.servico_enviar(uuid, text, integer, text, double precision, double precision) to authenticated;
alter publication supabase_realtime add table public.servicos;
alter publication supabase_realtime add table public.servicos_pintura;
alter publication supabase_realtime add table public.servicos_posicao;

-- a cópia da madrugada passa a levar os serviços, e a rotina encerra o que ficou aberto
create or replace function public.copiar_gestao(p_empresa text) returns bigint language plpgsql security definer set search_path = '' as $$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura'] loop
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
end $$;
create or replace function public.devolver_gestao(p_id bigint) returns integer language plpgsql security definer set search_path = '' as $$
declare c public.copias_gestao; t text; n int := 0; m int;
begin
  select * into c from public.copias_gestao where id = p_id;
  if not found then raise exception 'COPIA'; end if;
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura'] loop
    -- quem registrou pode já ter saído do sistema
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, case when x ? ''por'' and not exists (select 1 from auth.users w where w.id = (x ->> ''por'')::uuid) then x || ''{"por":null}'' else x end)).* from jsonb_array_elements($1) x on conflict do nothing', t) using c.dados -> t;
    get diagnostics m = row_count; n := n + m;
  end loop;
  return n;
end $$;

create or replace function public.rotina_diaria() returns void language plpgsql security definer set search_path = '' as $$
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
  -- telefone e e-mail de quem pediu só servem para devolver o acesso
  delete from public.recuperacoes where coalesce(respondido_em, em) < now() - interval '30 days';
end $$;
commit;
