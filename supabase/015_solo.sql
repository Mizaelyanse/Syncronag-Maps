-- Plugin Análise de solo: o ADM envia o laudo e liga cada amostra a um talhão. Rodar depois de 014.
begin;

-- o laudo inteiro, com o PDF, é só do administrador. Apagar a empresa apaga tudo junto
create table public.solo_laudos (
  id uuid primary key default gen_random_uuid(),
  empresa text not null references public.empresas (codigo) on delete cascade,
  laboratorio text not null default '' check (length(laboratorio) <= 80),
  numero text not null default '' check (length(numero) <= 60),
  data date not null,
  arquivo text not null default '' check (length(arquivo) <= 200),
  por_nome text not null default '',
  criado_em timestamptz not null default now()
);
create index solo_laudos_empresa on public.solo_laudos (empresa, data desc);
create table public.solo_arquivos (
  laudo uuid primary key references public.solo_laudos (id) on delete cascade,
  pdf bytea not null check (octet_length(pdf) between 5 and 6291456)
);
-- o que aparece na ficha do talhão, para toda a empresa: sem nome nem endereço de ninguém
create table public.solo_amostras (
  id uuid primary key default gen_random_uuid(),
  laudo uuid not null references public.solo_laudos (id) on delete cascade,
  empresa text not null references public.empresas (codigo) on delete cascade,
  campo text not null check (length(campo) between 1 and 120),
  data date not null,
  laboratorio text not null default '' check (length(laboratorio) <= 80),
  descricao text not null default '' check (length(descricao) <= 120),
  de smallint not null check (de between 0 and 200),
  ate smallint not null check (ate <= 300),
  cultura text not null default '' check (length(cultura) <= 60),
  valores jsonb not null check (jsonb_typeof(valores) = 'object' and pg_column_size(valores) < 4000),
  abaixo jsonb not null default '[]' check (jsonb_typeof(abaixo) = 'array' and pg_column_size(abaixo) < 1000),
  check (ate > de)
);
create index solo_amostras_empresa on public.solo_amostras (empresa, campo, data desc);
create index solo_amostras_laudo on public.solo_amostras (laudo);

alter table public.solo_laudos enable row level security;
alter table public.solo_arquivos enable row level security;
alter table public.solo_amostras enable row level security;
revoke all on public.solo_laudos, public.solo_arquivos, public.solo_amostras from anon, authenticated;
grant select, delete on public.solo_laudos to authenticated;
grant select on public.solo_arquivos, public.solo_amostras to authenticated;
grant select, insert, update, delete on public.solo_laudos, public.solo_arquivos, public.solo_amostras to service_role;

create function public.cuida_do_solo() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.meu_papel() = 'ADM', false) and public.plugin_ativo('solo')
$$;
revoke execute on function public.cuida_do_solo() from public, anon;
grant execute on function public.cuida_do_solo() to authenticated;

create policy "adm vê laudos" on public.solo_laudos for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.cuida_do_solo()));
create policy "adm exclui laudos" on public.solo_laudos for delete to authenticated using (empresa = (select public.minha_empresa()) and (select public.cuida_do_solo()));
create policy "adm abre o PDF" on public.solo_arquivos for select to authenticated
  using ((select public.cuida_do_solo()) and exists (select 1 from public.solo_laudos l where l.id = laudo and l.empresa = (select public.minha_empresa())));
create policy "empresa vê resultados" on public.solo_amostras for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.plugin_ativo('solo')));

create function public.solo_talhao(p_empresa text, p_campo text) returns text language sql stable security definer set search_path = '' as $$
  select 'Talhão ' || coalesce(data ->> 'number', '') from public.maps_items where empresa = p_empresa and kind = 'fields' and id = p_campo and not deleted
$$;
revoke execute on function public.solo_talhao(text, text) from public, anon, authenticated;

create function public.solo_audita(p_tipo text, p_alvo text) returns void language sql security definer set search_path = '' as $$
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) select p.empresa, p.id, p.nome, p.papel, p_tipo, left(p_alvo, 200) from public.perfis p where p.id = auth.uid()
$$;
revoke execute on function public.solo_audita(text, text) from public, anon, authenticated;

-- grava o laudo, o PDF e as amostras de uma vez. Nenhuma amostra entra sem um talhão que exista
create function public.solo_salvar(p_laudo jsonb, p_amostras jsonb, p_pdf text default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); v_id uuid; a jsonb; v_talhoes text[] := '{}'; v_talhao text;
begin
  if v_empresa is null or not public.cuida_do_solo() then raise exception 'SOLO_ACESSO'; end if;
  if jsonb_typeof(p_amostras) is distinct from 'array' or jsonb_array_length(p_amostras) not between 1 and 200 then raise exception 'SOLO_AMOSTRAS'; end if;
  insert into public.solo_laudos (empresa, laboratorio, numero, data, arquivo, por_nome)
  values (v_empresa, coalesce(p_laudo ->> 'laboratorio', ''), coalesce(p_laudo ->> 'numero', ''), (p_laudo ->> 'data')::date, coalesce(p_laudo ->> 'arquivo', ''), (select nome from public.perfis where id = auth.uid()))
  returning id into v_id;
  if p_pdf is not null then insert into public.solo_arquivos (laudo, pdf) values (v_id, decode(p_pdf, 'base64')); end if;
  for a in select * from jsonb_array_elements(p_amostras) loop
    v_talhao := public.solo_talhao(v_empresa, a ->> 'campo');
    if v_talhao is null then raise exception 'SOLO_TALHAO'; end if;
    if not v_talhao = any (v_talhoes) then v_talhoes := v_talhoes || v_talhao; end if;
    insert into public.solo_amostras (laudo, empresa, campo, data, laboratorio, descricao, de, ate, cultura, valores, abaixo)
    select v_id, v_empresa, a ->> 'campo', l.data, l.laboratorio, coalesce(a ->> 'descricao', ''), (a ->> 'de')::int, (a ->> 'ate')::int, coalesce(a ->> 'cultura', ''), a -> 'valores', coalesce(a -> 'abaixo', '[]')
    from public.solo_laudos l where l.id = v_id;
  end loop;
  perform public.solo_audita('criou', 'Análise de solo, ' || array_to_string(v_talhoes, ', '));
  return v_id;
end $$;

-- muda o talhão de uma amostra já salva
create function public.solo_vincular(p_amostra uuid, p_campo text) returns void language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); v_talhao text;
begin
  if v_empresa is null or not public.cuida_do_solo() then raise exception 'SOLO_ACESSO'; end if;
  v_talhao := public.solo_talhao(v_empresa, p_campo);
  if v_talhao is null then raise exception 'SOLO_TALHAO'; end if;
  update public.solo_amostras set campo = p_campo where id = p_amostra and empresa = v_empresa and campo <> p_campo;
  if found then perform public.solo_audita('alterou', 'Análise de solo, agora no ' || v_talhao); end if;
end $$;
revoke execute on function public.solo_salvar(jsonb, jsonb, text), public.solo_vincular(uuid, text) from public, anon;
grant execute on function public.solo_salvar(jsonb, jsonb, text), public.solo_vincular(uuid, text) to authenticated;

create function public.solo_laudos_audita() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- a rotina que apaga empresas excluídas não é ação de ninguém
  if auth.uid() is not null then perform public.solo_audita('excluiu', 'Laudo de solo de ' || to_char(old.data, 'DD/MM/YYYY')); end if;
  return null;
end $$;
create trigger solo_laudos_audita after delete on public.solo_laudos for each row execute function public.solo_laudos_audita();

alter publication supabase_realtime add table public.solo_amostras;
commit;
