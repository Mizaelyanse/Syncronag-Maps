-- O sistema passou da Blvck Bloc para a Syncronag Inova Simples, CNPJ 70.891.530/0001-52. Cada administrador aceita os termos de novo, uma vez, com a empresa nova. Rodar depois de 030, junto com a 1.30.1.
begin;
create or replace function public.registrar_aceite(versao text) returns void language plpgsql security definer set search_path = '' as $$
declare p record; v_alvo text := 'Aceitou os termos de uso e a política de privacidade, versão ' || registrar_aceite.versao || ', com a Syncronag Inova Simples';
begin
  if public.minha_empresa() is null or registrar_aceite.versao !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return; end if;
  select * into p from public.perfis where id = auth.uid();
  update public.perfis set aceitou_em = now(), aceitou_versao = registrar_aceite.versao where id = p.id and aceitou_em is null;
  if not exists (select 1 from public.auditoria a where a.por = p.id and a.alvo = v_alvo) then
    insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) values (p.empresa, p.id, p.nome, p.funcao, 'acesso', v_alvo);
  end if;
end $$;
update public.perfis set aceitou_em = null, aceitou_versao = null where funcao = 'ADM' and aceitou_em is not null;
commit;
