-- O Editor cria os tonéis e registra o que entra e o que sai. O administrador só vê. Rodar depois de 042.
begin;
drop policy "só o adm" on public.toneis;
create policy "adm e editor veem toneis" on public.toneis for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR'));
create policy "editor cria toneis" on public.toneis for insert to authenticated with check (empresa = (select public.minha_empresa()) and (select public.pode_editar()));
create policy "editor muda toneis" on public.toneis for update to authenticated using (empresa = (select public.minha_empresa()) and (select public.pode_editar())) with check (empresa = (select public.minha_empresa()) and (select public.pode_editar()));
create policy "editor exclui toneis" on public.toneis for delete to authenticated using (empresa = (select public.minha_empresa()) and (select public.pode_editar()));
-- totais, em quilos. Só as entradas e saídas mexem neles
alter table public.toneis add column entrou numeric(16, 1) not null default 0, add column saiu numeric(16, 1) not null default 0;

create table public.tonel_movimentos (
  id uuid primary key,
  tonel uuid not null references public.toneis (id) on delete cascade,
  empresa text not null references public.empresas (codigo) on delete cascade,
  tipo text not null check (tipo in ('entrada', 'saida')),
  quantidade numeric(14, 1) not null check (quantidade > 0 and quantidade <= 1000000000),
  data date not null,
  observacao text not null default '' check (length(observacao) <= 120),
  -- veio de uma entrada de colheita: some junto com ela
  colheita uuid references public.colheitas (id) on delete cascade,
  por uuid references auth.users (id) on delete set null,
  por_nome text not null default '',
  criado_em timestamptz not null default now()
);
create index tonel_movimentos_tonel on public.tonel_movimentos (tonel, criado_em desc);
create index tonel_movimentos_empresa on public.tonel_movimentos (empresa);
create index tonel_movimentos_colheita on public.tonel_movimentos (colheita);
create index tonel_movimentos_por on public.tonel_movimentos (por);
alter table public.tonel_movimentos enable row level security;
revoke all on public.tonel_movimentos from anon, authenticated;
grant select on public.tonel_movimentos to authenticated;
grant select, insert, update, delete on public.tonel_movimentos to service_role;
create policy "adm e editor veem movimentos" on public.tonel_movimentos for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR'));

create function public.tonel_soma() returns trigger language plpgsql security definer set search_path = '' as $$
declare t public.toneis; m public.tonel_movimentos; v numeric;
begin
  if tg_op = 'INSERT' then m := new; v := new.quantidade; else m := old; v := -old.quantidade; end if;
  -- a cópia de segurança traz o tonel já com os totais
  if current_setting('app.devolve', true) = '1' then return null; end if;
  update public.toneis set entrou = entrou + case when m.tipo = 'entrada' then v else 0 end, saiu = saiu + case when m.tipo = 'saida' then v else 0 end, mudou_em = now() where id = m.tonel returning * into t;
  if found and t.entrou - t.saiu < -0.05 then raise exception 'TONEL_FALTA|%', public.os_num(greatest(0, t.entrou - t.saiu - v * case when m.tipo = 'entrada' then 1 else -1 end)); end if;
  if found and tg_op = 'INSERT' and m.tipo = 'entrada' and t.entrou - t.saiu > t.capacidade + 0.05 then raise exception 'TONEL_CHEIO|%', public.os_num(greatest(0, t.capacidade - (t.entrou - t.saiu - v))); end if;
  return null;
end $$;
create trigger tonel_soma after insert or delete on public.tonel_movimentos for each row execute function public.tonel_soma();

create function public.tonel_mover(p_id uuid, p_tonel uuid, p_tipo text, p_quilos numeric, p_data date, p_observacao text default '', p_colheita uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); t public.toneis; v_nome text;
begin
  if v_empresa is null or not coalesce(public.pode_editar(), false) then raise exception 'TONEL_ACESSO'; end if;
  if exists (select 1 from public.tonel_movimentos where id = p_id) then return; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'TONEL_DATA'; end if;
  if p_quilos is null or not (p_quilos > 0) then raise exception 'TONEL_VALOR'; end if;
  select * into t from public.toneis where id = p_tonel and empresa = v_empresa for update;
  if not found or t.origem <> 'manual' then raise exception 'TONEL_SUMIU'; end if;
  if p_colheita is not null and not exists (select 1 from public.colheitas where id = p_colheita and empresa = v_empresa) then raise exception 'TONEL_ACESSO'; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, observacao, colheita, por, por_nome) values (p_id, p_tonel, v_empresa, p_tipo, round(p_quilos, 1), p_data, left(btrim(coalesce(p_observacao, '')), 120), p_colheita, auth.uid(), v_nome);
  perform public.solo_audita('acesso', format('%s de %s kg %s %s', case p_tipo when 'entrada' then 'Entrada' else 'Saída' end, public.os_num(round(p_quilos, 1)), case p_tipo when 'entrada' then 'em' else 'de' end, t.nome));
