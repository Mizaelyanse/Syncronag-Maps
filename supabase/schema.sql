-- Três papéis, como no Syncronag:
--   SUPORTE  libera empresas e administradores
--   ADM      desenha os mapas e libera os técnicos da própria empresa
--   TECNICO  técnico ou visitante, só consulta
-- Empresas e perfis só são gravados pela função de servidor `acessos`.

create table public.empresas (
  codigo text primary key check (codigo ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(codigo) <= 60),
  nome text not null check (length(nome) between 1 and 80),
  responsavel text not null default '' check (length(responsavel) <= 80),
  telefone text not null default '' check (length(telefone) <= 30),
  ativa boolean not null default true,
  criada_em timestamptz not null default now()
);

create table public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  empresa text not null references public.empresas (codigo),
  login text not null check (login ~ '^[a-z0-9]+([.-][a-z0-9]+)*$' and length(login) <= 40),
  nome text not null check (length(nome) between 1 and 80),
  papel text not null check (papel in ('SUPORTE', 'ADM', 'TECNICO')),
  ativo boolean not null default true,
  trocar_senha boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (empresa, login),
  check ((papel = 'SUPORTE') = (empresa = 'syncronag'))
);

-- vazias para quem está bloqueado ou em empresa bloqueada: o acesso cai na hora
create function public.minha_empresa() returns text language sql stable security definer set search_path = '' as $$
  select p.empresa from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa
$$;
create function public.meu_papel() returns text language sql stable security definer set search_path = '' as $$
  select p.papel from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa
$$;
create function public.meu_perfil() returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'trocarSenha', p.trocar_senha)
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa
$$;
create function public.senha_trocada() returns void language sql security definer set search_path = '' as $$
  update public.perfis set trocar_senha = false where id = (select auth.uid())
$$;
revoke execute on function public.minha_empresa(), public.meu_papel(), public.meu_perfil(), public.senha_trocada() from public, anon;
grant execute on function public.minha_empresa(), public.meu_papel(), public.meu_perfil(), public.senha_trocada() to authenticated;

alter table public.empresas enable row level security;
alter table public.perfis enable row level security;
revoke all on public.empresas, public.perfis from anon, authenticated;
grant select on public.empresas, public.perfis to authenticated;
grant all on public.empresas, public.perfis to service_role;
create policy "ver empresas" on public.empresas for select to authenticated
  using (codigo = (select public.minha_empresa()) or (select public.meu_papel()) = 'SUPORTE');
create policy "ver perfis" on public.perfis for select to authenticated
  using ((select public.meu_papel()) = 'SUPORTE' or ((select public.meu_papel()) = 'ADM' and empresa = (select public.minha_empresa())));

-- Um registro por fazenda, safra, cultura, talhão ou plantio.
create table public.maps_items (
  empresa text not null references public.empresas (codigo),
  kind text not null check (kind in ('farms', 'seasons', 'crops', 'fields', 'plantings')),
  id text not null check (length(id) between 1 and 120),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 500000),
  deleted boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (empresa, kind, id)
);
create index maps_items_changes on public.maps_items (empresa, updated_at);

-- a hora vem sempre do servidor: o relógio do aparelho não interfere na sincronização
create function public.maps_items_touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  if tg_op = 'UPDATE' then new.created_at := old.created_at; else new.created_at := clock_timestamp(); end if;
  return new;
end $$;
create trigger maps_items_touch before insert or update on public.maps_items for each row execute function public.maps_items_touch();

alter table public.maps_items enable row level security;
revoke all on public.maps_items from anon, authenticated;
grant select, insert, update on public.maps_items to authenticated;
create policy "ver da empresa" on public.maps_items for select to authenticated using (empresa = (select public.minha_empresa()));
create policy "adm cria" on public.maps_items for insert to authenticated
  with check (empresa = (select public.minha_empresa()) and (select public.meu_papel()) = 'ADM');
create policy "adm altera" on public.maps_items for update to authenticated
  using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) = 'ADM')
  with check (empresa = (select public.minha_empresa()) and (select public.meu_papel()) = 'ADM');

alter publication supabase_realtime add table public.maps_items;

insert into public.empresas (codigo, nome) values ('syncronag', 'Syncronag');
