-- O ADM passa a assistir: laudo, TV e plugins ficam com o Editor, que tem 4 vagas. E as entradas de colheita, que enchem os silos do painel. Rodar depois de 038.
begin;
CREATE OR REPLACE FUNCTION public.perfis_limite()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_grupo text[] := case when new.funcao in ('OPERADOR', 'TECNICO') then array['OPERADOR', 'TECNICO'] else array[new.funcao] end;
  v_max int := case when new.funcao = 'ADM' then 2 when new.funcao in ('EDITOR', 'VISITANTE') then 4 when new.funcao in ('OPERADOR', 'TECNICO') then 80 end;
begin
  if v_max is not null and new.excluir_em is null and new.empresa <> 'syncronag' and (new.vence_em is null or new.vence_em > now())
    and (tg_op = 'INSERT' or not old.funcao = any (v_grupo) or old.excluir_em is not null) then
    perform pg_advisory_xact_lock(hashtext('limite:' || new.empresa));
    if (select count(*) from public.perfis p where p.empresa = new.empresa and p.funcao = any (v_grupo) and p.excluir_em is null and (p.vence_em is null or p.vence_em > now()) and p.id <> new.id) >= v_max then
      raise exception 'LIMITE_%', v_grupo[1];
    end if;
  end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.cuida_do_solo()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) and public.plugin_ativo('solo')
$function$;
CREATE OR REPLACE FUNCTION public.cuida_da_tv()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) and public.plugin_ativo('tv')
$function$;
CREATE OR REPLACE FUNCTION public.tv_desligar(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_nome text;
begin
  if not coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) then raise exception 'TV_ACESSO'; end if;
  delete from public.tvs where id = p_id and empresa = public.minha_empresa() returning nome into v_nome;
  if found then perform public.solo_audita('acesso', 'TV desligada: ' || v_nome); end if;
end $function$;

-- cada carga ou fechamento de colheita. O silo sobe pela área; o número é a quantidade
create table public.colheitas (
  id uuid primary key,
  empresa text not null references public.empresas (codigo) on delete cascade,
  campo text not null check (length(campo) between 1 and 120),
  safra text not null check (length(safra) between 1 and 80),
  cultura text not null check (length(cultura) between 1 and 80),
  quantidade numeric(14, 2) not null check (quantidade > 0 and quantidade <= 100000000),
  unidade text not null check (length(unidade) between 1 and 12),
  area numeric(12, 2) not null check (area > 0 and area <= 1000000),
  data date not null,
  ordem uuid references public.ordens (id) on delete set null,
  por uuid references auth.users (id) on delete set null,
  por_nome text not null default '',
  criado_em timestamptz not null default now()
);
create index colheitas_empresa on public.colheitas (empresa, safra);
create index colheitas_ordem on public.colheitas (ordem);
create index colheitas_por on public.colheitas (por);
alter table public.colheitas enable row level security;
revoke all on public.colheitas from anon, authenticated;
grant select on public.colheitas to authenticated;
grant select, insert, update, delete on public.colheitas to service_role;
create policy "adm e editor veem colheitas" on public.colheitas for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR'));

create function public.colheita_lancar(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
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
  perform public.solo_audita('criou', format('Entrada de %s %s de %s, %s', public.os_num(c.quantidade), c.unidade, lower(coalesce(v_cultura, 'cultura excluída')), lower(left(v_talhao, 1)) || substr(v_talhao, 2)));
end $$;
create function public.colheita_excluir(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare c public.colheitas;
begin
  if not coalesce(public.pode_editar(), false) then raise exception 'COLHEITA_ACESSO'; end if;
  delete from public.colheitas where id = p_id and empresa = public.minha_empresa() returning * into c;
  if found then perform public.solo_audita('excluiu', format('Entrada de colheita de %s %s, de %s', public.os_num(c.quantidade), c.unidade, to_char(c.data, 'DD/MM/YYYY'))); end if;
end $$;
revoke execute on function public.colheita_lancar(uuid, jsonb), public.colheita_excluir(uuid) from public, anon, authenticated;
grant execute on function public.colheita_lancar(uuid, jsonb), public.colheita_excluir(uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas'] loop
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
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas'] loop
    -- quem registrou pode já ter saído do sistema
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, case when x ? ''por'' and not exists (select 1 from auth.users w where w.id = (x ->> ''por'')::uuid) then x || ''{"por":null}'' else x end)).* from jsonb_array_elements($1) x on conflict do nothing', t) using c.dados -> t;
    get diagnostics m = row_count; n := n + m;
  end loop;
  return n;
end $function$;

-- o painel mostra na hora o que acontece. Quem pode ler continua sendo só o ADM da empresa e o suporte
alter publication supabase_realtime add table public.colheitas, public.auditoria;
commit;
