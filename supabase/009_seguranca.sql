-- Limite de senha errada, aparelhos conectados, versão em uso, relatório de erros e cópias diárias. Rodar depois de 008.
begin;

-- ---------- Senha errada ----------
-- só o servidor lê e grava. `senha_inicial` é o resumo da senha provisória, para saber se ela já foi trocada
create table public.tentativas (
  usuario uuid primary key references auth.users (id) on delete cascade,
  falhas int not null default 0,
  ultima timestamptz,
  espera_ate timestamptz,
  senha_inicial text
);
alter table public.tentativas enable row level security;
revoke all on public.tentativas from anon, authenticated;
grant select, insert, update, delete on public.tentativas to service_role;

-- soma um erro. A partir do 5º, espera 5 minutos a mais por erro. No 10º trava (`infinity`), menos o suporte, que ninguém destravaria
create function public.registrar_falha(p_usuario uuid) returns table (falhas int, espera_ate timestamptz) language sql security definer set search_path = '' as $$
  insert into public.tentativas as t (usuario, falhas, ultima) values (p_usuario, 1, now())
  on conflict (usuario) do update set
    falhas = case when t.ultima > now() - interval '1 day' or t.espera_ate = 'infinity' then t.falhas + 1 else 1 end,
    ultima = now(),
    espera_ate = case
      when coalesce(t.ultima, '-infinity') <= now() - interval '1 day' and t.espera_ate is distinct from 'infinity' then null
      when t.falhas + 1 >= 10 and (select p.papel from public.perfis p where p.id = p_usuario) <> 'SUPORTE' then 'infinity'::timestamptz
      when t.falhas + 1 >= 5 then now() + interval '5 minutes' * least(t.falhas - 3, 6)
    end
  returning t.falhas, t.espera_ate
$$;
revoke execute on function public.registrar_falha(uuid) from public, anon, authenticated;
grant execute on function public.registrar_falha(uuid) to service_role;

-- quem está travado, para o ADM (os seus) e o suporte (todos)
create function public.travados() returns table (usuario uuid) language sql stable security definer set search_path = '' as $$
  select t.usuario from public.tentativas t join public.perfis p on p.id = t.usuario
  where t.espera_ate > now() and ((select public.meu_papel()) = 'SUPORTE' or ((select public.meu_papel()) = 'ADM' and p.empresa = (select public.minha_empresa())))
$$;
revoke execute on function public.travados() from public, anon;
grant execute on function public.travados() to authenticated;

-- guarda o resumo da senha provisória quando a troca passa a ser obrigatória
create function public.perfis_senha_inicial() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.trocar_senha then
    insert into public.tentativas (usuario, senha_inicial) select u.id, u.encrypted_password from auth.users u where u.id = new.id
    on conflict (usuario) do update set senha_inicial = excluded.senha_inicial;
  end if;
  return null;
end $$;
create trigger perfis_senha_inicial after insert or update of trocar_senha on public.perfis for each row execute function public.perfis_senha_inicial();

-- não dá mais para dizer que trocou sem ter trocado
create or replace function public.senha_trocada() returns void language sql security definer set search_path = '' as $$
  update public.perfis p set trocar_senha = false where p.id = (select auth.uid())
    and not exists (select 1 from public.tentativas t join auth.users u on u.id = t.usuario where t.usuario = p.id and t.senha_inicial = u.encrypted_password)
$$;

-- ---------- Aparelhos conectados ----------
-- a sessão encerrada em outro aparelho para de valer na hora, sem esperar o token vencer
create function public.sessao_ok() returns boolean language sql stable security definer set search_path = '' as $$
  select not public.falta_codigo() and (
    (select auth.jwt()) ->> 'session_id' is null
    or exists (select 1 from auth.sessions s where s.id = ((select auth.jwt()) ->> 'session_id')::uuid))
$$;
revoke execute on function public.sessao_ok() from public, anon;
grant execute on function public.sessao_ok() to authenticated;

create or replace function public.minha_empresa() returns text language sql stable security definer set search_path = '' as $$
  select p.empresa from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa and not e.excluida and public.sessao_ok()
$$;
create or replace function public.meu_papel() returns text language sql stable security definer set search_path = '' as $$
  select p.papel from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa and not e.excluida and public.sessao_ok()
$$;
create or replace function public.meu_perfil() returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'funcao', p.funcao, 'trocarSenha', p.trocar_senha,
    'logo', (select extract(epoch from l.alterado_em)::bigint from public.empresas_logo l where l.empresa = p.empresa),
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and e.ativa and not e.excluida and public.sessao_ok()
$$;

