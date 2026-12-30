-- Ocorrência: "não estou trabalhando porque furou o pneu, agora, às 8h". Três toques, com ou sem sinal.
-- Ninguém apaga: corrige-se com observação.
create table if not exists public.ocorrencias (
  id uuid primary key, empresa text not null references public.empresas (codigo) on delete cascade, motivo text not null check (motivo in ('quebrou', 'pneu', 'chuva', 'diesel', 'acidente', 'outro')),
  gravidade text not null default 'simples' check (gravidade in ('simples', 'seria', 'acidente')), texto text check (length(texto) <= 300), parado boolean not null default true,
  servico uuid, ordem uuid references public.ordens (id) on delete set null, maquina uuid references public.ordens_equipamentos (id) on delete set null, maquina_nome text not null default '', campo text, local text check (length(local) <= 60),
  pessoa uuid references public.perfis (id) on delete set null, pessoa_nome text not null default '', inicio_em timestamptz not null, fim_em timestamptz, fim_por text, conferida_em timestamptz, conferida_por text, notas jsonb not null default '[]', criado_em timestamptz not null default now(), mudou_em timestamptz not null default now(), check (fim_em >= inicio_em));
comment on table public.ocorrencias is 'O que parou o trabalho. gravidade seria: o trator fica sinalizado até conferir. acidente: só a chefia encerra.';
create index if not exists ocorrencias_empresa on public.ocorrencias (empresa, inicio_em desc);
create unique index if not exists ocorrencias_uma_por_pessoa on public.ocorrencias (pessoa) where fim_em is null and pessoa is not null and gravidade <> 'acidente';
alter table public.ocorrencias enable row level security;
revoke all on public.ocorrencias from anon, authenticated;
grant select on public.ocorrencias to authenticated;
drop policy if exists "ve ocorrencias" on public.ocorrencias;
create policy "ve ocorrencias" on public.ocorrencias for select using (empresa = (select public.minha_empresa()) and (select public.plugin_ativo('servico')) and (pessoa = (select auth.uid()) or (select public.meu_papel()) in ('ADM', 'EDITOR')));
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'ocorrencias') then alter publication supabase_realtime add table public.ocorrencias; end if;
end $$;

create or replace function public.ocorrencia_nome(p text) returns text language sql immutable set search_path to '' as $$
  select case p when 'quebrou' then 'Quebrou' when 'pneu' then 'Pneu furado' when 'chuva' then 'Chuva' when 'diesel' then 'Sem diesel' when 'acidente' then 'Acidente' else 'Outra ocorrência' end
$$;

create or replace function public.ocorrencia_abrir(p_id uuid, p jsonb) returns text language plpgsql security definer set search_path to '' as $$
declare u public.perfis; s public.servicos; o public.ordens; m public.ordens_equipamentos; v_em timestamptz; v_grav text; v_onde text; v_texto text;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  if exists (select 1 from public.ocorrencias where id = p_id) then return 'ok'; end if;
  v_em := least(now(), greatest(coalesce((p ->> 'em')::timestamptz, now()), now() - interval '10 days'));
  v_grav := case when p ->> 'motivo' = 'acidente' then 'acidente' when (p ->> 'seria')::boolean then 'seria' else 'simples' end;
  select * into s from public.servicos where id = (p ->> 'servico')::uuid and empresa = u.empresa;
  select * into o from public.ordens where id = s.ordem and empresa = u.empresa;
  select * into m from public.ordens_equipamentos where empresa = u.empresa and classe = 'maquina' and id = coalesce((p ->> 'maquina')::uuid, o.maquina);
  -- a anterior ficou esquecida: uma aberta de cada vez
  update public.ocorrencias set fim_em = greatest(inicio_em, v_em), fim_por = u.nome, mudou_em = now() where pessoa = u.id and fim_em is null and gravidade <> 'acidente' and v_grav <> 'acidente';
  insert into public.ocorrencias (id, empresa, motivo, gravidade, texto, parado, servico, ordem, maquina, maquina_nome, campo, local, pessoa, pessoa_nome, inicio_em)
    values (p_id, u.empresa, p ->> 'motivo', v_grav, nullif(left(btrim(coalesce(p ->> 'texto', '')), 300), ''), coalesce((p ->> 'parado')::boolean, true), s.id, o.id, m.id, coalesce(m.nome, ''), coalesce(s.campo, p ->> 'campo'), coalesce(s.local, nullif(left(btrim(coalesce(p ->> 'local', '')), 60), '')), u.id, u.nome, v_em);
  v_onde := case when s.id is not null then ', ' || public.onde(u.empresa, s.campo, s.local) else '' end;
  v_texto := format('%s%s, %s%s%s. Aberta por %s às %s.', public.ocorrencia_nome(p ->> 'motivo'), case when v_grav = 'seria' then ' (séria)' else '' end, coalesce(nullif(m.nome, ''), 'sem máquina'), v_onde, coalesce(', OS ' || o.numero, ''), u.nome, to_char(v_em at time zone 'America/Sao_Paulo', 'HH24:MI'));
  perform public.solo_audita('acesso', 'Ocorrência: ' || v_texto);
  perform public.avisar_editor(u.empresa, case when v_grav = 'acidente' then 'Acidente' else 'Ocorrência' end, v_texto, u.nome);
  perform public.avisar_adm(u.empresa, case when v_grav = 'acidente' then 'Acidente' else 'Ocorrência' end, v_texto, case when v_grav = 'acidente' then 'urgente' else 'geral' end, u.nome);
  return 'ok';
