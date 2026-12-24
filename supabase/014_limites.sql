-- Limite por empresa: 2 administradores e 2 editores. As outras funções ainda não têm limite. Rodar depois de 013.
begin;
-- no banco, e não só na tela: dois pedidos ao mesmo tempo também respeitam. Bloqueado conta; em exclusão, não
create function public.perfis_limite() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.funcao in ('ADM', 'EDITOR') and new.excluir_em is null and new.empresa <> 'syncronag'
    and (tg_op = 'INSERT' or old.funcao <> new.funcao or old.excluir_em is not null) then
    perform pg_advisory_xact_lock(hashtext('limite:' || new.empresa));
    if (select count(*) from public.perfis p where p.empresa = new.empresa and p.funcao = new.funcao and p.excluir_em is null and p.id <> new.id) >= 2 then
      raise exception 'LIMITE_%', new.funcao;
    end if;
  end if;
  return new;
end $$;
create trigger perfis_limite before insert or update of funcao, excluir_em on public.perfis for each row execute function public.perfis_limite();
commit;
