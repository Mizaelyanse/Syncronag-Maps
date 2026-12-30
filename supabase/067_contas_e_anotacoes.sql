-- Contas (energia, oficina, frete, arrendamento), a pasta Fazenda, e o bloco de anotação do visitante.

create table if not exists public.contas (id uuid primary key default gen_random_uuid(), empresa text not null references public.empresas (codigo) on delete cascade, campo text, fazenda text, data date not null, descricao text not null check (length(btrim(descricao)) between 2 and 160), quem text not null default '' check (length(quem) <= 80), nota text not null default '' check (length(nota) <= 40), valor numeric not null check (valor > 0 and valor <= 100000000), por uuid references public.perfis (id) on delete set null, por_nome text not null default '', criado_em timestamptz not null default now(), mudou_em timestamptz not null default now(), check ((campo is null) <> (fazenda is null)));
comment on table public.contas is 'O que não passa por uma ordem de serviço. campo: do talhão. fazenda: da fazenda inteira.';
create index if not exists contas_empresa on public.contas (empresa, campo, data);
alter table public.contas enable row level security;
revoke all on public.contas from anon, authenticated;
grant select on public.contas to authenticated;
drop policy if exists "escritorio e chefia" on public.contas;
create policy "escritorio e chefia" on public.contas for select using (empresa = (select public.minha_empresa()) and (select public.cuida_das_ordens()));

-- uma conta, ou as linhas coladas do Excel: entram todas, ou nenhuma
create or replace function public.contas_salvar(p jsonb) returns int language plpgsql security definer set search_path to '' as $$
declare v_empresa text := public.minha_empresa(); u public.perfis; x jsonb; n int := 0; v_soma numeric := 0; v_onde text; v_antes public.contas; v_nova public.contas;
begin
  select * into u from public.perfis where id = auth.uid();
  if v_empresa is null or not public.cuida_das_ordens() then raise exception 'CONTA_ACESSO'; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) not between 1 and 500 then raise exception 'CONTA_LIMITE'; end if;
  if (select count(*) from public.contas where empresa = v_empresa) + jsonb_array_length(p) > 20000 then raise exception 'CONTA_LIMITE'; end if;
  for x in select * from jsonb_array_elements(p) loop
    if x ->> 'campo' is not null and not exists (select 1 from public.maps_items where empresa = v_empresa and kind = 'fields' and id = x ->> 'campo') then raise exception 'CONTA_LUGAR'; end if;
    if x ->> 'fazenda' is not null and not exists (select 1 from public.maps_items where empresa = v_empresa and kind = 'farms' and id = x ->> 'fazenda') then raise exception 'CONTA_LUGAR'; end if;
    if (x ->> 'data')::date not between date '2000-01-01' and current_date + 400 then raise exception 'CONTA_DATA'; end if;
    if (x ->> 'valor')::numeric <= 0 then raise exception 'CONTA_VALOR'; end if;
    select * into v_antes from public.contas where id = (x ->> 'id')::uuid;
    if found and v_antes.empresa <> v_empresa then raise exception 'CONTA_ACESSO'; end if;
    insert into public.contas as c (id, empresa, campo, fazenda, data, descricao, quem, nota, valor, por, por_nome) values ((x ->> 'id')::uuid, v_empresa, x ->> 'campo', x ->> 'fazenda', (x ->> 'data')::date, btrim(x ->> 'descricao'), btrim(coalesce(x ->> 'quem', '')), btrim(coalesce(x ->> 'nota', '')), round((x ->> 'valor')::numeric, 2), u.id, u.nome)
      on conflict (id) do update set campo = excluded.campo, fazenda = excluded.fazenda, data = excluded.data, descricao = excluded.descricao, quem = excluded.quem, nota = excluded.nota, valor = excluded.valor, mudou_em = now() returning * into v_nova;
    if v_antes.id is not null then perform public.solo_audita('alterou', left(format('Conta %s, de %s para %s, %s', v_antes.descricao, public.reais(v_antes.valor), public.reais(v_nova.valor), to_char(v_nova.data, 'DD/MM/YYYY')), 300)); end if;
    n := n + 1; v_soma := v_soma + v_nova.valor;
  end loop;
  if n = 1 and v_antes.id is null then
    v_onde := coalesce(lower(public.solo_talhao(v_empresa, v_nova.campo)), 'fazenda');
    perform public.solo_audita('criou', left(format('Conta %s, %s, %s', v_nova.descricao, public.reais(v_nova.valor), v_onde), 300));
  elsif n > 1 then perform public.solo_audita('criou', format('%s contas coladas da planilha, somando %s', n, public.reais(v_soma))); end if;
  return n;