end $$;

create or replace function public.ocorrencia_fechar(p_id uuid, p_em timestamptz default null, p_nota text default null) returns text language plpgsql security definer set search_path to '' as $$
declare u public.perfis; x public.ocorrencias; v_em timestamptz; v_chefe boolean;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  select * into x from public.ocorrencias where id = p_id and empresa = u.empresa for update;
  if not found then return 'sumiu'; end if;
  v_chefe := u.papel in ('ADM', 'EDITOR');
  if x.pessoa is distinct from u.id and not v_chefe then raise exception 'SERVICO_OUTRO'; end if;
  -- acidente com pessoa: só a chefia encerra
  if x.gravidade = 'acidente' and u.papel <> 'ADM' then raise exception 'OCORRENCIA_CHEFIA'; end if;
  if x.fim_em is not null then return 'ok'; end if;
  v_em := greatest(x.inicio_em, least(now(), coalesce(p_em, now())));
  update public.ocorrencias set fim_em = v_em, fim_por = u.nome, mudou_em = now(), notas = case when nullif(btrim(coalesce(p_nota, '')), '') is null then notas else notas || jsonb_build_array(jsonb_build_object('em', now(), 'por', u.nome, 'texto', left(btrim(p_nota), 300))) end,
    -- só a séria espera conferência. Na Lista, vai direto para o histórico
    conferida_em = case when gravidade <> 'seria' or v_chefe or public.minha_lista() then v_em end, conferida_por = case when v_chefe then u.nome end where id = p_id;
  perform public.solo_audita('acesso', format('Resolveu a ocorrência: %s, %s', lower(public.ocorrencia_nome(x.motivo)), coalesce(nullif(x.maquina_nome, ''), 'sem máquina')));
  return 'ok';
end $$;

create or replace function public.ocorrencia_conferir(p_id uuid, p_nota text default null) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.papel not in ('ADM', 'EDITOR') then raise exception 'SERVICO_ACESSO'; end if;
  update public.ocorrencias set conferida_em = now(), conferida_por = u.nome, mudou_em = now(), notas = case when nullif(btrim(coalesce(p_nota, '')), '') is null then notas else notas || jsonb_build_array(jsonb_build_object('em', now(), 'por', u.nome, 'texto', left(btrim(p_nota), 300))) end where id = p_id and empresa = u.empresa and fim_em is not null and conferida_em is null;
  if found then perform public.solo_audita('acesso', 'Conferiu a máquina depois da ocorrência'); end if;
end $$;

create or replace function public.ocorrencia_nota(p_id uuid, p_texto text) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or nullif(btrim(coalesce(p_texto, '')), '') is null then return; end if;
  update public.ocorrencias set notas = notas || jsonb_build_array(jsonb_build_object('em', now(), 'por', u.nome, 'texto', left(btrim(p_texto), 300))), mudou_em = now() where id = p_id and empresa = u.empresa and (pessoa = u.id or u.papel in ('ADM', 'EDITOR')) and jsonb_array_length(notas) < 40;
end $$;

