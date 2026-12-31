-- Cronograma: horário da propriedade, as três horas de cada serviço, e a mudança de serviço. Na Lista, nada disto funciona. O sistema não vigia: mostra o que não combina, e a empresa verifica.

create table if not exists public.horarios (empresa text not null references public.empresas (codigo) on delete cascade, fazenda text not null check (length(fazenda) <= 120), dias smallint[] not null default '{1,2,3,4,5}', inicio time not null, almoco time, volta time, saida time not null, tolerancia smallint not null default 20 check (tolerancia between 5 and 120), mudancas boolean not null default true, mudou_em timestamptz not null default now(), primary key (empresa, fazenda), check (saida > inicio and (almoco is null) = (volta is null) and (almoco is null or (almoco > inicio and volta > almoco and saida > volta))));
create table if not exists public.servicos_horas (servico uuid not null references public.servicos (id) on delete cascade, pessoa uuid not null references auth.users (id) on delete cascade, dia date not null, empresa text not null references public.empresas (codigo) on delete cascade, ordem uuid, pessoa_nome text not null, comecou_em timestamptz not null, /* a última posição que chegou */ sistema_fim timestamptz, informado_fim timestamptz, informado_em timestamptz, confirmado_fim timestamptz, horimetro_min int, situacao text not null default 'aberta' check (situacao in ('aberta', 'certa', 'conferir', 'confirmada', 'contestada')), nota text not null default '', conferido_por text, conferido_em timestamptz, primary key (servico, pessoa, dia));
create index if not exists servicos_horas_empresa on public.servicos_horas (empresa, dia desc);
create table if not exists public.horario_avisos (id uuid primary key, empresa text not null references public.empresas (codigo) on delete cascade, servico uuid, pessoa uuid references auth.users (id) on delete cascade, pessoa_nome text not null, tipo text not null check (tipo in ('fora', 'esqueci', 'ocorrencia', 'continua')), em timestamptz not null);
create index if not exists horario_avisos_empresa on public.horario_avisos (empresa, em desc);
create table if not exists public.mudancas (id uuid primary key, empresa text not null references public.empresas (codigo) on delete cascade, origem text not null check (origem in ('operador', 'chefia')), servico uuid, ordem uuid, de text not null default '', pessoa uuid references auth.users (id) on delete set null, pessoa_nome text not null, quem uuid references auth.users (id) on delete set null, quem_nome text not null default 'A administração', o_que text not null check (length(o_que) between 1 and 120), campo text, onde text not null default '' check (length(onde) <= 80), em timestamptz not null, ate timestamptz,
  situacao text not null default 'aberta' check (situacao in ('aberta', 'assumida', 'versoes', 'recebida')), respostas jsonb not null default '[]', recebida_em timestamptz, nova_ordem uuid, criado_em timestamptz not null default now());
create index if not exists mudancas_empresa on public.mudancas (empresa, em desc);

create or replace function public.meu_cronograma() returns boolean language sql stable security definer set search_path to '' as $$ select coalesce((select jeito = 'cronograma' from public.empresas where codigo = public.minha_empresa()), false) $$;
do $x$ declare t text; begin foreach t in array array['horarios', 'servicos_horas', 'horario_avisos', 'mudancas'] loop execute format('alter table public.%I enable row level security; revoke all on public.%I from anon, authenticated; grant select on public.%I to authenticated; drop policy if exists "ve" on public.%I', t, t, t, t); end loop; end $x$;
create policy "ve" on public.horarios for select using (empresa = (select public.minha_empresa()) and (select public.meu_cronograma()));
create policy "ve" on public.servicos_horas for select using (empresa = (select public.minha_empresa()) and (pessoa = (select auth.uid()) or (select public.meu_papel()) in ('ADM', 'EDITOR')));
create policy "ve" on public.horario_avisos for select using (empresa = (select public.minha_empresa()) and (pessoa = (select auth.uid()) or (select public.meu_papel()) in ('ADM', 'EDITOR')));
-- só a chefia, o Escritório, que organiza, e quem está envolvido. Nunca a TV
create policy "ve" on public.mudancas for select using (empresa = (select public.minha_empresa()) and ((select auth.uid()) in (pessoa, quem) or (select public.meu_papel()) in ('ADM', 'EDITOR')));