end $$;
create or replace function public.conta_excluir(p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
declare c public.contas;
begin
  if public.minha_empresa() is null or not public.cuida_das_ordens() then raise exception 'CONTA_ACESSO'; end if;
  delete from public.contas where id = p_id and empresa = public.minha_empresa() returning * into c;
  if found then perform public.solo_audita('excluiu', left(format('Conta %s, %s, de %s', c.descricao, public.reais(c.valor), to_char(c.data, 'DD/MM/YYYY')), 300)); end if;
end $$;
revoke all on function public.contas_salvar(jsonb), public.conta_excluir(uuid) from public, anon;
grant execute on function public.contas_salvar(jsonb), public.conta_excluir(uuid) to authenticated;

-- anotação do visitante: uma por talhão. Some com o acesso dele, a não ser que o Escritório guarde
create table if not exists public.anotacoes (id uuid primary key, empresa text not null references public.empresas (codigo) on delete cascade, campo text not null, texto text not null default '' check (length(texto) <= 4000), por uuid references public.perfis (id) on delete set null, por_nome text not null, criado_em timestamptz not null default now(), mudou_em timestamptz not null default now(), guardada_em timestamptz, guardada_por text, avisou_em timestamptz);
create unique index if not exists anotacoes_uma on public.anotacoes (por, campo) where guardada_em is null;
create index if not exists anotacoes_empresa on public.anotacoes (empresa, campo);
create table if not exists public.anotacoes_arquivos (id uuid primary key, anotacao uuid not null references public.anotacoes (id) on delete cascade, empresa text not null references public.empresas (codigo) on delete cascade, tipo text not null check (tipo in ('foto', 'pdf')), ordem smallint not null default 0, nome text not null default '' check (length(nome) <= 120), paginas smallint, dados text not null check ((tipo = 'foto' and dados ~ '^data:image/(jpeg|webp|png);base64,' and length(dados) <= 500000) or (tipo = 'pdf' and dados ~ '^data:application/pdf;base64,' and length(dados) <= 4200000)));
create index if not exists anotacoes_arquivos_de on public.anotacoes_arquivos (anotacao);
alter table public.anotacoes enable row level security; alter table public.anotacoes_arquivos enable row level security;
revoke all on public.anotacoes, public.anotacoes_arquivos from anon, authenticated;
grant select on public.anotacoes, public.anotacoes_arquivos to authenticated;
/* quem lê: o próprio visitante, o Escritório e a chefia. Outro visitante e o operador, não */
create or replace function public.anotacao_ve(p_empresa text, p_por uuid, p_guardada timestamptz) returns boolean language sql stable security definer set search_path to '' as $$
  select p_empresa = public.minha_empresa() and (p_por = auth.uid() or (coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) and (p_guardada is not null or exists (select 1 from public.perfis where id = p_por and (vence_em is null or vence_em > now())))))
