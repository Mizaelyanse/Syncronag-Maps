-- Desenvolvedor e Suporte, pedidos de autorização, código no celular obrigatório para quem administra, e a segurança de cada pessoa em uma tela.

-- o nível acima do Suporte. Por dentro o papel é o mesmo, para a versão antiga continuar entrando. Nenhuma tela cria outro
alter table public.perfis drop constraint if exists perfis_funcao;
alter table public.perfis add constraint perfis_funcao check ((papel = 'SUPORTE' and funcao in ('SUPORTE', 'DEV')) or (papel = 'ADM' and funcao in ('ADM', 'DIRETOR', 'TI')) or (papel = 'EDITOR' and funcao = 'EDITOR') or (papel = 'TECNICO' and funcao in ('TECNICO', 'OPERADOR', 'VISITANTE')));
alter table public.perfis add column if not exists ve_valores boolean not null default false, add column if not exists codigo_ate timestamptz;
comment on column public.perfis.codigo_ate is 'Até quando dá para usar sem o código no celular. Vazio: a pessoa ainda não abriu uma versão que pede.';
-- a conta de suporte que já existe vira a do Desenvolvedor, com a mesma senha e o mesmo código
update public.perfis set funcao = 'DEV' where papel = 'SUPORTE' and login = 'suporte' and not exists (select 1 from public.perfis where funcao = 'DEV');
create or replace function public.sou_dev() returns boolean language sql stable security definer set search_path to '' as $$ select coalesce(public.meu_papel() = 'SUPORTE', false) and exists (select 1 from public.perfis where id = (select auth.uid()) and funcao = 'DEV') $$;
create or replace function public.vejo_valores() returns boolean language sql stable security definer set search_path to '' as $$ select coalesce(public.meu_papel() = 'SUPORTE', false) and exists (select 1 from public.perfis where id = (select auth.uid()) and (funcao = 'DEV' or ve_valores)) $$;
revoke all on function public.sou_dev(), public.vejo_valores() from public, anon;
grant execute on function public.sou_dev(), public.vejo_valores() to authenticated;
drop policy if exists "suporte vê financeiro" on public.financeiro; create policy "suporte vê financeiro" on public.financeiro for select using ((select public.vejo_valores()));
drop policy if exists "suporte vê pagamentos" on public.pagamentos; create policy "suporte vê pagamentos" on public.pagamentos for select using ((select public.vejo_valores()));
drop policy if exists "suporte ve a validade" on public.satelite; create policy "suporte ve a validade" on public.satelite for select using ((select public.sou_dev()));
drop policy if exists "suporte limpa erros" on public.erros; create policy "suporte limpa erros" on public.erros for delete using ((select public.sou_dev()));
drop policy if exists "suporte vê erros" on public.erros; create policy "suporte vê erros" on public.erros for select using ((select public.sou_dev()));

-- o que o ajudante pede, e o Desenvolvedor responde. A ação só acontece depois do sim
create table if not exists public.autorizacoes (id uuid primary key default gen_random_uuid(), empresa text references public.empresas (codigo) on delete cascade, pedido jsonb not null, descricao text not null check (length(descricao) <= 300), motivo text not null default '' check (length(motivo) <= 500), por uuid references public.perfis (id) on delete set null, por_nome text not null, em timestamptz not null default now(), status text not null default 'aberto' check (status in ('aberto', 'autorizado', 'negado')), respondido_em timestamptz, resposta text not null default '');
alter table public.autorizacoes enable row level security;
revoke all on public.autorizacoes from anon, authenticated;
grant select on public.autorizacoes to authenticated;
drop policy if exists "suporte" on public.autorizacoes;
create policy "suporte" on public.autorizacoes for select using ((select public.sou_dev()) or ((select public.meu_papel()) = 'SUPORTE' and por = (select auth.uid())));

-- código no celular obrigatório para suporte, Diretoria, Coordenadoria e Escritório. O prazo de 10 dias começa quando a pessoa abre a versão que pede
create or replace function public.codigo_exigido(p_id uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.perfis p where p.id = p_id and p.papel in ('SUPORTE', 'ADM', 'EDITOR') and p.codigo_ate is not null and p.codigo_ate <= now()) and not exists (select 1 from auth.mfa_factors f where f.user_id = p_id and f.status = 'verified')
$$;
revoke all on function public.codigo_exigido(uuid) from public, anon, authenticated;
create or replace function public.codigo_prazo() returns json language plpgsql security definer set search_path to '' as $$
declare p public.perfis; v_tem boolean;
begin
  select * into p from public.perfis where id = auth.uid() and ativo;
  if not found or p.papel not in ('SUPORTE', 'ADM', 'EDITOR') then return json_build_object('pede', false); end if;
  v_tem := exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified');
  if not v_tem and p.codigo_ate is null then update public.perfis set codigo_ate = now() + interval '10 days' where id = p.id returning * into p; end if;
  return json_build_object('pede', true, 'tem', v_tem, 'ate', p.codigo_ate, 'agora', not v_tem and p.codigo_ate <= now());
