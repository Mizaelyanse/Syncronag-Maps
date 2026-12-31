-- Todo tonel tem uma empresa: de quem se compra, para quem se vende, ou a própria fazenda. Os que já existem continuam, e o aplicativo pede para completar.
alter table public.toneis add column if not exists armazem uuid references public.armazens (id) on delete set null;
alter table public.toneis add column if not exists proprio boolean not null default false;
grant select (armazem, proprio), insert (armazem, proprio), update (armazem, proprio) on public.toneis to authenticated;
/* a empresa é desta fazenda, e quem tem empresa não é produção própria */
create or replace function public.toneis_empresa() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.armazem is not null and (tg_op = 'INSERT' or new.armazem is distinct from old.armazem) then
    if not exists (select 1 from public.armazens a where a.id = new.armazem and a.empresa = coalesce(new.empresa, public.minha_empresa()) and a.ativo) then raise exception 'TONEL_EMPRESA'; end if;
  end if;
  if new.armazem is not null then new.proprio := false; end if;
  return new;
end $$;
revoke all on function public.toneis_empresa() from public, anon, authenticated;
drop trigger if exists toneis_z_empresa on public.toneis;
create trigger toneis_z_empresa before insert or update on public.toneis for each row execute function public.toneis_empresa();