$$;
revoke all on function public.anotacao_ve(text, uuid, timestamptz) from public, anon;
grant execute on function public.anotacao_ve(text, uuid, timestamptz) to authenticated;
drop policy if exists "quem pode" on public.anotacoes; drop policy if exists "quem pode" on public.anotacoes_arquivos;
create policy "quem pode" on public.anotacoes for select using (public.anotacao_ve(empresa, por, guardada_em));
create policy "quem pode" on public.anotacoes_arquivos for select using (exists (select 1 from public.anotacoes a where a.id = anotacao));
create or replace function public.anotacao_salvar(p_id uuid, p_campo text, p_texto text) returns uuid language plpgsql security definer set search_path to '' as $$
declare u public.perfis; a public.anotacoes; v_onde text;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao <> 'VISITANTE' then raise exception 'ANOTA_ACESSO'; end if;
  if not exists (select 1 from public.maps_items where empresa = u.empresa and kind = 'fields' and id = p_campo and not deleted) then raise exception 'ANOTA_TALHAO'; end if;
  perform pg_advisory_xact_lock(hashtext('anota:' || u.id));
  select * into a from public.anotacoes where por = u.id and campo = p_campo and guardada_em is null;
  if found then update public.anotacoes set texto = btrim(coalesce(p_texto, '')), mudou_em = now() where id = a.id; return a.id; end if;
  if exists (select 1 from public.anotacoes where id = p_id) then raise exception 'ANOTA_GUARDADA'; end if;
  if (select count(*) from public.anotacoes where por = u.id) >= 60 then raise exception 'ANOTA_LIMITE'; end if;
  insert into public.anotacoes (id, empresa, campo, texto, por, por_nome) values (p_id, u.empresa, p_campo, btrim(coalesce(p_texto, '')), u.id, u.nome);
  v_onde := lower(public.solo_talhao(u.empresa, p_campo));
  perform public.avisar_editor(u.empresa, 'Anotação no ' || v_onde, format('%s escreveu uma anotação no %s. Abra o talhão, na pasta Anotações. Ela some junto com o acesso, se ninguém guardar.', u.nome, v_onde), u.nome);
  perform public.avisar_adm(u.empresa, 'Anotação no ' || v_onde, format('%s escreveu uma anotação no %s. Abra o talhão, na pasta Anotações.', u.nome, v_onde), 'geral', u.nome);
  return p_id;
end $$;
create or replace function public.anotacao_arquivo(p_id uuid, p_anotacao uuid, p_tipo text, p_ordem int, p_nome text, p_paginas int, p_dados text) returns void language plpgsql security definer set search_path to '' as $$
declare a public.anotacoes;
begin
  select * into a from public.anotacoes where id = p_anotacao and por = auth.uid() and empresa = public.minha_empresa() for update;
  if not found then raise exception 'ANOTA_ACESSO'; end if;
  if exists (select 1 from public.anotacoes_arquivos where id = p_id) then return; end if;
  if a.guardada_em is not null then raise exception 'ANOTA_GUARDADA'; end if;
  if (select count(*) from public.anotacoes_arquivos where anotacao = a.id and tipo = p_tipo) >= (case p_tipo when 'foto' then 6 else 1 end) then raise exception 'ANOTA_LIMITE'; end if;
  if (select coalesce(sum(length(dados)), 0) from public.anotacoes_arquivos where empresa = a.empresa) > 80000000 then raise exception 'ANOTA_CHEIO'; end if;
  insert into public.anotacoes_arquivos (id, anotacao, empresa, tipo, ordem, nome, paginas, dados) values (p_id, a.id, a.empresa, p_tipo, p_ordem, left(btrim(coalesce(p_nome, '')), 120), p_paginas, p_dados);
  update public.anotacoes set mudou_em = now() where id = a.id;
end $$;
create or replace function public.anotacao_tirar(p_arquivo uuid) returns void language sql security definer set search_path to '' as $$
  delete from public.anotacoes_arquivos f using public.anotacoes a where f.id = p_arquivo and a.id = f.anotacao and a.por = auth.uid() and a.guardada_em is null and a.empresa = public.minha_empresa()
