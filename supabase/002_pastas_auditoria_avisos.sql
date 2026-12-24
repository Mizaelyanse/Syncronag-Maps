-- Pasta da empresa: ficha completa, exclusão reversível, avisos e auditoria. Rodar depois de schema.sql.
begin;

alter table public.empresas
  add column cnpj text not null default '' check (length(cnpj) <= 20),
  add column cargo text not null default '' check (length(cargo) <= 60),
  add column email text not null default '' check (length(email) <= 120),
  add column observacoes text not null default '' check (length(observacoes) <= 2000),
  add column excluida boolean not null default false;

create or replace function public.minha_empresa() returns text language sql stable security definer set search_path = '' as $$
  select p.empresa from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa and not e.excluida
$$;
create or replace function public.meu_papel() returns text language sql stable security definer set search_path = '' as $$
  select p.papel from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa and not e.excluida
$$;
create or replace function public.meu_perfil() returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'trocarSenha', p.trocar_senha)
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa and not e.excluida
$$;

-- a ficha tem observações internas: só o suporte lê
drop policy "ver empresas" on public.empresas;
create policy "suporte ve empresas" on public.empresas for select to authenticated using ((select public.meu_papel()) = 'SUPORTE');

-- ---------- Auditoria ----------
create table public.auditoria (
  id bigint generated always as identity primary key,
  empresa text not null references public.empresas (codigo),
  em timestamptz not null default now(),
  por uuid,
  por_nome text not null,
  papel text not null,
  tipo text not null check (tipo in ('criou', 'alterou', 'excluiu', 'acesso', 'entrou')),
  alvo text not null,
  item text,
  antes jsonb,
  depois jsonb
);
create index auditoria_empresa on public.auditoria (empresa, em desc);
create index auditoria_item on public.auditoria (empresa, item, id desc);
alter table public.auditoria enable row level security;
revoke all on public.auditoria from anon, authenticated;
grant select on public.auditoria to authenticated;
grant select, insert on public.auditoria to service_role;
create policy "ver auditoria" on public.auditoria for select to authenticated
  using ((select public.meu_papel()) = 'SUPORTE' or ((select public.meu_papel()) = 'ADM' and empresa = (select public.minha_empresa())));

-- o que interessa ler: contorno e trajeto viram só uma marca de que mudaram, e a cultura vai pelo nome
create function public.auditoria_resumo(p_empresa text, d jsonb) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_strip_nulls((d - 'id' - 'farmId' - 'geometry' - 'route' - 'cropId') || jsonb_build_object(
    'contorno', md5((d -> 'geometry')::text),
    'trajeto', md5((d -> 'route')::text),
    'cultura', case when d ? 'cropId' then coalesce((select c.data ->> 'name' from public.maps_items c where c.empresa = p_empresa and c.kind = 'crops' and c.id = d ->> 'cropId'), d ->> 'cropId') end))
$$;

create function public.maps_items_audita() returns trigger language plpgsql security definer set search_path = '' as $$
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
  else v_alvo := case new.kind when 'farms' then 'Fazenda ' when 'seasons' then 'Safra ' else 'Cultura ' end || coalesce(base ->> 'name', '');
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
create trigger maps_items_audita after insert or update on public.maps_items for each row execute function public.maps_items_audita();

create function public.registrar_entrada(aplicativo boolean) returns void language sql security definer set search_path = '' as $$
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo)
  select p.empresa, p.id, p.nome, p.papel, 'entrou', case when aplicativo then 'Aplicativo Android' else 'Site' end
  from public.perfis p
  where p.id = (select auth.uid()) and public.minha_empresa() is not null
    and not exists (select 1 from public.auditoria a where a.por = p.id and a.tipo = 'entrou' and a.em > now() - interval '1 minute')
$$;

-- ---------- Avisos ----------
create table public.avisos (
  id uuid primary key default gen_random_uuid(),
  empresa text not null references public.empresas (codigo),
  titulo text not null check (length(titulo) between 1 and 100),
  texto text not null check (length(texto) between 1 and 2000),
  para text not null default 'TODOS' check (para in ('TODOS', 'ADM')),
  por_nome text not null,
  em timestamptz not null default now()
);
create index avisos_empresa on public.avisos (empresa, em desc);
create table public.avisos_lidos (
  aviso uuid not null references public.avisos (id) on delete cascade,
  usuario uuid not null references public.perfis (id) on delete cascade,
  em timestamptz not null default now(),
  primary key (aviso, usuario)
);
create index avisos_lidos_usuario on public.avisos_lidos (usuario);
alter table public.avisos enable row level security;
alter table public.avisos_lidos enable row level security;
revoke all on public.avisos, public.avisos_lidos from anon, authenticated;
grant select on public.avisos to authenticated;
grant select, insert on public.avisos_lidos to authenticated;
grant select, insert on public.avisos to service_role;
create policy "ver avisos" on public.avisos for select to authenticated
  using ((select public.meu_papel()) = 'SUPORTE' or (empresa = (select public.minha_empresa()) and (para = 'TODOS' or (select public.meu_papel()) = 'ADM')));
create policy "ver leituras" on public.avisos_lidos for select to authenticated
  using (usuario = (select auth.uid()) or (select public.meu_papel()) = 'SUPORTE');
create policy "marcar leitura" on public.avisos_lidos for insert to authenticated
  with check (usuario = (select auth.uid()) and exists (select 1 from public.avisos a where a.id = aviso));
alter publication supabase_realtime add table public.avisos;

revoke execute on function public.auditoria_resumo(text, jsonb), public.maps_items_audita(), public.maps_items_touch(), public.registrar_entrada(boolean) from public, anon, authenticated;
grant execute on function public.registrar_entrada(boolean) to authenticated;

commit;