end $$;
create function public.tonel_desfazer(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m public.tonel_movimentos;
begin
  if not coalesce(public.pode_editar(), false) then raise exception 'TONEL_ACESSO'; end if;
  -- o que veio da colheita se desfaz na entrada da colheita
  delete from public.tonel_movimentos where id = p_id and empresa = public.minha_empresa() and colheita is null returning * into m;
  if found then perform public.solo_audita('excluiu', format('%s de %s kg, %s', case m.tipo when 'entrada' then 'Entrada' else 'Saída' end, public.os_num(m.quantidade), coalesce((select nome from public.toneis where id = m.tonel), ''))); end if;
end $$;
revoke execute on function public.tonel_soma(), public.tonel_mover(uuid, uuid, text, numeric, date, text, uuid), public.tonel_desfazer(uuid) from public, anon, authenticated;
grant execute on function public.tonel_mover(uuid, uuid, text, numeric, date, text, uuid), public.tonel_desfazer(uuid) to authenticated;

-- o que o administrador já tinha criado continua, com a quantidade como primeira entrada
insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, observacao) select gen_random_uuid(), id, empresa, 'entrada', least(quantidade, capacidade), current_date, 'Quantidade inicial' from public.toneis where origem = 'manual' and not oculto and quantidade > 0;
update public.toneis set quantidade = 0 where quantidade > 0;
delete from public.toneis where oculto;
update public.toneis set origem = 'manual', ref = null where origem = 'cultura';
CREATE OR REPLACE FUNCTION public.colheita_lancar(p_id uuid, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); v_nome text; v_talhao text; c public.colheitas; v_cultura text;
begin
  if v_empresa is null or not coalesce(public.pode_editar(), false) then raise exception 'COLHEITA_ACESSO'; end if;
  if exists (select 1 from public.colheitas where id = p_id) then return; end if;
  v_talhao := public.solo_talhao(v_empresa, p ->> 'campo');
  if v_talhao is null then raise exception 'SOLO_TALHAO'; end if;
  if (p ->> 'data')::date > current_date + 1 then raise exception 'COLHEITA_DATA'; end if;
  if (p ->> 'ordem') is not null and not exists (select 1 from public.ordens where id = (p ->> 'ordem')::uuid and empresa = v_empresa) then p := p - 'ordem'; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.colheitas (id, empresa, campo, safra, cultura, quantidade, unidade, area, data, ordem, por, por_nome)
  values (p_id, v_empresa, p ->> 'campo', p ->> 'safra', p ->> 'cultura', (p ->> 'quantidade')::numeric, p ->> 'unidade', (p ->> 'area')::numeric, (p ->> 'data')::date, (p ->> 'ordem')::uuid, auth.uid(), v_nome) returning * into c;
  select data ->> 'name' into v_cultura from public.maps_items where empresa = v_empresa and kind = 'crops' and id = c.cultura;
  if p ->> 'tonel' is not null then perform public.tonel_mover(gen_random_uuid(), (p ->> 'tonel')::uuid, 'entrada', (p ->> 'quilos')::numeric, c.data, left('Colheita, ' || lower(left(v_talhao, 1)) || substr(v_talhao, 2), 120), c.id); end if;
  perform public.solo_audita('criou', format('Entrada de %s %s de %s, %s', public.os_num(c.quantidade), c.unidade, lower(coalesce(v_cultura, 'cultura excluída')), lower(left(v_talhao, 1)) || substr(v_talhao, 2)));
end $function$;
CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'toneis', 'tonel_movimentos'] loop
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
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'toneis', 'tonel_movimentos'] loop
    -- quem registrou pode já ter saído do sistema
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, case when x ? ''por'' and not exists (select 1 from auth.users w where w.id = (x ->> ''por'')::uuid) then x || ''{"por":null}'' else x end)).* from jsonb_array_elements($1) x on conflict do nothing', t) using c.dados -> t;
    get diagnostics m = row_count; n := n + m;
  end loop;
  return n;
end $function$;
-- uma ordem nunca tem duas missões
drop index public.servicos_ordem;
create unique index servicos_ordem on public.servicos (ordem);
alter publication supabase_realtime add table public.tonel_movimentos;
commit;