create or replace function public.horario_salvar(p_fazenda text, p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_empresa text := public.minha_empresa(); v_nome text;
begin
  if v_empresa is null or not public.mexe_nas_ordens_ou_escritorio() or not public.meu_cronograma() then raise exception 'HORA_ACESSO'; end if;
  select data ->> 'name' into v_nome from public.maps_items where empresa = v_empresa and kind = 'farms' and id = p_fazenda and not deleted;
  if not found then raise exception 'HORA_FAZENDA'; end if;
  if p is null then delete from public.horarios where empresa = v_empresa and fazenda = p_fazenda; perform public.solo_audita('acesso', 'Desligou o horário de ' || v_nome); return; end if;
  begin
    insert into public.horarios (empresa, fazenda, dias, inicio, almoco, volta, saida, tolerancia, mudancas) values (v_empresa, p_fazenda, array(select distinct d::smallint from jsonb_array_elements_text(p -> 'dias') d where d::int between 0 and 6), (p ->> 'inicio')::time, nullif(p ->> 'almoco', '')::time, nullif(p ->> 'volta', '')::time, (p ->> 'saida')::time, coalesce((p ->> 'tolerancia')::int, 20), coalesce((p ->> 'mudancas')::boolean, true))
      on conflict (empresa, fazenda) do update set dias = excluded.dias, inicio = excluded.inicio, almoco = excluded.almoco, volta = excluded.volta, saida = excluded.saida, tolerancia = excluded.tolerancia, mudancas = excluded.mudancas, mudou_em = now();
  exception when check_violation or not_null_violation then raise exception 'HORA_ORDEM'; end;
  perform public.solo_audita('acesso', format('Horário de %s: das %s às %s, com %s minutos de tolerância', v_nome, p ->> 'inicio', p ->> 'saida', coalesce(p ->> 'tolerancia', '20')));
end $$;
create or replace function public.mexe_nas_ordens_ou_escritorio() returns boolean language sql stable security definer set search_path to '' as $$ select coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) $$;
create or replace function public.horario_da(p_empresa text, p_campo text) returns public.horarios language sql stable security definer set search_path to '' as $$
  select h from public.horarios h join public.maps_items f on f.empresa = h.empresa and f.kind = 'fields' and f.id = p_campo and f.data ->> 'farmId' = h.fazenda where h.empresa = p_empresa and exists (select 1 from public.empresas e where e.codigo = p_empresa and e.jeito = 'cronograma') limit 1 $$;

-- quando a pessoa começa e para, a hora do sistema fica anotada sozinha. Sem horário preenchido, nada acontece
create or replace function public.servico_marca_hora() returns trigger language plpgsql security definer set search_path to '' as $$
declare h public.horarios; v_nome text; v_dia date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if new.bracal or new.status is not distinct from old.status then return null; end if;
  if new.status = 'andando' and auth.uid() is not null then
    h := public.horario_da(new.empresa, new.campo); if h.empresa is null then return null; end if;
    select nome into v_nome from public.perfis where id = auth.uid();
    insert into public.servicos_horas (servico, pessoa, dia, empresa, ordem, pessoa_nome, comecou_em) values (new.id, auth.uid(), v_dia, new.empresa, new.ordem, coalesce(v_nome, ''), now()) on conflict (servico, pessoa, dia) do update set situacao = case when servicos_horas.situacao in ('aberta', 'certa') then 'aberta' else servicos_horas.situacao end;
  elsif old.status = 'andando' then
    -- parou sozinho depois de horas sem sinal: vale o último movimento, e não a hora em que o servidor percebeu
    update public.servicos_horas set sistema_fim = greatest(sistema_fim, case when auth.uid() is null then old.mudou_em else now() end) where servico = new.id and situacao = 'aberta';
  end if;
  return null;
