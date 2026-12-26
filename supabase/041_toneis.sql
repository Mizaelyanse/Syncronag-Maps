-- Silos e tonéis do painel do administrador: ele cria, nomeia, escolhe o tipo e diz quanto cabe. Rodar depois de 040.
begin;
create table public.toneis (
  id uuid primary key default gen_random_uuid(),
  empresa text not null default public.minha_empresa() references public.empresas (codigo) on delete cascade,
  nome text not null check (length(btrim(nome)) between 1 and 40),
  tipo text not null check (tipo in ('colheita', 'combustivel', 'leite', 'beneficiamento')),
  -- quilos. Vazio só no silo automático que o administrador tirou do painel
  capacidade numeric(14, 1) check (capacidade > 0 and capacidade <= 1000000000),
  -- de onde vem o que está dentro: digitado, das entradas de uma cultura ou do saldo de um produto do estoque
  origem text not null default 'manual' check (origem in ('manual', 'cultura', 'estoque')),
  ref text check (length(ref) <= 80),
  quantidade numeric(14, 1) not null default 0 check (quantidade >= 0 and quantidade <= 1000000000),
  oculto boolean not null default false,
  criado_em timestamptz not null default now(),
  mudou_em timestamptz not null default now(),
  check ((origem = 'manual') = (ref is null)),
  check (oculto or capacidade is not null)
);
create index toneis_empresa on public.toneis (empresa, criado_em);
create unique index toneis_oculto on public.toneis (empresa, ref) where oculto;
alter table public.toneis enable row level security;
revoke all on public.toneis from anon, authenticated;
grant select, delete on public.toneis to authenticated;
grant insert (id, nome, tipo, capacidade, origem, ref, quantidade, oculto), update (nome, tipo, capacidade, origem, ref, quantidade, oculto) on public.toneis to authenticated;
grant select, insert, update, delete on public.toneis to service_role;
create policy "só o adm" on public.toneis for all to authenticated using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) = 'ADM') with check (empresa = (select public.minha_empresa()) and (select public.meu_papel()) = 'ADM');

create function public.toneis_registro() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if not old.oculto then perform public.solo_audita('excluiu', 'Silo ou tonel ' || old.nome); end if;
    return old;
  end if;
  new.nome := btrim(new.nome); new.mudou_em := now();
  if tg_op = 'INSERT' then
    new.empresa := public.minha_empresa();
    if (select count(*) from public.toneis where empresa = new.empresa and not oculto) >= 24 and not new.oculto then raise exception 'TONEL_LIMITE'; end if;
    perform public.solo_audita(case when new.oculto then 'excluiu' else 'criou' end, 'Silo ou tonel ' || new.nome);
  elsif new.nome <> old.nome then perform public.solo_audita('alterou', format('Silo ou tonel %s, agora %s', old.nome, new.nome));
  elsif (new.quantidade, new.capacidade, new.tipo, new.origem, new.ref) is distinct from (old.quantidade, old.capacidade, old.tipo, old.origem, old.ref) then perform public.solo_audita('alterou', 'Silo ou tonel ' || new.nome);
  end if;
  return new;
end $$;
revoke execute on function public.toneis_registro() from public, anon, authenticated;
create trigger toneis_registro before insert or update or delete on public.toneis for each row execute function public.toneis_registro();
CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'toneis'] loop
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
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'toneis'] loop
    -- quem registrou pode já ter saído do sistema
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, case when x ? ''por'' and not exists (select 1 from auth.users w where w.id = (x ->> ''por'')::uuid) then x || ''{"por":null}'' else x end)).* from jsonb_array_elements($1) x on conflict do nothing', t) using c.dados -> t;
    get diagnostics m = row_count; n := n + m;
  end loop;
  return n;
end $function$;
alter publication supabase_realtime add table public.toneis;
commit;
