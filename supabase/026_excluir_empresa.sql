-- Excluir uma empresa que já lançou ordem com produto do estoque falhava: o banco tentava apagar o estoque antes da ordem.
-- Rodar depois de 025.
begin;
create function public.empresa_sai() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.estoque_movimentos where empresa = old.codigo;
  delete from public.ordens where empresa = old.codigo;
  return old;
end $$;
revoke execute on function public.empresa_sai() from public, anon, authenticated;
create trigger empresa_sai before delete on public.empresas for each row execute function public.empresa_sai();
commit;