end $$;
drop trigger if exists servico_marca_hora on public.servicos; create trigger servico_marca_hora after update of status on public.servicos for each row execute function public.servico_marca_hora();
-- o último movimento medido pelo celular naquele dia. Sem os pontos, a hora em que parou
create or replace function public.ultimo_movimento(p_servico uuid, p_pessoa uuid, p_dia date) returns timestamptz language sql stable security definer set search_path to '' as $$
  select coalesce((select max(to_timestamp((x ->> 1)::float8)) from public.servicos_tempos t, jsonb_array_elements(t.trechos) x where t.servico = p_servico and t.pessoa = p_pessoa and (to_timestamp((x ->> 1)::float8) at time zone 'America/Sao_Paulo')::date = p_dia), (select h.sistema_fim from public.servicos_horas h where h.servico = p_servico and h.pessoa = p_pessoa and h.dia = p_dia)) $$;
create or replace function public.hora_informar(p_servico uuid, p_dia date, p_fim timestamptz) returns text language plpgsql security definer set search_path to '' as $$
declare h public.servicos_horas; r public.horarios; s public.servicos; v_mov timestamptz; v_ok boolean;
begin
  select * into h from public.servicos_horas where servico = p_servico and pessoa = auth.uid() and dia = p_dia and empresa = public.minha_empresa() for update;
  if not found then return 'sem_horario'; end if;
  if h.situacao not in ('aberta', 'certa') then return h.situacao; end if;
  select * into s from public.servicos where id = p_servico; r := public.horario_da(h.empresa, s.campo); if r.empresa is null then return 'sem_horario'; end if;
  p_fim := least(now(), greatest(p_fim, h.comecou_em)); v_mov := public.ultimo_movimento(p_servico, h.pessoa, p_dia);
  v_ok := v_mov is not null and abs(extract(epoch from p_fim - v_mov)) <= r.tolerancia * 60;
  update public.servicos_horas set informado_fim = p_fim, informado_em = now(), sistema_fim = coalesce(v_mov, sistema_fim), situacao = case when v_ok then 'certa' else 'conferir' end, confirmado_fim = case when v_ok then p_fim end where servico = p_servico and pessoa = h.pessoa and dia = p_dia;
  if not v_ok then perform public.avisar_editor(h.empresa, 'Hora para conferir', format('%s, %s: %s informou %s%s. Abra Horário e conferência.', coalesce(s.nome, public.servico_nome(s.tipo)), public.onde(s.empresa, s.campo, s.local), h.pessoa_nome, to_char(p_fim at time zone 'America/Sao_Paulo', 'HH24:MI'), coalesce(', e o último movimento foi às ' || to_char(v_mov at time zone 'America/Sao_Paulo', 'HH24:MI'), '')), h.pessoa_nome); end if;
  return case when v_ok then 'certa' else 'conferir' end;
end $$;
create or replace function public.hora_conferir(p_servico uuid, p_pessoa uuid, p_dia date, p_confirma boolean, p_fim timestamptz default null, p_nota text default '') returns void language plpgsql security definer set search_path to '' as $$
declare h public.servicos_horas; u public.perfis;
begin
  select * into u from public.perfis where id = auth.uid();
  if not public.mexe_nas_ordens_ou_escritorio() then raise exception 'HORA_ACESSO'; end if;
  if not p_confirma and btrim(coalesce(p_nota, '')) = '' then raise exception 'HORA_MOTIVO'; end if;
  select * into h from public.servicos_horas where servico = p_servico and pessoa = p_pessoa and dia = p_dia and empresa = public.minha_empresa() for update;
  if not found then raise exception 'HORA_SUMIU'; end if;
  if p_fim is not null and (p_fim < h.comecou_em or p_fim > now()) then raise exception 'HORA_ORDEM'; end if;
  -- as três horas continuam guardadas: contestar não apaga nada
  update public.servicos_horas set situacao = case when p_confirma then 'confirmada' else 'contestada' end, confirmado_fim = case when p_confirma then coalesce(p_fim, informado_fim, sistema_fim) end, nota = left(btrim(coalesce(p_nota, '')), 200), conferido_por = u.nome, conferido_em = now() where servico = p_servico and pessoa = p_pessoa and dia = p_dia;
  perform public.solo_audita('acesso', format('%s a hora de %s em %s%s', case when p_confirma then 'Confirmou' else 'Contestou' end, h.pessoa_nome, to_char(p_dia, 'DD/MM'), case when p_confirma then '' else '. Motivo: ' || btrim(p_nota) end));
