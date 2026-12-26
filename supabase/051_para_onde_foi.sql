-- Para onde foi: leite e colheita saem para um armazém cadastrado, e a ração para um lugar da fazenda. Rodar depois de 050.
begin;
create table public.armazens (
  id uuid primary key default gen_random_uuid(),
  empresa text not null default public.minha_empresa() references public.empresas (codigo) on delete cascade,
  nome text not null check (length(btrim(nome)) between 2 and 80),
  cidade text not null default '' check (length(cidade) <= 80),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index armazens_nome on public.armazens (empresa, lower(btrim(nome)));
alter table public.armazens enable row level security;
revoke all on public.armazens from anon, authenticated;
grant select, delete, insert (id, nome, cidade), update (nome, cidade, ativo) on public.armazens to authenticated;
grant select, insert, update, delete on public.armazens to service_role;
-- o operador vê os nomes só se tiver um tonel liberado
create function public.usa_toneis() returns boolean language sql stable security definer set search_path = '' as $$
  select public.plugin_ativo('toneis') and (coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) or exists (select 1 from public.toneis where empresa = public.minha_empresa() and (select auth.uid()) = any(liberados)))
$$;
create policy "ve armazens" on public.armazens for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.usa_toneis()));
create policy "editor cria armazens" on public.armazens for insert to authenticated with check (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and (select public.plugin_ativo('toneis')));
create policy "editor muda armazens" on public.armazens for update to authenticated using (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and (select public.plugin_ativo('toneis'))) with check (empresa = (select public.minha_empresa()));
create policy "editor exclui armazens" on public.armazens for delete to authenticated using (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and (select public.plugin_ativo('toneis')));
create function public.armazens_registro() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then perform public.solo_audita('excluiu', 'Armazém ' || old.nome); return old; end if;
  new.nome := btrim(new.nome); new.cidade := btrim(new.cidade);
  if tg_op = 'INSERT' then
    if (select count(*) from public.armazens where empresa = new.empresa) >= 200 then raise exception 'ARMAZEM_LIMITE'; end if;
    perform public.solo_audita('criou', 'Armazém ' || new.nome);
  elsif new is distinct from old then perform public.solo_audita('alterou', 'Armazém ' || old.nome || case when new.nome <> old.nome then ', agora ' || new.nome when new.ativo <> old.ativo then case when new.ativo then ', ativado' else ', desativado' end else '' end); end if;
  return new;
end $$;
create trigger armazens_registro before insert or update or delete on public.armazens for each row execute function public.armazens_registro();

-- o nome fica na saída: o histórico não muda se o cadastro mudar
alter table public.tonel_movimentos add column armazem uuid references public.armazens (id) on delete set null, add column destino text not null default '' check (length(destino) <= 80);
create index tonel_movimentos_armazem on public.tonel_movimentos (armazem);
-- lugares da fazenda que já foram usados, na ração ou em uma ordem de serviço
create function public.lugares_da_fazenda() returns table (nome text) language sql stable security definer set search_path = '' as $$
  select min(x.nome) from (select m.destino nome from public.tonel_movimentos m join public.toneis t on t.id = m.tonel where m.empresa = public.minha_empresa() and t.tipo = 'beneficiamento' and m.destino <> '' union all select o.local from public.ordens o where o.empresa = public.minha_empresa() and o.local is not null) x
  where public.usa_toneis() group by lower(btrim(x.nome)) order by 1 limit 300
