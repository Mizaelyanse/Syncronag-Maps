-- O suporte abre os dados de todos os clientes: entra só pelo computador. Celular, tablet e o aplicativo ficam de fora, em qualquer conta de suporte.
create or replace function public.aparelho_de_mao(p_agente text) returns boolean language sql immutable set search_path to '' as $$
  select coalesce(p_agente, '') ~* '(android|iphone|ipad|ipod|mobile|tablet|silk|kindle|syncronagmapsapp|dalvik|okhttp|cfnetwork)'
$$;
-- vale o aparelho em que a sessão nasceu e o que faz o pedido agora
create or replace function public.suporte_no_celular() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.perfis p where p.id = (select auth.uid()) and p.papel = 'SUPORTE')
    and (public.aparelho_de_mao(nullif(current_setting('request.headers', true), '')::json ->> 'user-agent')
      or exists (select 1 from auth.sessions s where s.id::text = (select auth.jwt()) ->> 'session_id' and s.user_id = (select auth.uid()) and public.aparelho_de_mao(s.user_agent)))
$$;
revoke all on function public.aparelho_de_mao(text), public.suporte_no_celular() from public, anon;
grant execute on function public.suporte_no_celular() to authenticated;
-- a mesma porta por onde tudo já passa: sem ela, o servidor não entrega nada
create or replace function public.falta_codigo() returns boolean language sql stable security definer set search_path to '' as $$
  select (coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2'
    and (exists (select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified') or public.codigo_exigido((select auth.uid()))))
    or public.suporte_no_celular()
$$;
revoke all on function public.falta_codigo() from public, anon; grant execute on function public.falta_codigo() to authenticated;