end $$;
-- horas de uma ordem, sem o almoço: a confirmada, e na falta dela a informada ou a do sistema
create or replace function public.horas_da_ordem(p_ordem uuid) returns numeric language sql stable security definer set search_path to '' as $$
  select round((sum(greatest(0, extract(epoch from f - h.comecou_em) - case when r.almoco is null then 0 else greatest(0, extract(epoch from least(f, (h.dia + r.volta) at time zone 'America/Sao_Paulo') - greatest(h.comecou_em, (h.dia + r.almoco) at time zone 'America/Sao_Paulo'))) end)) / 3600)::numeric, 1)
  from public.servicos_horas h join public.servicos s on s.id = h.servico cross join lateral public.horario_da(h.empresa, s.campo) r cross join lateral (select coalesce(h.confirmado_fim, h.informado_fim, h.sistema_fim) f) x where h.ordem = p_ordem and h.empresa = public.minha_empresa() and public.meu_papel() in ('ADM', 'EDITOR') and f is not null $$;
create or replace function public.horario_ciente(p_id uuid, p_servico uuid, p_tipo text, p_em timestamptz) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' or not public.meu_cronograma() then raise exception 'HORA_ACESSO'; end if;
  insert into public.horario_avisos (id, empresa, servico, pessoa, pessoa_nome, tipo, em) values (p_id, u.empresa, (select id from public.servicos where id = p_servico and empresa = u.empresa), u.id, u.nome, p_tipo, least(now(), greatest(p_em, now() - interval '10 days'))) on conflict do nothing;
end $$;

-- mudança de serviço: registro de campo, e não uma OS
create or replace function public.mudanca_ligada(p_empresa text, p_campo text) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.empresas where codigo = p_empresa and jeito = 'cronograma') and coalesce((select h.mudancas from public.horarios h join public.maps_items f on f.empresa = h.empresa and f.kind = 'fields' and f.id = p_campo and f.data ->> 'farmId' = h.fazenda where h.empresa = p_empresa), true) $$;
create or replace function public.mudanca_avisar(p_id uuid, p_servico uuid, p_quem uuid, p_o_que text, p_campo text, p_onde text, p_em timestamptz) returns text language plpgsql security definer set search_path to '' as $$
declare u public.perfis; q public.perfis; s public.servicos; v_de text; v_onde text; v_em timestamptz := least(now(), greatest(p_em, now() - interval '10 days'));
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' then raise exception 'MUDA_ACESSO'; end if;
  if exists (select 1 from public.mudancas where id = p_id) then return 'ok'; end if;
  select * into s from public.servicos where id = p_servico and empresa = u.empresa;
  if not public.mudanca_ligada(u.empresa, s.campo) then raise exception 'MUDA_DESLIGADA'; end if;
  if btrim(coalesce(p_o_que, '')) = '' then raise exception 'MUDA_FALTA'; end if;
  select * into q from public.perfis where id = p_quem and empresa = u.empresa and papel in ('ADM', 'EDITOR');
  v_onde := coalesce(nullif(left(btrim(coalesce(p_onde, '')), 80), ''), public.solo_talhao(u.empresa, p_campo), '');
  v_de := case when s.id is not null then coalesce(s.nome, public.servico_nome(s.tipo)) || ', ' || public.onde(s.empresa, s.campo, s.local) else '' end;
  insert into public.mudancas (id, empresa, origem, servico, ordem, de, pessoa, pessoa_nome, quem, quem_nome, o_que, campo, onde, em) values (p_id, u.empresa, 'operador', s.id, s.ordem, left(v_de, 160), u.id, u.nome, q.id, coalesce(q.nome, 'A administração'), left(btrim(p_o_que), 120), p_campo, v_onde, v_em);
  -- a ordem original fica parada, com o motivo, e não conta como atraso dele
  if s.id is not null and s.status <> 'feito' and not coalesce(s.bracal, false) then update public.servicos set parou_motivo = 'Mudaram o serviço', paradas = coalesce(paradas, '[]') || jsonb_build_array(jsonb_build_object('em', v_em, 'motivo', 'Mudaram o serviço', 'por', u.nome)) where id = s.id and terminou_em is null and coalesce(jsonb_array_length(paradas), 0) < 60; end if;
  perform public.avisar_adm(u.empresa, 'Mudaram o serviço de ' || u.nome, format('%s avisou: %s mandou fazer %s%s%s. Foi você? Abra Horário e conferência para responder.', u.nome, coalesce(q.nome, 'a administração'), btrim(p_o_que), case when v_onde <> '' then ', ' || v_onde else '' end, case when v_de <> '' then ', no lugar de ' || v_de else '' end), 'geral', u.nome);
  return 'ok';