-- continuar com outro trator: o tempo e o horímetro daqui em diante são da máquina certa
create or replace function public.servico_trocar_maquina(p_servico uuid, p_maquina uuid) returns text language plpgsql security definer set search_path to '' as $$
declare u public.perfis; s public.servicos; o public.ordens; m public.ordens_equipamentos;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' then raise exception 'SERVICO_ACESSO'; end if;
  select * into s from public.servicos where id = p_servico and empresa = u.empresa;
  if not found or s.status = 'feito' then return 'sumiu'; end if;
  if s.operador is not null and s.operador <> u.id and not coalesce(s.equipe @> jsonb_build_array(jsonb_build_object('id', u.id)), false) and u.papel not in ('ADM', 'EDITOR') then raise exception 'SERVICO_OUTRO'; end if;
  select * into m from public.ordens_equipamentos where id = p_maquina and empresa = u.empresa and classe = 'maquina';
  select * into o from public.ordens where id = s.ordem and aberta for update;
  if m.id is null or o.id is null then return 'sumiu'; end if;
  if o.maquina is not distinct from m.id then return 'ok'; end if;
  update public.ordens set maquina = m.id, maquina_nome = m.nome, hor_inicial = m.horimetro, hor_final = m.horimetro, trocas = coalesce(trocas, '[]') || jsonb_build_array(jsonb_build_object('de', o.maquina_nome, 'hor_inicial', o.hor_inicial, 'para', m.nome, 'por', u.nome, 'em', now())) where id = o.id;
  perform public.audita_ordem('alterou', format('OS %s: trocou %s por %s', o.numero, coalesce(nullif(o.maquina_nome, ''), 'sem máquina'), m.nome));
  return 'ok';
end $$;
alter table public.ordens add column if not exists trocas jsonb;
comment on column public.ordens.trocas is 'Máquina trocada no meio do serviço: de, hor_inicial, para, por, em.';

-- telefone de cada pessoa, para o botão de acidente ligar para a chefia
alter table public.perfis add column if not exists telefone text check (telefone is null or telefone ~ '^[0-9]{10,13}$');
create or replace function public.telefone_salvar(p_pessoa uuid, p_telefone text) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis; v text := nullif(regexp_replace(coalesce(p_telefone, ''), '[^0-9]', '', 'g'), '');
begin
  select * into u from public.perfis where id = p_pessoa;
  if not found or public.meu_papel() is null or not (p_pessoa = auth.uid() or public.meu_papel() = 'SUPORTE' or (public.meu_papel() in ('ADM', 'EDITOR') and u.empresa = public.minha_empresa())) then raise exception 'SERVICO_ACESSO'; end if;
  if v is not null and v !~ '^[0-9]{10,13}$' then raise exception 'TELEFONE'; end if;
  update public.perfis set telefone = v where id = p_pessoa;
end $$;
create or replace function public.telefones_da_chefia() returns table (nome text, funcao text, telefone text) language sql stable security definer set search_path to '' as $$
  select nome, funcao, telefone from public.perfis where empresa = public.minha_empresa() and papel in ('ADM', 'EDITOR') and ativo and excluir_em is null and telefone is not null and id <> auth.uid() order by papel, nome limit 6
$$;

-- o celular do operador pergunta de tempos em tempos, com a chave do aparelho, se chegou serviço novo
create or replace function public.novidades(p_chave text, p_desde timestamptz) returns json language plpgsql security definer set search_path to '' as $$
declare k public.entregas; u public.perfis; v_desde timestamptz := greatest(coalesce(p_desde, now()), now() - interval '2 days');
begin
  update public.entregas set usada_em = now() where chave = encode(sha256(convert_to(coalesce(p_chave, ''), 'UTF8')), 'hex') returning * into k;
  if not found then raise exception 'SERVICO_CHAVE'; end if;
  select p.* into u from public.perfis p join public.empresas e on e.codigo = p.empresa and e.ativa and not e.excluida where p.id = k.pessoa and p.ativo and p.excluir_em is null and p.funcao in ('OPERADOR', 'TECNICO') and exists (select 1 from public.plugins where empresa = p.empresa and plugin = 'servico' and status = 'ativo');
  if not found then return json_build_object('agora', now(), 'novos', '[]'::json); end if;
  return json_build_object('agora', now(), 'novos', (select coalesce(json_agg(json_build_object('nome', coalesce(s.nome, public.servico_nome(s.tipo)), 'onde', coalesce(s.local, public.solo_talhao(s.empresa, s.campo)), 'urgente', s.prioridade = 1, 'devolvido', s.devolvido is not null) order by s.prioridade nulls last, s.dia), '[]') from (select * from public.servicos s where s.empresa = u.empresa and s.status in ('programado', 'parado') and s.terminou_em is null
      and (s.operador = u.id or s.equipe @> jsonb_build_array(jsonb_build_object('id', u.id)) or (s.operador is null and s.equipe is null)) and (s.criado_em > v_desde or (s.devolvido is not null and s.mudou_em > v_desde)) and not exists (select 1 from public.ordens o where o.id = s.ordem and o.por = u.id) order by s.prioridade nulls last limit 6) s));
