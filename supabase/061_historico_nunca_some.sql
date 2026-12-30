-- O histórico do talhão nunca some: apagar um talhão que já teve ordem, serviço, análise, colheita ou plantio vira arquivar.
-- Vale também para versões antigas do aplicativo e para o que foi apagado sem internet e chegou depois.
-- Não dá erro para quem envia: o aparelho recebe o talhão de volta, arquivado.

create or replace function public.talhao_tem_historico(p_empresa text, p_campo text) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.ordens where empresa = p_empresa and campo = p_campo)
    or exists (select 1 from public.servicos where empresa = p_empresa and campo = p_campo)
    or exists (select 1 from public.solo_amostras where empresa = p_empresa and campo = p_campo)
    or exists (select 1 from public.solo_tratos where empresa = p_empresa and campo = p_campo)
    or exists (select 1 from public.colheitas where empresa = p_empresa and campo = p_campo)
    or exists (select 1 from public.tonel_movimentos where empresa = p_empresa and campo = p_campo)
    or exists (select 1 from public.maps_items where empresa = p_empresa and kind = 'plantings' and starts_with(id, p_campo || '|') and not deleted
      and (coalesce(data ->> 'planted', '') <> '' or coalesce(data ->> 'harvest', '') <> '' or coalesce(data ->> 'yield', '') <> '' or coalesce(data ->> 'notes', '') <> '' or coalesce(data ->> 'variety', '') <> ''))
$$;
revoke all on function public.talhao_tem_historico(text, text) from public, anon, authenticated;

create or replace function public.maps_items_protege() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_dia text := to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'); v_campo text;
begin
  if new.kind = 'fields' then
    if public.talhao_tem_historico(old.empresa, old.id) then
      new.deleted := false;
      new.data := case when old.data ? 'arquivado' then old.data else old.data || jsonb_build_object('arquivado', v_dia) end;
    end if;
  elsif new.kind = 'plantings' then
    v_campo := split_part(old.id, '|', 1);
    -- a cultura de cada safra fica com o talhão arquivado
    if exists (select 1 from public.maps_items where empresa = old.empresa and kind = 'fields' and id = v_campo and not deleted and data ? 'arquivado')
      and exists (select 1 from public.maps_items where empresa = old.empresa and kind = 'seasons' and id = split_part(old.id, '|', 2) and not deleted) then
      new.deleted := false;
      new.data := old.data;
    end if;
  elsif new.kind = 'farms' then
    if old.id = 'principal' then
      -- a fazenda do contrato não é excluída por ninguém da empresa
      new.deleted := false;
      new.data := old.data;
    elsif exists (select 1 from public.maps_items f where f.empresa = old.empresa and f.kind = 'fields' and f.data ->> 'farmId' = old.id and not f.deleted and public.talhao_tem_historico(old.empresa, f.id)) then
      new.deleted := false;
      new.data := case when old.data ? 'arquivada' then old.data else old.data || jsonb_build_object('arquivada', v_dia) end;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.maps_items_protege() from public, anon, authenticated;

-- as culturas que saíram um instante antes, no mesmo envio, voltam junto com o talhão
create or replace function public.maps_items_traz_culturas() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  update public.maps_items p set deleted = false, data = l.data
    from (select distinct on (item) item, data from public.maps_lixeira where empresa = new.empresa and kind = 'plantings' and starts_with(item, new.id || '|') and em > now() - interval '10 minutes' order by item, id desc) l
    where p.empresa = new.empresa and p.kind = 'plantings' and p.id = l.item and p.deleted
      and exists (select 1 from public.maps_items s where s.empresa = new.empresa and s.kind = 'seasons' and s.id = split_part(p.id, '|', 2) and not s.deleted);
  return null;
end $$;
revoke all on function public.maps_items_traz_culturas() from public, anon, authenticated;

drop trigger if exists maps_items_protege on public.maps_items;
create trigger maps_items_protege before update on public.maps_items for each row when (new.deleted and not old.deleted) execute function public.maps_items_protege();
-- depois dos outros (ordem alfabética), para a lixeira já ter a cópia
drop trigger if exists maps_items_z_culturas on public.maps_items;
create trigger maps_items_z_culturas after update on public.maps_items for each row
  when (new.kind = 'fields' and not new.deleted and new.data ? 'arquivado' and not old.data ? 'arquivado') execute function public.maps_items_traz_culturas();
