-- Pedido de recuperação de acesso, feito na tela de entrada, e correção de dois registros da auditoria. Rodar depois de 012.
begin;

-- a 009 criou as colunas perfis.versao e perfis.aplicativo, com o mesmo nome destes parâmetros: sem o prefixo, valia a coluna
create or replace function public.registrar_aceite(versao text) returns void language sql security definer set search_path = '' as $$
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo)
  select p.empresa, p.id, p.nome, p.funcao, 'acesso', 'Aceitou os termos de uso e a política de privacidade, versão ' || registrar_aceite.versao
  from public.perfis p
  where p.id = (select auth.uid()) and public.minha_empresa() is not null and registrar_aceite.versao ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and not exists (select 1 from public.auditoria a where a.por = p.id and a.alvo = 'Aceitou os termos de uso e a política de privacidade, versão ' || registrar_aceite.versao)
$$;
create or replace function public.registrar_entrada(aplicativo boolean) returns void language sql security definer set search_path = '' as $$
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo)
  select p.empresa, p.id, p.nome, p.funcao, 'entrou', case when registrar_entrada.aplicativo then 'Aplicativo Android' else 'Site' end
  from public.perfis p
  where p.id = (select auth.uid()) and public.minha_empresa() is not null
    and not exists (select 1 from public.auditoria a where a.por = p.id and a.tipo = 'entrou' and a.em > now() - interval '1 minute')
$$;

-- quem pede não está logado: o servidor grava, só o suporte lê, e nada aqui muda uma senha sozinho
create table public.recuperacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_digitada text not null check (length(empresa_digitada) between 1 and 80),
  nome text not null check (length(nome) between 1 and 80),
  cargo text not null check (length(cargo) between 1 and 60),
  usuario text not null default '' check (length(usuario) <= 40),
  whatsapp text not null check (whatsapp ~ '^[0-9]{10,13}$'),
  email text not null check (length(email) between 5 and 120),
  -- o que o servidor reconheceu. Vazio quando não achou
  empresa text references public.empresas (codigo) on delete cascade,
  perfil uuid references public.perfis (id) on delete set null,
  origem text not null,
  em timestamptz not null default now(),
  vezes int not null default 1,
  status text not null default 'aberto' check (status in ('aberto', 'atendido', 'recusado')),
  respondido_por text,
  respondido_em timestamptz
);
create index recuperacoes_abertas on public.recuperacoes (status, em desc);
create index recuperacoes_origem on public.recuperacoes (origem, em desc);
alter table public.recuperacoes enable row level security;
revoke all on public.recuperacoes from anon, authenticated;
grant select (id, empresa_digitada, nome, cargo, usuario, whatsapp, email, empresa, perfil, em, vezes, status, respondido_por, respondido_em) on public.recuperacoes to authenticated;
grant select, insert, update, delete on public.recuperacoes to service_role;
create policy "suporte vê recuperações" on public.recuperacoes for select to authenticated using ((select public.meu_papel()) = 'SUPORTE');
alter publication supabase_realtime add table public.recuperacoes;

create or replace function public.rotina_diaria() returns void language plpgsql security definer set search_path = '' as $$
declare e record;
begin
  for e in select codigo from public.empresas where codigo <> 'syncronag' loop
    -- o problema de uma empresa não pode deixar as outras sem cópia
    begin perform public.copiar_mapas(e.codigo, 'diaria'); exception when others then raise warning 'cópia de %: %', e.codigo, sqlerrm; end;
  end loop;
  delete from public.copias where ate < now() - interval '14 days';
  delete from public.erros where ultimo < now() - interval '30 days';
  -- telefone e e-mail de quem pediu só servem para devolver o acesso
  delete from public.recuperacoes where coalesce(respondido_em, em) < now() - interval '30 days';
end $$;

commit;
