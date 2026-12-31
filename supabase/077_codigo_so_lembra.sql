-- Verificação em duas etapas: 3 dias para ativar. Depois disso a Diretoria, a Coordenadoria e o Escritório continuam entrando, e a tela só lembra. No suporte continua obrigatória: ela protege os dados de todos os clientes.
create or replace function public.codigo_exigido(p_id uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.perfis p where p.id = p_id and p.papel = 'SUPORTE' and p.codigo_ate is not null and p.codigo_ate <= now()) and not exists (select 1 from auth.mfa_factors f where f.user_id = p_id and f.status = 'verified')
$$;
revoke all on function public.codigo_exigido(uuid) from public, anon, authenticated;
create or replace function public.codigo_prazo() returns json language plpgsql security definer set search_path to '' as $$
declare p public.perfis; v_tem boolean; v_dias interval;
begin
  select * into p from public.perfis where id = auth.uid() and ativo;
  if not found or p.papel not in ('SUPORTE', 'ADM', 'EDITOR') then return json_build_object('pede', false); end if;
  v_tem := exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified');
  v_dias := case when p.papel = 'SUPORTE' then interval '10 days' else interval '3 days' end;
  -- quem já contava os 10 dias passa a contar 3 na próxima vez que abrir
  if not v_tem and (p.codigo_ate is null or p.codigo_ate > now() + v_dias) then update public.perfis set codigo_ate = now() + v_dias where id = p.id returning * into p; end if;
  return json_build_object('pede', true, 'tem', v_tem, 'ate', p.codigo_ate, 'agora', p.papel = 'SUPORTE' and not v_tem and p.codigo_ate <= now());
end $$;
revoke all on function public.codigo_prazo() from public, anon;
grant execute on function public.codigo_prazo() to authenticated;
