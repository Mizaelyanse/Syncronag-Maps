-- Histórico do talhão: tratamentos do solo e tratos culturais, junto das análises. Rodar depois de 019.
begin;
create table public.solo_tratos (
  id uuid primary key default gen_random_uuid(),
  empresa text not null references public.empresas (codigo) on delete cascade,
  campo text not null check (length(campo) between 1 and 120),
  tipo text not null check (length(tipo) between 1 and 40),
  data date not null check (data between '1990-01-01' and '2100-01-01'),
  produto text not null default '' check (length(produto) <= 120),
  dose numeric check (dose >= 0 and dose < 1000000),
  unidade text not null default '' check (length(unidade) <= 12),
  observacao text not null default '' check (length(observacao) <= 1000),
  por uuid references auth.users (id) on delete set null,
  por_nome text not null default '',
  criado_em timestamptz not null default now()
);
create index solo_tratos_campo on public.solo_tratos (empresa, campo, data desc);
create index solo_tratos_por on public.solo_tratos (por);
alter table public.solo_tratos enable row level security;
revoke all on public.solo_tratos from anon, authenticated;
grant select, insert, delete, update (campo, tipo, data, produto, dose, unidade, observacao) on public.solo_tratos to authenticated;
grant select, insert, update, delete on public.solo_tratos to service_role;

-- quem registra: administrador e editor. Quem vê: toda a empresa, menos o visitante
create function public.cuida_dos_tratos() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) and public.plugin_ativo('solo')
$$;
create function public.ve_os_tratos() returns boolean language sql stable security definer set search_path = '' as $$
  select public.plugin_ativo('solo') and exists (select 1 from public.perfis where id = auth.uid() and funcao <> 'VISITANTE')
$$;
revoke execute on function public.cuida_dos_tratos(), public.ve_os_tratos() from public, anon;
grant execute on function public.cuida_dos_tratos(), public.ve_os_tratos() to authenticated;
create policy "empresa vê tratos" on public.solo_tratos for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.ve_os_tratos()));
create policy "registra tratos" on public.solo_tratos for insert to authenticated with check (empresa = (select public.minha_empresa()) and (select public.cuida_dos_tratos()));
create policy "corrige tratos" on public.solo_tratos for update to authenticated using (empresa = (select public.minha_empresa()) and (select public.cuida_dos_tratos())) with check (empresa = (select public.minha_empresa()));
create policy "exclui tratos" on public.solo_tratos for delete to authenticated using (empresa = (select public.minha_empresa()) and (select public.cuida_dos_tratos()));

create function public.solo_tratos_confere() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.por is not null and new.por is null then new.por_nome := 'Usuário excluído'; return new; end if;
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    new.empresa := public.minha_empresa(); new.por := auth.uid(); new.criado_em := now();
    select nome into new.por_nome from public.perfis where id = auth.uid();
  end if;
  if (tg_op = 'INSERT' or new.campo <> old.campo) and public.solo_talhao(new.empresa, new.campo) is null then raise exception 'SOLO_TALHAO'; end if;
  return new;
end $$;
create trigger solo_tratos_confere before insert or update on public.solo_tratos for each row execute function public.solo_tratos_confere();

create function public.solo_tratos_audita() returns trigger language plpgsql security definer set search_path = '' as $$
declare t public.solo_tratos := case when tg_op = 'DELETE' then old else new end;
begin
  if auth.uid() is not null then
    perform public.solo_audita(case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'alterou' else 'excluiu' end, t.tipo || coalesce(' no ' || lower(left(public.solo_talhao(t.empresa, t.campo), 1)) || substr(public.solo_talhao(t.empresa, t.campo), 2), '') || ', em ' || to_char(t.data, 'DD/MM/YYYY'));
  end if;
  return null;
end $$;
create trigger solo_tratos_audita after insert or update or delete on public.solo_tratos for each row execute function public.solo_tratos_audita();
alter publication supabase_realtime add table public.solo_tratos;
commit;