end $$;
revoke all on function public.ocorrencia_abrir(uuid, jsonb), public.ocorrencia_fechar(uuid, timestamptz, text), public.ocorrencia_conferir(uuid, text), public.ocorrencia_nota(uuid, text), public.servico_trocar_maquina(uuid, uuid), public.telefone_salvar(uuid, text), public.telefones_da_chefia(), public.novidades(text, timestamptz), public.ocorrencia_nome(text) from public, anon;
grant execute on function public.ocorrencia_abrir(uuid, jsonb), public.ocorrencia_fechar(uuid, timestamptz, text), public.ocorrencia_conferir(uuid, text), public.ocorrencia_nota(uuid, text), public.servico_trocar_maquina(uuid, uuid), public.telefone_salvar(uuid, text), public.telefones_da_chefia() to authenticated;
grant execute on function public.novidades(text, timestamptz) to anon, authenticated;

CREATE OR REPLACE FUNCTION public.tv_semana(p_segredo text, p_versao text DEFAULT ''::text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tvs; v_cenas jsonb; v_seg date := date_trunc('week', now() at time zone 'America/Sao_Paulo')::date; v_ordens json := '[]'; v_toneis json := '[]'; v_estoque json := '[]'; v_versao text; v_jeito text; v_rotinas json := '[]'; v_oc json := '[]'; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select x.* into t from public.tvs x join public.empresas e on e.codigo = x.empresa and e.ativa and not e.excluida where x.segredo = public.tv_resumo(coalesce(p_segredo, ''));
  if not found or not exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'tv' and status = 'ativo') then return json_build_object('estado', 'desligado'); end if;
  v_cenas := coalesce(t.ajustes -> 'cenas', '[]');
  if (v_cenas ? 'agenda' or v_cenas ? 'resumo') then
    select coalesce(json_agg(x order by x.dia, x.prioridade nulls last, x.id), '[]') into v_ordens from (
      -- vai também a semana seguinte: no domingo, a agenda já mostra ela
      -- a que ainda está no rascunho do cronograma não aparece
      (select o.id, o.campo, o.local, case when o.aberta then o.data else coalesce(o.data_final, o.data) end dia, case when o.tipo = 'Outro serviço' then coalesce(nullif(left(btrim(o.observacao), 60), ''), o.tipo) else o.tipo end nome, o.prioridade, not o.aberta feita, coalesce(o.bracal, false) bracal, o.area, o.numero, coalesce(o.por_dia, false) por_dia, (select e.v ->> 'de' from jsonb_array_elements(o.mudancas) with ordinality e(v, n) order by e.n desc limit 1) veio_de, public.servico_situacao(s.status, s.feito, s.bracal, s.terminou_em, s.comecou_em, o.aberta) situacao,
          s.status = 'andando' and (s.bracal or s.mudou_em > now() - interval '30 minutes') andando, public.servico_situacao(s.status, s.feito, s.bracal, s.terminou_em, s.comecou_em, o.aberta) = 'conferir' conferir
        from public.ordens o left join lateral (select * from public.servicos s where s.ordem = o.id order by s.criado_em desc limit 1) s on true
        where o.empresa = t.empresa and exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'ordens' and status = 'ativo') and case when o.aberta then o.data <= v_seg + 13 and not (o.missao is not null and o.enviada_em is null) else coalesce(o.data_final, o.data) between v_seg and v_seg + 6 end order by o.aberta desc, o.data desc limit 400)
      union all
      (select s.id, s.campo, s.local, case when s.status = 'feito' then coalesce((coalesce(s.terminou_em, s.fim_em) at time zone 'America/Sao_Paulo')::date, s.dia) else s.dia end, coalesce(s.nome, public.servico_nome(s.tipo)), s.prioridade, s.status = 'feito', coalesce(s.bracal, false), null, null, false, null, public.servico_situacao(s.status, s.feito, s.bracal, s.terminou_em, s.comecou_em, true), s.status = 'andando' and (s.bracal or s.mudou_em > now() - interval '30 minutes'), public.servico_situacao(s.status, s.feito, s.bracal, s.terminou_em, s.comecou_em, true) = 'conferir'
        from public.servicos s where s.empresa = t.empresa and s.ordem is null and exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'servico' and status = 'ativo') and s.dia <= v_seg + 13 and (s.status <> 'feito' or coalesce((coalesce(s.terminou_em, s.fim_em) at time zone 'America/Sao_Paulo')::date, s.dia) >= v_seg) order by s.dia desc limit 200)) x;
  end if;
  if v_cenas ? 'toneis' and exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'toneis' and status = 'ativo') then
    select coalesce(json_agg(json_build_object('id', x.id, 'nome', x.nome, 'tipo', x.tipo, 'capacidade', x.capacidade, 'origem', x.origem, 'ref', x.ref, 'entrou', x.entrou, 'saiu', x.saiu, 'minimo', x.minimo, 'cultura', x.cultura, 'centro', x.centro) order by x.criado_em), '[]') into v_toneis from public.toneis x where x.empresa = t.empresa and not coalesce(x.oculto, false);
    select coalesce(json_agg(json_build_object('id', i.id, 'nome', i.nome, 'categoria', i.categoria, 'unidade', i.unidade, 'saldo', i.saldo)), '[]') into v_estoque from public.estoque_itens i where i.empresa = t.empresa and i.id::text in (select ref from public.toneis where empresa = t.empresa and origem = 'estoque');
  end if;
  select jeito into v_jeito from public.empresas where codigo = t.empresa;
  if v_jeito = 'lista' and v_cenas ? 'agenda' then
    select coalesce(json_agg(json_build_object('id', r.id, 'nome', r.nome, 'local', r.local, 'campo', r.campo, 'feita', coalesce(m.feita, false)) order by r.nome), '[]') into v_rotinas
      from public.rotinas r left join public.rotinas_feitas m on m.rotina = r.id and m.dia = v_hoje where r.empresa = t.empresa and r.ativa and extract(dow from v_hoje)::int = any(r.dias);
  end if;
  -- a TV fica à vista de todos: o que houve, com que máquina e onde. Nunca quem
  select coalesce(json_agg(json_build_object('id', x.id, 'motivo', x.motivo, 'gravidade', x.gravidade, 'maquina', nullif(x.maquina_nome, ''), 'onde', coalesce(x.local, public.solo_talhao(x.empresa, x.campo)), 'campo', x.campo, 'desde', x.inicio_em) order by x.inicio_em), '[]') into v_oc from public.ocorrencias x where x.empresa = t.empresa and x.fim_em is null and x.inicio_em > now() - interval '3 days';
  v_versao := md5(concat_ws('|', v_seg, v_jeito, v_oc, v_rotinas, v_ordens, v_toneis, v_estoque));
  if v_versao = p_versao then return json_build_object('estado', 'igual'); end if;
  return json_build_object('estado', 'ok', 'versao', v_versao, 'segunda', v_seg, 'jeito', v_jeito, 'ocorrencias', v_oc, 'rotinas', v_rotinas, 'ordens', v_ordens, 'toneis', v_toneis, 'estoque', v_estoque);