create function public.meus_aparelhos() returns table (id uuid, desde timestamptz, visto timestamptz, agente text, atual boolean) language sql stable security definer set search_path = '' as $$
  select s.id, s.created_at, coalesce(s.refreshed_at at time zone 'utc', s.created_at), left(coalesce(s.user_agent, ''), 300), s.id::text = (select auth.jwt()) ->> 'session_id'
  from auth.sessions s where s.user_id = (select auth.uid()) and (select public.minha_empresa()) is not null
  order by 5 desc, 3 desc limit 50
$$;
create function public.encerrar_aparelho(p_id uuid) returns void language sql security definer set search_path = '' as $$
  delete from auth.sessions s where s.id = p_id and s.user_id = (select auth.uid()) and (select public.minha_empresa()) is not null
$$;
revoke execute on function public.meus_aparelhos(), public.encerrar_aparelho(uuid) from public, anon;
grant execute on function public.meus_aparelhos(), public.encerrar_aparelho(uuid) to authenticated;

-- ---------- Versão em uso ----------
alter table public.perfis add column versao text, add column aplicativo boolean;
-- a forma sem parâmetros continua valendo para versões antigas
create function public.registrar_uso(p_versao text, p_aplicativo boolean) returns void language sql security definer set search_path = '' as $$
  update public.perfis set visto_em = now(), versao = p_versao, aplicativo = p_aplicativo
  where id = (select auth.uid()) and p_versao ~ '^[0-9.]{1,20}$' and public.minha_empresa() is not null
    and (visto_em is null or visto_em < now() - interval '1 hour' or versao is distinct from p_versao or aplicativo is distinct from p_aplicativo)
$$;
revoke execute on function public.registrar_uso(text, boolean) from public, anon;
grant execute on function public.registrar_uso(text, boolean) to authenticated;

-- ---------- Relatório de erros ----------
create table public.erros (
  id bigint generated always as identity primary key,
  empresa text not null references public.empresas (codigo) on delete cascade,
  usuario uuid references public.perfis (id) on delete cascade,
  mensagem text not null check (length(mensagem) <= 300),
  onde text not null default '' check (length(onde) <= 1500),
  versao text not null default '', aplicativo boolean not null default false,
  agente text not null default '' check (length(agente) <= 300),
  vezes int not null default 1,
  em timestamptz not null default now(),
  ultimo timestamptz not null default now(),
  unique (usuario, mensagem, versao)
);
alter table public.erros enable row level security;
revoke all on public.erros from anon, authenticated;
grant select, delete on public.erros to authenticated;
grant select, insert, update, delete on public.erros to service_role;
create policy "suporte vê erros" on public.erros for select to authenticated using ((select public.meu_papel()) = 'SUPORTE');
create policy "suporte limpa erros" on public.erros for delete to authenticated using ((select public.meu_papel()) = 'SUPORTE');
create function public.registrar_erro(p_mensagem text, p_onde text, p_versao text, p_aplicativo boolean, p_agente text) returns void language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa();
begin
  if v_empresa is null or coalesce(p_mensagem, '') = '' then return; end if;
  -- um aparelho com defeito não pode encher a tabela
  if (select count(*) from public.erros where usuario = auth.uid() and ultimo > now() - interval '1 day') >= 20
    and not exists (select 1 from public.erros where usuario = auth.uid() and mensagem = left(p_mensagem, 300) and versao = left(coalesce(p_versao, ''), 20)) then return; end if;
  insert into public.erros as e (empresa, usuario, mensagem, onde, versao, aplicativo, agente)
  values (v_empresa, auth.uid(), left(p_mensagem, 300), left(coalesce(p_onde, ''), 1500), left(coalesce(p_versao, ''), 20), coalesce(p_aplicativo, false), left(coalesce(p_agente, ''), 300))
  on conflict (usuario, mensagem, versao) do update set vezes = e.vezes + 1, ultimo = now(), onde = excluded.onde;
end $$;
revoke execute on function public.registrar_erro(text, text, text, boolean, text) from public, anon;
grant execute on function public.registrar_erro(text, text, text, boolean, text) to authenticated;