end $$;
create or replace function public.mudanca_responder(p_id uuid, p_resposta text) returns text language plpgsql security definer set search_path to '' as $$
declare u public.perfis; m public.mudancas; v_n int; v_sit text;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or not public.mexe_nas_ordens_ou_escritorio() or p_resposta not in ('fui_eu', 'outra', 'nao_sei') then raise exception 'MUDA_ACESSO'; end if;
  select * into m from public.mudancas where id = p_id and empresa = u.empresa for update;
  if not found then raise exception 'MUDA_ACESSO'; end if;
  if m.situacao = 'assumida' then return m.situacao; end if;
  m.respostas := (select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(m.respostas) x where x ->> 'id' <> u.id::text) || jsonb_build_array(jsonb_build_object('id', u.id, 'nome', u.nome, 'resposta', p_resposta, 'em', now()));
  -- ninguém assumiu: todos os da chefia responderam que não, ou a pessoa citada negou
  select count(*) into v_n from public.perfis p where p.empresa = u.empresa and p.ativo and p.papel = 'ADM' and p.excluir_em is null and not m.respostas @> jsonb_build_array(jsonb_build_object('id', p.id));
  v_sit := case when p_resposta = 'fui_eu' then 'assumida' when v_n = 0 or m.quem = u.id then 'versoes' else 'aberta' end;
  update public.mudancas set respostas = m.respostas, situacao = v_sit, quem = case when p_resposta = 'fui_eu' then u.id else quem end, quem_nome = case when p_resposta = 'fui_eu' then u.nome else quem_nome end where id = p_id;
  return v_sit;
end $$;
-- melhor ainda: a chefia muda, e o operador só responde Recebi
create or replace function public.mudanca_mandar(p_id uuid, p_pessoa uuid, p_servico uuid, p_o_que text, p_campo text, p_onde text) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis; x public.perfis; s public.servicos; v_de text;
begin
  select * into u from public.perfis where id = auth.uid(); select * into x from public.perfis where id = p_pessoa and empresa = u.empresa and ativo;
  if public.minha_empresa() is null or not public.mexe_nas_ordens_ou_escritorio() or x.id is null or not public.trabalha(x.funcao, x.opera) then raise exception 'MUDA_ACESSO'; end if;
  if btrim(coalesce(p_o_que, '')) = '' then raise exception 'MUDA_FALTA'; end if;
  select * into s from public.servicos where id = p_servico and empresa = u.empresa; if not public.mudanca_ligada(u.empresa, s.campo) then raise exception 'MUDA_DESLIGADA'; end if;
  v_de := case when s.id is not null then coalesce(s.nome, public.servico_nome(s.tipo)) || ', ' || public.onde(s.empresa, s.campo, s.local) else '' end;
  insert into public.mudancas (id, empresa, origem, servico, ordem, de, pessoa, pessoa_nome, quem, quem_nome, o_que, campo, onde, em, situacao) values (p_id, u.empresa, 'chefia', s.id, s.ordem, left(v_de, 160), x.id, x.nome, u.id, u.nome, left(btrim(p_o_que), 120), p_campo, coalesce(nullif(left(btrim(coalesce(p_onde, '')), 80), ''), public.solo_talhao(u.empresa, p_campo), ''), now(), 'aberta') on conflict do nothing;
  perform public.solo_audita('acesso', format('Mudou o serviço de %s para %s', x.nome, btrim(p_o_que)));
