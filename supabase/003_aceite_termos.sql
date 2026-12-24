-- Guarda na auditoria quem aceitou os termos, qual versão e quando. Rodar depois de 002.
create function public.registrar_aceite(versao text) returns void language sql security definer set search_path = '' as $$
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo)
  select p.empresa, p.id, p.nome, p.papel, 'acesso', 'Aceitou os termos de uso e a política de privacidade, versão ' || versao
  from public.perfis p
  where p.id = (select auth.uid()) and public.minha_empresa() is not null and versao ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and not exists (select 1 from public.auditoria a where a.por = p.id and a.alvo = 'Aceitou os termos de uso e a política de privacidade, versão ' || versao)
$$;
revoke execute on function public.registrar_aceite(text) from public, anon;
grant execute on function public.registrar_aceite(text) to authenticated;