$$;
create or replace function public.anotacao_apagar(p_id uuid) returns void language sql security definer set search_path to '' as $$
  delete from public.anotacoes where id = p_id and por = auth.uid() and guardada_em is null and empresa = public.minha_empresa()
$$;
create or replace function public.anotacao_guardar(p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis; a public.anotacoes;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or not coalesce(public.pode_editar(), false) then raise exception 'ANOTA_ACESSO'; end if;
  update public.anotacoes set guardada_em = now(), guardada_por = u.nome where id = p_id and empresa = u.empresa and guardada_em is null and public.anotacao_ve(empresa, por, guardada_em) returning * into a;
  if not found then return; end if;
  perform public.solo_audita('acesso', format('Guardou a anotação de %s no %s', a.por_nome, lower(coalesce(public.solo_talhao(a.empresa, a.campo), 'talhão excluído'))));
end $$;
/* quando some: acompanha o prazo do visitante, mesmo renovado */
create or replace function public.anotacoes_prazos() returns table (id uuid, some_em timestamptz) language sql stable security definer set search_path to '' as $$
  select a.id, p.vence_em from public.anotacoes a join public.perfis p on p.id = a.por where a.empresa = public.minha_empresa() and a.guardada_em is null and public.anotacao_ve(a.empresa, a.por, a.guardada_em)
$$;
revoke all on function public.anotacao_salvar(uuid, text, text), public.anotacao_arquivo(uuid, uuid, text, int, text, int, text), public.anotacao_tirar(uuid), public.anotacao_apagar(uuid), public.anotacao_guardar(uuid), public.anotacoes_prazos() from public, anon;
grant execute on function public.anotacao_salvar(uuid, text, text), public.anotacao_arquivo(uuid, uuid, text, int, text, int, text), public.anotacao_tirar(uuid), public.anotacao_apagar(uuid), public.anotacao_guardar(uuid), public.anotacoes_prazos() to authenticated;
-- a conta do visitante saiu, por prazo ou por exclusão: o que não foi guardado sai junto, com fotos e PDF
create or replace function public.anotacoes_somem() returns trigger language plpgsql security definer set search_path to '' as $$ begin delete from public.anotacoes where por = old.id and guardada_em is null; return old; end $$;
drop trigger if exists anotacoes_somem on public.perfis;
create trigger anotacoes_somem before delete on public.perfis for each row execute function public.anotacoes_somem();
create or replace function public.anotacoes_avisar() returns void language plpgsql security definer set search_path to '' as $$
declare a record; v_hora int := extract(hour from now() at time zone 'America/Sao_Paulo');
begin
  delete from public.anotacoes x using public.perfis p where p.id = x.por and x.guardada_em is null and p.vence_em <= now();
  if v_hora not between 6 and 20 then return; end if;
  for a in update public.anotacoes x set avisou_em = now() from public.perfis p where p.id = x.por and x.guardada_em is null and p.vence_em between now() and now() + interval '24 hours' and (x.avisou_em is null or x.avisou_em < p.vence_em - interval '30 hours') returning x.empresa, x.por_nome, x.campo, p.vence_em loop
    perform public.avisar_editor(a.empresa, format('A anotação de %s some %s', a.por_nome, case when (a.vence_em at time zone 'America/Sao_Paulo')::date > (now() at time zone 'America/Sao_Paulo')::date then 'amanhã' else 'hoje' end), format('Está no %s e some em %s, junto com o acesso. Para ficar, abra o talhão, Anotações, e toque em Guardar.', lower(public.solo_talhao(a.empresa, a.campo)), to_char(a.vence_em at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"MI')), 'Syncronag Maps');
  end loop;
end $$;
revoke all on function public.anotacoes_avisar(), public.anotacoes_somem() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.talhao_tem_historico(p_empresa text, p_campo text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.ordens where empresa = p_empresa and campo = p_campo)
    or exists (select 1 from public.servicos where empresa = p_empresa and campo = p_campo)
    or exists (select 1 from public.solo_amostras where empresa = p_empresa and campo = p_campo)
    or exists (select 1 from public.solo_tratos where empresa = p_empresa and campo = p_campo)
    or exists (select 1 from public.contas where empresa = p_empresa and campo = p_campo)
    or exists (select 1 from public.anotacoes where empresa = p_empresa and campo = p_campo and guardada_em is not null)
    or exists (select 1 from public.colheitas where empresa = p_empresa and campo = p_campo)
    or exists (select 1 from public.tonel_movimentos where empresa = p_empresa and campo = p_campo)
    or exists (select 1 from public.maps_items where empresa = p_empresa and kind = 'plantings' and starts_with(id, p_campo || '|') and not deleted
      and (coalesce(data ->> 'planted', '') <> '' or coalesce(data ->> 'harvest', '') <> '' or coalesce(data ->> 'yield', '') <> '' or coalesce(data ->> 'notes', '') <> '' or coalesce(data ->> 'variety', '') <> ''))
$function$;

CREATE OR REPLACE FUNCTION public.encerrar_testes()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e record; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date; v_hora int := extract(hour from now() at time zone 'America/Sao_Paulo');
begin
  for e in update public.empresas set ativa = false where ativa and not excluida and teste_ate < v_hoje and codigo <> 'syncronag' returning codigo loop
    insert into public.auditoria (empresa, por_nome, papel, tipo, alvo) values (e.codigo, 'Sistema', 'SUPORTE', 'acesso', 'Prazo de teste terminou. Empresa bloqueada');
  end loop;
  if v_hora >= 8 then
    for e in update public.empresas set teste_avisado = v_hoje where ativa and not excluida and teste_ate - v_hoje in (3, 1) and teste_avisado is distinct from v_hoje returning codigo, teste_ate loop
      insert into public.avisos (empresa, titulo, texto, para, categoria, por_nome) values (e.codigo, 'Seu teste está terminando',
        'O teste do Syncronag Maps vai até ' || to_char(e.teste_ate, 'DD/MM/YYYY') || '. Para continuar, fale com a nossa equipe. Tudo que você cadastrou fica guardado.', 'ADM', 'geral', 'Syncronag');
    end loop;
  end if;
  begin perform public.anotacoes_avisar(); exception when others then raise warning 'anotações: %', sqlerrm; end;
  -- dados de contato de quem já foi respondido não ficam para sempre
  delete from public.interessados where coalesce(respondido_em, em) < now() - interval '180 days';
end $function$;

CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas', 'contas', 'anotacoes'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text), ''[]'') from public.%I x where x.empresa = $1%s', t, case when t = 'anotacoes' then ' and x.guardada_em is not null' else '' end) into l using p_empresa;
    v := v || jsonb_build_object(t, l); n := n + jsonb_array_length(l);
  end loop;
  select coalesce(jsonb_agg(to_jsonb(p) order by to_jsonb(p)::text), '[]') into l from public.ordens_produtos p join public.ordens o on o.id = p.ordem where o.empresa = p_empresa;
  v := v || jsonb_build_object('ordens_produtos', l);
  if n = 0 then return null; end if;
  v_resumo := md5(v::text);
  select id, resumo into u from public.copias_gestao where empresa = p_empresa order by id desc limit 1;
  if u.resumo = v_resumo then
    update public.copias_gestao set ate = now() where id = u.id;
    return u.id;
  end if;
  insert into public.copias_gestao (empresa, resumo, dados) values (p_empresa, v_resumo, v) returning id into v_id;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.devolver_gestao(p_id bigint)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.copias_gestao; t text; n int := 0; m int;
begin
  select * into c from public.copias_gestao where id = p_id;
  if not found then raise exception 'COPIA'; end if;
  perform set_config('app.devolve', '1', true);
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas', 'contas', 'anotacoes'] loop
    -- quem registrou pode já ter saído do sistema
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, case when x ? ''por'' and not exists (select 1 from auth.users w where w.id = (x ->> ''por'')::uuid) then x || ''{"por":null}'' else x end)).* from jsonb_array_elements($1) x on conflict do nothing', t) using c.dados -> t;
    get diagnostics m = row_count; n := n + m;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.limpar_exclusoes()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p record; e record; v_validos text[]; v_marca text;
begin
  for e in select codigo from public.empresas where excluida and excluir_em <= now() and codigo <> 'syncronag' loop
    begin
      delete from public.pedidos where empresa = e.codigo;
      delete from public.auditoria_selos where empresa = e.codigo;
      delete from public.auditoria where empresa = e.codigo;
      delete from public.avisos where empresa = e.codigo;
      delete from public.maps_plugin_items where empresa = e.codigo;
      delete from public.maps_items where empresa = e.codigo;
      delete from public.plugins where empresa = e.codigo;
      delete from auth.users where id in (select id from public.perfis where empresa = e.codigo);
      delete from public.empresas where codigo = e.codigo;
    exception when others then raise warning 'exclusão de %: %', e.codigo, sqlerrm; end;
  end loop;

  for p in select * from public.perfis where excluir_em <= now() or vence_em <= now() loop
    begin
      -- o histórico da empresa continua, sem o nome da pessoa
      select coalesce(array_agg(s.codigo), '{}') into v_validos from public.auditoria_selos s, lateral public.auditoria_resumida(s.empresa, s.de, s.ate) c where s.empresa = p.empresa and c.hash = s.hash;
      v_marca := p.nome || ' (' || p.login || ')';
      update public.auditoria set alvo = replace(replace(alvo, 'Usuário ' || v_marca, 'Usuário excluído'), v_marca, 'usuário excluído') where empresa = p.empresa and position(v_marca in alvo) > 0;
      update public.auditoria set por = null, por_nome = 'Usuário excluído',
        antes = case when tipo = 'acesso' then null else antes end, depois = case when tipo = 'acesso' then null else depois end
        where empresa = p.empresa and por = p.id;
      update public.pedidos set perfil_nome = 'Usuário excluído', motivo = '' where perfil = p.id;
      update public.pedidos set por = null, por_nome = 'Usuário excluído' where por = p.id;
      update public.ordens set por = null, por_nome = 'Usuário excluído' where por = p.id;
      update public.servicos_pintura set nome = 'Usuário excluído' where pessoa = p.id;
      update public.ocorrencias set pessoa_nome = 'Usuário excluído' where pessoa = p.id;
      update public.rotinas_feitas set por_nome = 'Usuário excluído' where por = p.id;
      update public.servicos set terminou_por = 'Usuário excluído' where operador = p.id and terminou_por = p.nome;
      update public.contas set por_nome = 'Usuário excluído' where por = p.id;
      delete from public.entregas where pessoa = p.id;
      -- estes guardam só o nome: não mexe se outra pessoa da empresa se chama igual
      if not exists (select 1 from public.perfis x where x.empresa = p.empresa and x.nome = p.nome and x.id <> p.id) then
        update public.estoque_movimentos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.tonel_movimentos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.animais_eventos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.pecuaria_giros set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.ordenhas set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.solo_laudos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.tvs set ligada_por = 'Usuário excluído' where empresa = p.empresa and ligada_por = p.nome;
      end if;
      update public.auditoria_selos s set hash = c.hash, nota = 'Selo refeito em ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || ': o nome de uma pessoa saiu por exclusão de dados. O restante não mudou.'
        from public.auditoria_selos b, lateral public.auditoria_resumida(b.empresa, b.de, b.ate) c
        where b.codigo = s.codigo and s.codigo = any (v_validos) and c.hash <> s.hash;
      delete from auth.users where id = p.id;
    exception when others then raise warning 'exclusão do perfil %: %', p.id, sqlerrm; end;
  end loop;
end $function$;