end $$;
create or replace function public.mudanca_recebi(p_id uuid, p_em timestamptz) returns void language sql security definer set search_path to '' as $$ update public.mudancas set situacao = 'recebida', recebida_em = least(now(), p_em) where id = p_id and pessoa = auth.uid() and origem = 'chefia' and situacao = 'aberta' $$;
create or replace function public.mudanca_terminou(p_id uuid, p_em timestamptz) returns void language sql security definer set search_path to '' as $$ update public.mudancas set ate = least(now(), greatest(p_em, em)) where id = p_id and pessoa = auth.uid() and ate is null $$;
create or replace function public.mudanca_os(p_id uuid, p_ordem uuid) returns void language plpgsql security definer set search_path to '' as $$
begin
  if not public.mexe_nas_ordens_ou_escritorio() or not exists (select 1 from public.ordens where id = p_ordem and empresa = public.minha_empresa()) then raise exception 'MUDA_ACESSO'; end if;
  update public.mudancas set nova_ordem = p_ordem where id = p_id and empresa = public.minha_empresa();
end $$;
create or replace function public.quem_manda() returns table (id uuid, nome text) language sql stable security definer set search_path to '' as $$ select p.id, p.nome from public.perfis p where p.empresa = public.minha_empresa() and p.papel in ('ADM', 'EDITOR') and p.ativo and p.excluir_em is null and p.id <> auth.uid() order by p.papel, p.nome $$;
do $x$ declare f text; begin
  foreach f in array array['quem_manda()', 'horario_salvar(text, jsonb)', 'hora_informar(uuid, date, timestamptz)', 'hora_conferir(uuid, uuid, date, boolean, timestamptz, text)', 'horas_da_ordem(uuid)', 'horario_ciente(uuid, uuid, text, timestamptz)', 'mudanca_avisar(uuid, uuid, uuid, text, text, text, timestamptz)', 'mudanca_responder(uuid, text)', 'mudanca_mandar(uuid, uuid, uuid, text, text, text)', 'mudanca_recebi(uuid, timestamptz)', 'mudanca_terminou(uuid, timestamptz)', 'mudanca_os(uuid, uuid)', 'meu_cronograma()', 'mexe_nas_ordens_ou_escritorio()'] loop
    execute format('revoke all on function public.%s from public, anon; grant execute on function public.%s to authenticated', f, f); end loop;
  foreach f in array array['horario_da(text, text)', 'ultimo_movimento(uuid, uuid, date)', 'mudanca_ligada(text, text)', 'servico_marca_hora()'] loop execute format('revoke all on function public.%s from public, anon, authenticated', f); end loop;
end $x$;
do $x$ begin alter publication supabase_realtime add table public.mudancas; exception when others then null; end $x$;

CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas', 'contas', 'anotacoes', 'clientes', 'clientes_contatos', 'contratos', 'parcelas', 'atendimentos', 'suporte_tarefas', 'para_conferir', 'horarios', 'servicos_horas', 'horario_avisos', 'mudancas'] loop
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
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas', 'contas', 'anotacoes', 'clientes', 'clientes_contatos', 'contratos', 'parcelas', 'atendimentos', 'suporte_tarefas', 'para_conferir', 'horarios', 'servicos_horas', 'horario_avisos', 'mudancas'] loop
    -- quem registrou pode já ter saído do sistema
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, case when x ? ''por'' and not exists (select 1 from auth.users w where w.id = (x ->> ''por'')::uuid) then x || ''{"por":null}'' else x end)).* from jsonb_array_elements($1) x on conflict do nothing', t) using c.dados -> t;
    get diagnostics m = row_count; n := n + m;
  end loop;
  return n;
end $function$;