end $$;
revoke all on function public.codigo_prazo() from public, anon;
grant execute on function public.codigo_prazo() to authenticated;

-- a segurança de uma pessoa: código e aparelhos. Nunca a senha
create or replace function public.pessoa_seguranca(p_pessoa uuid) returns json language plpgsql stable security definer set search_path to '' as $$
declare u public.perfis; x public.perfis;
begin
  select * into u from public.perfis where id = auth.uid(); select * into x from public.perfis where id = p_pessoa;
  if x.id is null or (coalesce(public.meu_papel(), '') <> 'SUPORTE' and (public.minha_empresa() is null or x.empresa <> u.empresa or not coalesce((u.papel = 'ADM' and x.papel in ('EDITOR', 'TECNICO')) or (u.papel = 'EDITOR' and x.papel = 'TECNICO') or u.id = x.id, false))) then raise exception 'PESSOA_ACESSO'; end if;
  return json_build_object('precisa', x.papel in ('SUPORTE', 'ADM', 'EDITOR'), 'ate', x.codigo_ate, 'desde', (select min(f.updated_at) from auth.mfa_factors f where f.user_id = x.id and f.status = 'verified'),
    'aparelhos', (select coalesce(json_agg(json_build_object('agente', left(coalesce(s.user_agent, ''), 300), 'visto', coalesce(s.refreshed_at at time zone 'utc', s.created_at)) order by coalesce(s.refreshed_at at time zone 'utc', s.created_at) desc), '[]') from auth.sessions s where s.user_id = x.id));
end $$;
revoke all on function public.pessoa_seguranca(uuid) from public, anon;
grant execute on function public.pessoa_seguranca(uuid) to authenticated;
-- só a função de servidor chama: encerra as sessões de quem teve o código zerado
create or replace function public.sessoes_encerrar(p_id uuid) returns void language sql security definer set search_path to '' as $$ delete from auth.sessions where user_id = p_id $$;
revoke all on function public.sessoes_encerrar(uuid) from public, anon, authenticated;
grant execute on function public.sessoes_encerrar(uuid), public.codigo_exigido(uuid) to service_role;
create or replace function public.valores_liberar(p_pessoa uuid, p_sim boolean) returns void language plpgsql security definer set search_path to '' as $$
declare x public.perfis;
begin
  if not public.sou_dev() then raise exception 'PESSOA_ACESSO'; end if;
  update public.perfis set ve_valores = p_sim where id = p_pessoa and papel = 'SUPORTE' and funcao <> 'DEV' returning * into x;
  if found then perform public.solo_audita('acesso', format('%s os valores para %s', case when p_sim then 'Liberou' else 'Fechou' end, x.nome)); end if;
end $$;
revoke all on function public.valores_liberar(uuid, boolean) from public, anon;
grant execute on function public.valores_liberar(uuid, boolean) to authenticated;

CREATE OR REPLACE FUNCTION public.falta_codigo()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2'
    and (exists (select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified') or public.codigo_exigido((select auth.uid())))
$function$;

CREATE OR REPLACE FUNCTION public.pessoa_desligar(p_pessoa uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u public.perfis; x public.perfis; n int;
begin
  select * into u from public.perfis where id = auth.uid(); select * into x from public.perfis where id = p_pessoa;
  if x.id is null or x.id = u.id or (x.funcao = 'DEV' and u.funcao <> 'DEV') then raise exception 'PESSOA_ACESSO'; end if;
  if x.papel = 'SUPORTE' and not public.sou_dev() then raise exception 'PESSOA_ACESSO'; end if;
  if coalesce(public.meu_papel(), '') <> 'SUPORTE' and (public.minha_empresa() is null or x.empresa <> u.empresa or not coalesce((u.papel = 'ADM' and x.papel in ('EDITOR', 'TECNICO')) or (u.papel = 'EDITOR' and x.papel = 'TECNICO'), false)) then raise exception 'PESSOA_ACESSO'; end if;
  delete from auth.sessions where user_id = p_pessoa;
  get diagnostics n = row_count;
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) values (x.empresa, u.id, u.nome, u.funcao, 'acesso', format('Desligou %s de %s', case n when 1 then 'o aparelho' else 'os aparelhos' end, x.nome));
  return n;
end $function$;