-- ---------- Cópias dos mapas ----------
-- uma por dia, e só quando algo mudou: `ate` diz até que dia os mapas continuaram iguais
create table public.copias (
  id bigint generated always as identity primary key,
  empresa text not null references public.empresas (codigo) on delete cascade,
  motivo text not null check (motivo in ('diaria', 'pedida', 'antes de voltar')),
  feita_em timestamptz not null default now(),
  ate timestamptz not null default now(),
  talhoes int not null,
  itens int not null,
  resumo text not null,
  dados jsonb not null
);
create index copias_empresa on public.copias (empresa, feita_em desc);
alter table public.copias enable row level security;
revoke all on public.copias from anon, authenticated;
grant select (id, empresa, motivo, feita_em, ate, talhoes, itens) on public.copias to authenticated;
grant select, insert, update, delete on public.copias to service_role;
create policy "suporte vê cópias" on public.copias for select to authenticated using ((select public.meu_papel()) = 'SUPORTE');

create function public.copiar_mapas(p_empresa text, p_motivo text) returns bigint language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_resumo text; v_id bigint; v_ultima record;
begin
  select coalesce(jsonb_agg(jsonb_build_object('t', x.t, 'kind', x.kind, 'id', x.id, 'data', x.data) order by x.t, x.kind, x.id), '[]') into v from (
    select 'maps_items' t, kind, id, data from public.maps_items where empresa = p_empresa and not deleted
    union all select 'maps_plugin_items', kind, id, data from public.maps_plugin_items where empresa = p_empresa and not deleted) x;
  if v = '[]' then return null; end if;
  v_resumo := md5(v::text);
  select id, resumo into v_ultima from public.copias where empresa = p_empresa order by feita_em desc, id desc limit 1;
  if v_ultima.resumo = v_resumo then
    update public.copias set ate = now() where id = v_ultima.id;
    return v_ultima.id;
  end if;
  insert into public.copias (empresa, motivo, talhoes, itens, resumo, dados)
  values (p_empresa, p_motivo, (select count(*) from jsonb_array_elements(v) i where i ->> 'kind' = 'fields'), jsonb_array_length(v), v_resumo, v) returning id into v_id;
  return v_id;
end $$;

-- volta os mapas da empresa para a cópia. O estado de agora vira outra cópia antes, para poder desfazer
create function public.voltar_copia(p_id bigint) returns int language plpgsql security definer set search_path = '' as $$
declare c record; n int := 0; m int;
begin
  select * into c from public.copias where id = p_id;
  if not found then raise exception 'COPIA'; end if;
  perform public.copiar_mapas(c.empresa, 'antes de voltar');
  create temp table volta on commit drop as select i ->> 't' t, i ->> 'kind' kind, i ->> 'id' id, i -> 'data' data from jsonb_array_elements(c.dados) i;

  insert into public.maps_items as a (empresa, kind, id, data) select c.empresa, v.kind, v.id, v.data from volta v where v.t = 'maps_items'
    on conflict (empresa, kind, id) do update set data = excluded.data, deleted = false where a.deleted or a.data is distinct from excluded.data;
  get diagnostics m = row_count; n := n + m;
  update public.maps_items a set deleted = true, data = '{}' where a.empresa = c.empresa and not a.deleted and not exists (select 1 from volta v where v.t = 'maps_items' and v.kind = a.kind and v.id = a.id);
  get diagnostics m = row_count; n := n + m;
  insert into public.maps_plugin_items as a (empresa, kind, id, data) select c.empresa, v.kind, v.id, v.data from volta v where v.t = 'maps_plugin_items'
    on conflict (empresa, kind, id) do update set data = excluded.data, deleted = false where a.deleted or a.data is distinct from excluded.data;
  get diagnostics m = row_count; n := n + m;
  update public.maps_plugin_items a set deleted = true, data = '{}' where a.empresa = c.empresa and not a.deleted and not exists (select 1 from volta v where v.t = 'maps_plugin_items' and v.kind = a.kind and v.id = a.id);
  get diagnostics m = row_count; n := n + m;
  drop table volta;
  return n;
end $$;

create function public.rotina_diaria() returns void language plpgsql security definer set search_path = '' as $$
declare e record;
begin
  for e in select codigo from public.empresas where codigo <> 'syncronag' loop
    -- o problema de uma empresa não pode deixar as outras sem cópia
    begin perform public.copiar_mapas(e.codigo, 'diaria'); exception when others then raise warning 'cópia de %: %', e.codigo, sqlerrm; end;
  end loop;
  delete from public.copias where ate < now() - interval '14 days';
  delete from public.erros where ultimo < now() - interval '30 days';
end $$;
revoke execute on function public.copiar_mapas(text, text), public.voltar_copia(bigint), public.rotina_diaria() from public, anon, authenticated;
grant execute on function public.copiar_mapas(text, text), public.voltar_copia(bigint) to service_role;

commit;