$$;
drop function public.tonel_mover(uuid, uuid, text, numeric, date, text, uuid, numeric, uuid, text, text);
CREATE FUNCTION public.tonel_mover(p_id uuid, p_tonel uuid, p_tipo text, p_quilos numeric, p_data date, p_observacao text DEFAULT ''::text, p_colheita uuid DEFAULT NULL::uuid, p_preco numeric DEFAULT NULL::numeric, p_maquina uuid DEFAULT NULL::uuid, p_fornecedor text DEFAULT ''::text, p_nota text DEFAULT ''::text, p_armazem uuid DEFAULT NULL::uuid, p_destino text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); t public.toneis; v_nome text; v_frota text := ''; v_destino text := '';
begin
  if v_empresa is null or not public.plugin_ativo('toneis') then raise exception 'TONEL_ACESSO'; end if;
  if exists (select 1 from public.tonel_movimentos where id = p_id) then return; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'TONEL_DATA'; end if;
  if p_quilos is null or not (p_quilos > 0) then raise exception 'TONEL_VALOR'; end if;
  select * into t from public.toneis where id = p_tonel and empresa = v_empresa for update;
  -- o operador só tira, só do que o Editor liberou, e com a data de hoje
  if not coalesce(public.pode_editar(), false) then
    if not found or p_tipo <> 'saida' or not coalesce(auth.uid() = any(t.liberados), false) or p_colheita is not null or not exists (select 1 from public.perfis where id = auth.uid() and funcao in ('OPERADOR', 'TECNICO')) then raise exception 'TONEL_ACESSO'; end if;
    p_data := (now() at time zone 'America/Sao_Paulo')::date;
  end if;
  if t.id is null or t.origem <> 'manual' then raise exception 'TONEL_SUMIU'; end if;
  if p_colheita is not null and not exists (select 1 from public.colheitas where id = p_colheita and empresa = v_empresa) then raise exception 'TONEL_ACESSO'; end if;
  if p_tipo = 'entrada' then
    p_maquina := null; p_armazem := null;
    if t.tipo = 'combustivel' and p_preco is null or p_preco <= 0 then raise exception 'TONEL_PRECO'; end if;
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
    if t.tipo = 'beneficiamento' then
      v_destino := left(btrim(regexp_replace(coalesce(p_destino, ''), '\s+', ' ', 'g')), 80);
      if v_destino = '' and (not coalesce(public.pode_editar(), false) or btrim(coalesce(p_observacao, '')) = '') then raise exception 'TONEL_DESTINO'; end if;
      -- "curral" e "Curral" são o mesmo lugar
      v_destino := coalesce((select l.nome from public.lugares_da_fazenda() l where lower(l.nome) = lower(v_destino) limit 1), upper(left(v_destino, 1)) || substr(v_destino, 2));
    end if;
  end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, observacao, colheita, maquina, maquina_nome, armazem, destino, fornecedor, nota, por, por_nome) values (p_id, p_tonel, v_empresa, p_tipo, round(p_quilos, 1), p_data, left(btrim(coalesce(p_observacao, '')), 120), p_colheita, p_maquina, left(v_frota, 140), p_armazem, v_destino, left(btrim(coalesce(p_fornecedor, '')), 80), left(btrim(coalesce(p_nota, '')), 40), auth.uid(), v_nome);
  if p_preco is not null then insert into public.tonel_custos (movimento, empresa, preco) values (p_id, v_empresa, p_preco); end if;
  perform public.tonel_custeia(p_tonel);
  perform public.solo_audita('acesso', format('%s de %s %s %s %s%s', case p_tipo when 'entrada' then 'Entrada' else 'Saída' end, public.os_num(round(p_quilos, 1)), public.tonel_medida(t.tipo), case p_tipo when 'entrada' then 'em' else 'de' end, t.nome, case when p_preco is not null then ', a ' || public.reais(p_preco) when v_frota || v_destino <> '' then ', para ' || v_frota || v_destino else '' end));
end $function$;
CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos'] loop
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
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos'] loop
    -- quem registrou pode já ter saído do sistema
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, case when x ? ''por'' and not exists (select 1 from auth.users w where w.id = (x ->> ''por'')::uuid) then x || ''{"por":null}'' else x end)).* from jsonb_array_elements($1) x on conflict do nothing', t) using c.dados -> t;
    get diagnostics m = row_count; n := n + m;
  end loop;
  return n;
end $function$;
revoke execute on function public.armazens_registro(), public.tonel_mover(uuid, uuid, text, numeric, date, text, uuid, numeric, uuid, text, text, uuid, text), public.lugares_da_fazenda(), public.usa_toneis() from public, anon, authenticated;
grant execute on function public.tonel_mover(uuid, uuid, text, numeric, date, text, uuid, numeric, uuid, text, text, uuid, text), public.lugares_da_fazenda(), public.usa_toneis() to authenticated;
commit;
