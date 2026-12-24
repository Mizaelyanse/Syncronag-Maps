-- Os tratos viram ordens de serviço (OS), com número e horário. Quem registra é o administrador e o operador; o Editor cuida só do mapeamento.
-- Não depende do plugin de solo. Rodar depois de 020.
begin;
alter table public.solo_tratos add column numero text, add column inicio time, add column fim time;

-- seis dígitos ao acaso, sem repetir na empresa
create function public.os_numero(p_empresa text) returns text language plpgsql volatile security definer set search_path = '' as $$
declare v text;
begin
  for i in 1..60 loop
    -- enche os seis dígitos: passa para oito
    v := case when i <= 40 then (100000 + floor(random() * 900000))::int::text else (10000000 + floor(random() * 90000000))::int::text end;
    if not exists (select 1 from public.solo_tratos where empresa = p_empresa and numero = v) then return v; end if;
  end loop;
  raise exception 'OS_NUMERO';
end $$;
revoke execute on function public.os_numero(text) from public, anon, authenticated;
do $$ declare t record; begin for t in select id, empresa from public.solo_tratos where numero is null loop update public.solo_tratos set numero = public.os_numero(t.empresa) where id = t.id; end loop; end $$;
alter table public.solo_tratos alter column numero set not null;
alter table public.solo_tratos add constraint solo_tratos_numero unique (empresa, numero);
grant update (inicio, fim) on public.solo_tratos to authenticated;

create or replace function public.cuida_dos_tratos() returns boolean language sql stable security definer set search_path = '' as $$
  select public.minha_empresa() is not null and exists (select 1 from public.perfis where id = auth.uid() and (papel = 'ADM' or funcao in ('OPERADOR', 'TECNICO')))
$$;
create or replace function public.ve_os_tratos() returns boolean language sql stable security definer set search_path = '' as $$
  select public.minha_empresa() is not null and exists (select 1 from public.perfis where id = auth.uid() and funcao <> 'VISITANTE')
$$;
-- o operador corrige o que ele mesmo registrou, por um dia. Excluir é com o administrador
drop policy "corrige tratos" on public.solo_tratos;
drop policy "exclui tratos" on public.solo_tratos;
create policy "corrige tratos" on public.solo_tratos for update to authenticated
  using (empresa = (select public.minha_empresa()) and ((select public.meu_papel()) = 'ADM' or ((select public.cuida_dos_tratos()) and por = (select auth.uid()) and criado_em > now() - interval '24 hours')))
  with check (empresa = (select public.minha_empresa()));
create policy "exclui tratos" on public.solo_tratos for delete to authenticated using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) = 'ADM');

create or replace function public.solo_tratos_confere() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.por is not null and new.por is null then new.por_nome := 'Usuário excluído'; return new; end if;
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.empresa := public.minha_empresa(); new.por := auth.uid(); new.criado_em := now();
    select nome into new.por_nome from public.perfis where id = auth.uid();
    if new.empresa is null then raise exception 'SOLO_ACESSO'; end if;
  end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('os:' || new.empresa));
    new.numero := public.os_numero(new.empresa);
  end if;
  if auth.uid() is null then return new; end if;
  if new.data > current_date + 1 then raise exception 'OS_DATA'; end if;
  if (tg_op = 'INSERT' or new.campo <> old.campo) and public.solo_talhao(new.empresa, new.campo) is null then raise exception 'SOLO_TALHAO'; end if;
  return new;
end $$;
create or replace function public.solo_tratos_audita() returns trigger language plpgsql security definer set search_path = '' as $$
declare t public.solo_tratos := case when tg_op = 'DELETE' then old else new end; v text := public.solo_talhao(t.empresa, t.campo);
begin
  if auth.uid() is not null then
    perform public.solo_audita(case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'alterou' else 'excluiu' end,
      'OS ' || t.numero || ', ' || t.tipo || coalesce(' no ' || lower(left(v, 1)) || substr(v, 2), '') || ', em ' || to_char(t.data, 'DD/MM/YYYY'));
  end if;
  return null;
end $$;
commit;
