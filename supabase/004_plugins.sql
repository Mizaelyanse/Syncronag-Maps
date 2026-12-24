-- Plugins por empresa: o ADM pede, o suporte libera. Rodar depois de 003.
begin;

create table public.plugins (
  empresa text not null references public.empresas (codigo),
  plugin text not null check (plugin ~ '^[a-z]+(-[a-z]+)*$' and length(plugin) <= 40),
  status text not null check (status in ('pedido', 'ativo', 'inativo')),
  pedido_por text,
  alterado_em timestamptz not null default now(),
  primary key (empresa, plugin)
);
alter table public.plugins enable row level security;
revoke all on public.plugins from anon, authenticated;
grant select on public.plugins to authenticated;
grant select, insert, update on public.plugins to service_role;
create policy "ver plugins" on public.plugins for select to authenticated
  using ((select public.meu_papel()) = 'SUPORTE' or empresa = (select public.minha_empresa()));

create function public.plugin_ativo(nome text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.plugins where empresa = public.minha_empresa() and plugin = nome and status = 'ativo')
$$;
revoke execute on function public.plugin_ativo(text) from public, anon;
grant execute on function public.plugin_ativo(text) to authenticated;

create or replace function public.meu_perfil() returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'trocarSenha', p.trocar_senha,
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa and not e.excluida
$$;

-- Registros criados por plugins ficam à parte: versões antigas do aplicativo não conhecem esses tipos.
create table public.maps_plugin_items (
  empresa text not null references public.empresas (codigo),
  kind text not null check (kind in ('places')),
  id text not null check (length(id) between 1 and 120),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 200000),
  deleted boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (empresa, kind, id)
);
create index maps_plugin_items_changes on public.maps_plugin_items (empresa, updated_at);
alter table public.maps_plugin_items enable row level security;
revoke all on public.maps_plugin_items from anon, authenticated;
grant select, insert, update on public.maps_plugin_items to authenticated;
create policy "ver da empresa" on public.maps_plugin_items for select to authenticated using (empresa = (select public.minha_empresa()));
create policy "adm cria" on public.maps_plugin_items for insert to authenticated
  with check (empresa = (select public.minha_empresa()) and (select public.meu_papel()) = 'ADM' and (select public.plugin_ativo('locais')));
create policy "adm altera" on public.maps_plugin_items for update to authenticated
  using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) = 'ADM' and (select public.plugin_ativo('locais')))
  with check (empresa = (select public.minha_empresa()) and (select public.meu_papel()) = 'ADM' and (select public.plugin_ativo('locais')));
alter publication supabase_realtime add table public.maps_plugin_items;

create or replace function public.maps_items_audita() returns trigger language plpgsql security definer set search_path = '' as $$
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
  elsif new.kind = 'fields' then v_alvo := 'Talhão ' || coalesce(base ->> 'number', '');
  else v_alvo := case new.kind when 'farms' then 'Fazenda ' when 'seasons' then 'Safra ' when 'places' then 'Local ' else 'Cultura ' end || coalesce(base ->> 'name', '');
  end if;

  select p.id, p.nome, p.papel into eu from public.perfis p where p.id = auth.uid();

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
  values (new.empresa, eu.id, coalesce(eu.nome, 'Servidor'), coalesce(eu.papel, 'SUPORTE'), v_tipo, left(v_alvo, 200), v_item, v_antes, v_depois);
  return null;
end $$;
create trigger maps_plugin_items_touch before insert or update on public.maps_plugin_items for each row execute function public.maps_items_touch();
create trigger maps_plugin_items_audita after insert or update on public.maps_plugin_items for each row execute function public.maps_items_audita();

-- quem já usava a gravação de trajeto pelo celular continua com ela
insert into public.plugins (empresa, plugin, status) select codigo, 'trajeto', 'ativo' from public.empresas where codigo <> 'syncronag';

commit;