end $function$;

CREATE OR REPLACE FUNCTION public.lista_apoio()
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if public.minha_empresa() is null or not public.ve_as_ordens() then return json_build_object('produtos', '[]'::json, 'implementos', '[]'::json, 'maquinas', '[]'::json); end if;
  return json_build_object(
    'maquinas', (select coalesce(json_agg(json_build_object('id', id, 'nome', nome) order by nome), '[]') from public.ordens_equipamentos where empresa = public.minha_empresa() and ativo and classe = 'maquina'),
    'produtos', (select coalesce(json_agg(json_build_object('id', id, 'nome', nome, 'unidade', unidade) order by nome), '[]') from public.estoque_itens where empresa = public.minha_empresa() and ativo and public.minha_lista() and categoria not in ('Combustível', 'Medicação')),
    'implementos', (select coalesce(json_agg(json_build_object('id', id, 'nome', nome, 'largura', largura) order by nome), '[]') from public.ordens_equipamentos where empresa = public.minha_empresa() and ativo and largura is not null));
end $function$;

CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text), ''[]'') from public.%I x where x.empresa = $1', t) into l using p_empresa;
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

CREATE OR REPLACE FUNCTION public.meu_perfil()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'funcao', p.funcao, 'trocarSenha', p.trocar_senha,
    'jeito', e.jeito, 'telefone', p.telefone, 'aceitarTermos', p.funcao = 'ADM' and p.aceitou_em is null, 'venceEm', p.vence_em,
    'editaMapa', p.papel = 'EDITOR' or (p.papel = 'ADM' and e.adm_edita),
    'logo', (select extract(epoch from l.alterado_em)::bigint from public.empresas_logo l where l.empresa = p.empresa),
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and (p.vence_em is null or p.vence_em > now()) and e.ativa and not e.excluida and public.sessao_ok()
$function$;
