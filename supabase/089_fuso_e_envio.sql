-- A hora de cada fazenda. Mato Grosso, por exemplo, tem 1 hora a menos que Brasília: o horário, o atraso e a virada do dia saíam errados lá.
-- O que é de contrato e cobrança continua na hora de Brasília.
begin;

-- vazio: pelo estado do cliente
alter table public.empresas add column fuso text check (fuso in ('America/Sao_Paulo', 'America/Cuiaba', 'America/Rio_Branco', 'America/Noronha'));
create function public.fuso(p_empresa text) returns text language sql stable security definer set search_path to '' as $$
  select coalesce((select coalesce(fuso, case when uf in ('MT', 'MS', 'RO', 'RR', 'AM') then 'America/Cuiaba' when uf = 'AC' then 'America/Rio_Branco' end) from public.empresas where codigo = p_empresa), 'America/Sao_Paulo')
$$;
-- o suporte escolhe. Vazio volta a valer o estado
create function public.definir_fuso(p_empresa text, p_fuso text) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte();
begin
  if p_empresa = 'syncronag' or not exists (select 1 from public.empresas where codigo = p_empresa) then raise exception 'SUPORTE_ACESSO'; end if;
  update public.empresas set fuso = nullif(p_fuso, '') where codigo = p_empresa;
  perform public.suporte_audita(u, format('Mudou o horário de %s para %s', public.empresa_nome(p_empresa), case public.fuso(p_empresa) when 'America/Cuiaba' then '1 hora a menos que Brasília' when 'America/Rio_Branco' then '2 horas a menos que Brasília' when 'America/Noronha' then '1 hora a mais que Brasília' else 'o de Brasília' end));
end $$;
revoke all on function public.fuso(text), public.definir_fuso(text, text) from public, anon;
grant execute on function public.definir_fuso(text, text) to authenticated;
grant execute on function public.fuso(text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.carencia_atrasada(p_empresa text, p_evento uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.animais_eventos; o record; v_quem text; v_texto text;
begin
  select * into e from public.animais_eventos where id = p_evento and empresa = p_empresa and tipo in ('medicacao', 'vacina') and carencia_ate is not null;
  if not found then return ''; end if;
  select x.*, t.nome tanque into o from public.ordenhas x left join public.tonel_movimentos m on m.id = x.movimento left join public.toneis t on t.id = m.tonel
    where x.empresa = p_empresa and x.curral = e.curral and x.destino = 'tanque' and x.criado_em > e.criado_em and x.data <= e.carencia_ate and (x.animal is not distinct from e.animal and e.animal is not null or x.animal is null and (x.lote is null or x.lote = coalesce(e.lote, (select a.lote from public.animais a where a.id = e.animal)))) order by x.criado_em limit 1;
  if not found then return ''; end if;
  v_quem := case when e.animal is not null then 'A vaca ' || (select numero from public.animais where id = e.animal) else 'O lote ' || (select nome from public.lotes where id = e.lote) end;
  v_texto := format('%s recebeu remédio em %s, lançado por %s. Depois disso, em %s, entrou leite no tanque %s, lançado por %s. Os dois celulares estavam sem sinal. Confira se o leite dela foi separado antes de entregar o tanque.', v_quem, to_char(e.criado_em at time zone public.fuso(p_empresa), 'DD/MM às HH24:MI'), e.por_nome, to_char(o.criado_em at time zone public.fuso(p_empresa), 'DD/MM às HH24:MI'), coalesce(o.tanque, ''), o.por_nome);
  perform public.avisar_editor(p_empresa, 'Urgente: leite com remédio no tanque', v_texto, 'Sistema'); perform public.avisar_adm(p_empresa, 'Urgente: leite com remédio no tanque', v_texto, 'urgente', 'Sistema');
  return v_texto;
end $function$;

CREATE OR REPLACE FUNCTION public.conferir_resolver(p_id uuid, p_lancar boolean, p_nota text DEFAULT ''::text, p_troca jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.para_conferir; u public.perfis; v_args jsonb; v_dia date;
begin
  select * into u from public.perfis where id = auth.uid();
  if not coalesce(public.pode_editar(), false) then raise exception 'GUARDADO_ACESSO'; end if;
  select * into c from public.para_conferir where id = p_id and empresa = public.minha_empresa() and resolvido_em is null for update;
  if not found then raise exception 'GUARDADO_SUMIU'; end if;
  if p_lancar then
    v_dia := (c.em at time zone public.fuso(c.empresa))::date; perform set_config('app.dia', v_dia::text, true);
    v_args := case when c.nome = 'pecuaria_evento' then jsonb_build_object('p', c.args -> 'p' || jsonb_build_object('data', v_dia) || p_troca) else c.args || jsonb_build_object('p_data', v_dia) || p_troca end;
    perform public.lancar_guardado(c.id, c.nome, v_args); perform public.guardado_hora(c.id, c.em);
    update public.ordenhas set por = c.pessoa, por_nome = c.pessoa_nome where id = c.id; update public.animais_eventos set por = c.pessoa, por_nome = c.pessoa_nome where id = c.id; update public.pecuaria_giros set por = c.pessoa, por_nome = c.pessoa_nome where id = c.id;
    update public.tonel_movimentos set por = c.pessoa, por_nome = c.pessoa_nome where id = c.id or id = (select movimento from public.ordenhas where id = c.id);
  elsif btrim(coalesce(p_nota, '')) = '' then raise exception 'GUARDADO_MOTIVO'; end if;
  update public.para_conferir set resolvido_em = now(), resolvido_por = u.nome, resolucao = case when p_lancar then 'lancado' else 'dispensado' end, nota = left(btrim(coalesce(p_nota, '')), 200) where id = p_id;
  perform public.solo_audita('acesso', format('%s o lançamento guardado de %s: %s%s', case when p_lancar then 'Conferiu e lançou' else 'Dispensou' end, c.pessoa_nome, public.guardado_texto(c.empresa, c.nome, c.args), case when p_lancar then '' else '. Motivo: ' || btrim(p_nota) end));
end $function$;

CREATE OR REPLACE FUNCTION public.hora_informar(p_servico uuid, p_dia date, p_fim timestamp with time zone)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare h public.servicos_horas; r public.horarios; s public.servicos; v_mov timestamptz; v_ok boolean;
begin
  select * into h from public.servicos_horas where servico = p_servico and pessoa = auth.uid() and dia = p_dia and empresa = public.minha_empresa() for update;
  if not found then return 'sem_horario'; end if;
  if h.situacao not in ('aberta', 'certa') then return h.situacao; end if;
  select * into s from public.servicos where id = p_servico; r := public.horario_da(h.empresa, s.campo); if r.empresa is null then return 'sem_horario'; end if;
  p_fim := least(now(), greatest(p_fim, h.comecou_em)); v_mov := public.ultimo_movimento(p_servico, h.pessoa, p_dia);
  v_ok := v_mov is not null and abs(extract(epoch from p_fim - v_mov)) <= r.tolerancia * 60;
  update public.servicos_horas set informado_fim = p_fim, informado_em = now(), sistema_fim = coalesce(v_mov, sistema_fim), situacao = case when v_ok then 'certa' else 'conferir' end, confirmado_fim = case when v_ok then p_fim end where servico = p_servico and pessoa = h.pessoa and dia = p_dia;
  if not v_ok then perform public.avisar_editor(h.empresa, 'Hora para conferir', format('%s, %s: %s informou %s%s. Abra Horário e conferência.', coalesce(s.nome, public.servico_nome(s.tipo)), public.onde(s.empresa, s.campo, s.local), h.pessoa_nome, to_char(p_fim at time zone public.fuso(h.empresa), 'HH24:MI'), coalesce(', e o último movimento foi às ' || to_char(v_mov at time zone public.fuso(h.empresa), 'HH24:MI'), '')), h.pessoa_nome); end if;
  return case when v_ok then 'certa' else 'conferir' end;
end $function$;

CREATE OR REPLACE FUNCTION public.horas_da_ordem(p_ordem uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select round((sum(greatest(0, extract(epoch from f - h.comecou_em) - case when r.almoco is null then 0 else greatest(0, extract(epoch from least(f, (h.dia + r.volta) at time zone public.fuso(h.empresa)) - greatest(h.comecou_em, (h.dia + r.almoco) at time zone public.fuso(h.empresa)))) end)) / 3600)::numeric, 1)
  from public.servicos_horas h join public.servicos s on s.id = h.servico cross join lateral public.horario_da(h.empresa, s.campo) r cross join lateral (select coalesce(h.confirmado_fim, h.informado_fim, h.sistema_fim) f) x where h.ordem = p_ordem and h.empresa = public.minha_empresa() and public.meu_papel() in ('ADM', 'EDITOR') and f is not null $function$;

CREATE OR REPLACE FUNCTION public.lista_encerra()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o record; n int := 0; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform set_config('app.sozinha', '1', true);
  for o in select x.*, (s.terminou_em at time zone public.fuso(x.empresa))::date acabou from public.ordens x join public.empresas e on e.codigo = x.empresa and e.jeito = 'lista' and not e.excluida
      join lateral (select max(terminou_em) terminou_em, count(*) filter (where terminou_em is null) faltam from public.servicos where ordem = x.id) s on s.terminou_em is not null and s.faltam = 0
      where x.aberta and x.por_dia and x.falta_produto is not true and public.dias_uteis((s.terminou_em at time zone public.fuso(x.empresa))::date, v_hoje) >= 2 loop
    update public.ordens set aberta = false, data = least(data, o.acabou), data_final = o.acabou, horas = null, hor_final = hor_inicial, sem_conferencia = true, alterado_em = now() where id = o.id;
    update public.servicos set status = 'feito', fim_em = now(), mudou_em = now() where ordem = o.id and status <> 'feito';
    insert into public.auditoria (empresa, por_nome, papel, tipo, alvo) values (o.empresa, 'Sistema', 'SUPORTE', 'alterou', format('OS %s finalizada sem conferência, depois de 2 dias úteis', o.numero));
    n := n + 1;
  end loop;
  perform set_config('app.sozinha', '', true);
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.pecuaria_vale(p_animal uuid, e animais_eventos)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select e.animal = p_animal or (e.lote is not null and exists (select 1 from public.animais_passagens p, (select greatest(e.data, (e.criado_em at time zone public.fuso(e.empresa))::date) dia) d where p.animal = p_animal and p.lote = e.lote and p.desde <= d.dia and (p.ate is null or p.ate >= d.dia)))
$function$;

CREATE OR REPLACE FUNCTION public.servico_avisar(p_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos;
begin
  update public.servicos set avisado_em = now() where id = p_id and status = 'programado' and avisado_em is null returning * into s;
  if not found then return null; end if;
  return json_build_object('talhao', public.solo_talhao(s.empresa, s.campo), 'servico', coalesce(s.nome, public.servico_nome(s.tipo)), 'dia', s.dia, 'hoje', s.dia <= (now() at time zone public.fuso(s.empresa))::date,
    'aparelhos', (select coalesce(json_agg(json_build_object('endpoint', a.endereco, 'keys', json_build_object('p256dh', a.chave, 'auth', a.segredo))), '[]') from public.aparelhos_aviso a join public.perfis p on p.id = a.usuario
      where p.empresa = s.empresa and p.ativo and p.excluir_em is null and public.trabalha(p.funcao, p.opera) and (s.operador is null or p.id = s.operador)));
end $function$;

CREATE OR REPLACE FUNCTION public.servico_dia()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.ordens; v_quem uuid[]; p uuid; f uuid; v_dia date; v_nome text;
begin
  select * into o from public.ordens where id = new.ordem;
  if not found or not coalesce(o.por_dia, false) then return null; end if;
  if new.bracal then
    select array_agg((e ->> 'id')::uuid) into v_quem from jsonb_array_elements(coalesce(new.fazendo, '[]')) e;
    if new.feito >= 100 and auth.uid() is not null and v_quem is null then v_quem := array[auth.uid()]; end if;
  elsif new.status = 'andando' or new.terminou_em is distinct from old.terminou_em then v_quem := array[auth.uid()]; end if;
  if v_quem is null then return null; end if;
  v_dia := (case when new.feito >= 100 and new.bracal or new.terminou_em is not null then coalesce(new.terminou_em, now()) else now() end at time zone public.fuso(new.empresa))::date;
  -- respondeu no outro dia: o dia que tinha entrado como hoje sai
  if new.terminou_em < old.terminou_em then delete from public.ordens_dias where ordem = o.id and dia > v_dia; end if;
  foreach p in array v_quem loop
    f := public.funcionario_de(p);
    if f is null then continue; end if;
    insert into public.ordens_dias (ordem, funcionario, dia, empresa) values (o.id, f, v_dia, o.empresa) on conflict do nothing;
    select nome into v_nome from public.ordens_funcionarios where id = f;
    if o.funcionario is null then update public.ordens set funcionario = f, funcionario_nome = v_nome where id = o.id; o.funcionario := f;
    elsif o.funcionario <> f and not coalesce(o.equipe @> jsonb_build_array(jsonb_build_object('id', f)), false) then
      update public.ordens set equipe = coalesce(equipe, '[]') || jsonb_build_array(jsonb_build_object('id', f, 'nome', v_nome)) where id = o.id returning equipe into o.equipe;
    end if;
  end loop;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.servico_marca_hora()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare h public.horarios; v_nome text; v_dia date := (now() at time zone public.fuso(new.empresa))::date;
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
end $function$;

CREATE OR REPLACE FUNCTION public.ultimo_movimento(p_servico uuid, p_pessoa uuid, p_dia date)
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select max(to_timestamp((x ->> 1)::float8)) from public.servicos_tempos t, jsonb_array_elements(t.trechos) x where t.servico = p_servico and t.pessoa = p_pessoa and (to_timestamp((x ->> 1)::float8) at time zone public.fuso(t.empresa))::date = p_dia), (select h.sistema_fim from public.servicos_horas h where h.servico = p_servico and h.pessoa = p_pessoa and h.dia = p_dia)) $function$;

CREATE OR REPLACE FUNCTION public.servicos_avisar(p_ids uuid[])
 RETURNS json
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with s as (update public.servicos set avisado_em = now() where id = any(p_ids) and status = 'programado' and avisado_em is null returning *),
  quem as (select p.id, count(*) n, min(s.dia) de, max(s.dia) ate, min(s.prioridade) p1, (array_agg(s.id order by s.dia))[1] sid,
      min(coalesce(s.local, public.solo_talhao(s.empresa, s.campo)) || ': ' || coalesce(s.nome, public.servico_nome(s.tipo))) texto
    from s join public.perfis p on p.empresa = s.empresa and p.ativo and p.excluir_em is null and public.trabalha(p.funcao, p.opera) and (s.operador is null or p.id = s.operador or s.equipe @> jsonb_build_array(jsonb_build_object('id', p.id))) group by p.id)
  select coalesce(json_agg(json_build_object('id', q.sid, 'titulo', case when q.n > 1 then 'Seu cronograma chegou' when q.p1 = 1 then 'Serviço urgente' else 'Novo serviço' end,
    'texto', case when q.n > 1 then format('%s serviços, de %s a %s', q.n, to_char(q.de, 'DD/MM'), to_char(q.ate, 'DD/MM')) when q.de <= (now() at time zone public.fuso((select s.empresa from public.servicos s where s.id = any(p_ids) limit 1)))::date then q.texto else q.texto || ', para ' || to_char(q.de, 'DD/MM/YYYY') end,
    'aparelhos', (select json_agg(json_build_object('endpoint', a.endereco, 'keys', json_build_object('p256dh', a.chave, 'auth', a.segredo))) from public.aparelhos_aviso a where a.usuario = q.id))), '[]') from quem q where exists (select 1 from public.aparelhos_aviso a where a.usuario = q.id)
$function$;

CREATE OR REPLACE FUNCTION public.anotacoes_avisar()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a record; v_hora int := extract(hour from now() at time zone 'America/Sao_Paulo');
begin
  delete from public.anotacoes x using public.perfis p where p.id = x.por and x.guardada_em is null and p.vence_em <= now();
  if v_hora not between 6 and 20 then return; end if;
  for a in update public.anotacoes x set avisou_em = now() from public.perfis p where p.id = x.por and x.guardada_em is null and p.vence_em between now() and now() + interval '24 hours' and (x.avisou_em is null or x.avisou_em < p.vence_em - interval '30 hours') returning x.empresa, x.por_nome, x.campo, p.vence_em loop
    perform public.avisar_editor(a.empresa, format('A anotação de %s some %s', a.por_nome, case when (a.vence_em at time zone public.fuso(a.empresa))::date > (now() at time zone public.fuso(a.empresa))::date then 'amanhã' else 'hoje' end), format('Está no %s e some em %s, junto com o acesso. Para ficar, abra o talhão, Anotações, e toque em Guardar.', lower(public.solo_talhao(a.empresa, a.campo)), to_char(a.vence_em at time zone public.fuso(a.empresa), 'DD/MM "às" HH24"h"MI')), 'Syncronag Maps');
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION public.tv_semana(p_segredo text, p_versao text DEFAULT ''::text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tvs; v_cenas jsonb; v_seg date; v_ordens json := '[]'; v_toneis json := '[]'; v_estoque json := '[]'; v_versao text; v_jeito text; v_rotinas json := '[]'; v_oc json := '[]'; v_hoje date;
begin
  select x.* into t from public.tvs x join public.empresas e on e.codigo = x.empresa and e.ativa and not e.excluida where x.segredo = public.tv_resumo(coalesce(p_segredo, ''));
  if not found or not exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'tv' and status = 'ativo') then return json_build_object('estado', 'desligado'); end if;
  v_seg := date_trunc('week', now() at time zone public.fuso(t.empresa))::date; v_hoje := (now() at time zone public.fuso(t.empresa))::date;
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
      (select s.id, s.campo, s.local, case when s.status = 'feito' then coalesce((coalesce(s.terminou_em, s.fim_em) at time zone public.fuso(t.empresa))::date, s.dia) else s.dia end, coalesce(s.nome, public.servico_nome(s.tipo)), s.prioridade, s.status = 'feito', coalesce(s.bracal, false), null, null, false, null, public.servico_situacao(s.status, s.feito, s.bracal, s.terminou_em, s.comecou_em, true), s.status = 'andando' and (s.bracal or s.mudou_em > now() - interval '30 minutes'), public.servico_situacao(s.status, s.feito, s.bracal, s.terminou_em, s.comecou_em, true) = 'conferir'
        from public.servicos s where s.empresa = t.empresa and s.ordem is null and exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'servico' and status = 'ativo') and s.dia <= v_seg + 13 and (s.status <> 'feito' or coalesce((coalesce(s.terminou_em, s.fim_em) at time zone public.fuso(t.empresa))::date, s.dia) >= v_seg) order by s.dia desc limit 200)) x;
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
  return json_build_object('estado', 'ok', 'fuso', public.fuso(t.empresa), 'versao', v_versao, 'segunda', v_seg, 'jeito', v_jeito, 'ocorrencias', v_oc, 'rotinas', v_rotinas, 'ordens', v_ordens, 'toneis', v_toneis, 'estoque', v_estoque);
end $function$;

CREATE OR REPLACE FUNCTION public.maps_items_protege()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_dia text := to_char(now() at time zone public.fuso(public.minha_empresa()), 'YYYY-MM-DD'); v_campo text;
begin
  if new.kind = 'fields' then
    if public.talhao_tem_historico(old.empresa, old.id) then
      new.deleted := false;
      new.data := case when old.data ? 'arquivado' then old.data else old.data || jsonb_build_object('arquivado', v_dia) end;
    end if;
  elsif new.kind = 'plantings' then
    v_campo := split_part(old.id, '|', 1);
    -- a cultura de cada safra fica com o talhão arquivado
    if exists (select 1 from public.maps_items where empresa = old.empresa and kind = 'fields' and id = v_campo and not deleted and data ? 'arquivado')
      and exists (select 1 from public.maps_items where empresa = old.empresa and kind = 'seasons' and id = split_part(old.id, '|', 2) and not deleted) then
      new.deleted := false;
      new.data := old.data;
    end if;
  elsif new.kind = 'farms' then
    if old.id = 'principal' then
      -- a fazenda do contrato não é excluída por ninguém da empresa
      new.deleted := false;
      new.data := old.data;
    elsif exists (select 1 from public.maps_items f where f.empresa = old.empresa and f.kind = 'fields' and f.data ->> 'farmId' = old.id and not f.deleted and public.talhao_tem_historico(old.empresa, f.id)) then
      new.deleted := false;
      new.data := case when old.data ? 'arquivada' then old.data else old.data || jsonb_build_object('arquivada', v_dia) end;
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.ocorrencia_abrir(p_id uuid, p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u public.perfis; s public.servicos; o public.ordens; m public.ordens_equipamentos; v_em timestamptz; v_grav text; v_onde text; v_texto text;
begin
  select * into u from public.perfis where id = auth.uid();
  if (public.minha_empresa() is null and public.minha_etapa() is null) or u.funcao = 'VISITANTE' or not exists (select 1 from public.plugins g where g.empresa = u.empresa and g.plugin = 'servico' and g.status = 'ativo') then raise exception 'SERVICO_ACESSO'; end if;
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
  v_texto := format('%s%s, %s%s%s. Aberta por %s às %s.', public.ocorrencia_nome(p ->> 'motivo'), case when v_grav = 'seria' then ' (séria)' else '' end, coalesce(nullif(m.nome, ''), 'sem máquina'), v_onde, coalesce(', OS ' || o.numero, ''), u.nome, to_char(v_em at time zone public.fuso(public.minha_empresa()), 'HH24:MI'));
  perform public.solo_audita('acesso', 'Ocorrência: ' || v_texto);
  perform public.avisar_editor(u.empresa, case when v_grav = 'acidente' then 'Acidente' else 'Ocorrência' end, v_texto, u.nome);
  perform public.avisar_adm(u.empresa, case when v_grav = 'acidente' then 'Acidente' else 'Ocorrência' end, v_texto, case when v_grav = 'acidente' then 'urgente' else 'geral' end, u.nome);
  return 'ok';
end $function$;

CREATE OR REPLACE FUNCTION public.ordem_fechar(p_id uuid, p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); o public.ordens; s record;
begin
  if v_empresa is null or not public.mexe_nas_ordens() then raise exception 'OS_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('os:' || v_empresa));
  select * into o from public.ordens where id = p_id and empresa = v_empresa;
  if not found then raise exception 'OS_SUMIU'; end if;
  -- outra pessoa já fechou, ou a resposta se perdeu no caminho
  if not o.aberta then
    -- a mesma resposta de novo, tudo bem. Com outros números, foi outra pessoa: antes, os de quem chegou depois sumiam sem aviso
    if (p ->> 'data_final')::date is distinct from o.data_final and p ->> 'data_final' is not null or p ->> 'hor_final' is not null and (p ->> 'hor_final')::numeric is distinct from o.hor_final then raise exception 'OS_FECHADA'; end if;
    return o.numero;
  end if;
  if o.falta_produto and jsonb_typeof(p -> 'produtos') is distinct from 'array' then raise exception 'OS_PRODUTO'; end if;
  if o.por_dia then p := jsonb_build_object('data_final', coalesce(p ->> 'data_final', (select max((x.terminou_em at time zone public.fuso(public.minha_empresa()))::date)::text from public.servicos x where x.ordem = p_id), (now() at time zone public.fuso(public.minha_empresa()))::date::text)) || (p - 'data_final'); end if;
  perform public.ordem_salvar(p_id, jsonb_build_object('etapa', 'fechada', 'campo', o.campo, 'tipo', o.tipo, 'data', least(o.data, coalesce((select min((x.inicio_em at time zone public.fuso(public.minha_empresa()))::date) from public.servicos x where x.ordem = p_id), (p ->> 'data_final')::date)), 'area', o.area, 'funcionario', o.funcionario, 'maquina', o.maquina, 'implemento', o.implemento, 'observacao', o.observacao,
    'hor_inicial', o.hor_inicial, 'hor_final', case when o.hor_inicial is not null then coalesce(p -> 'hor_final', case when o.por_dia then to_jsonb(o.hor_inicial) else 'null' end) end, 'data_final', p -> 'data_final', 'horas', p -> 'horas', 'diesel_gasto', p -> 'diesel_gasto', 'abastecido', p -> 'abastecido', 'tanque', p -> 'tanque', 'diesel_preco', p -> 'diesel_preco',
    'produtos', case when jsonb_typeof(p -> 'produtos') = 'array' then p -> 'produtos' else (select coalesce(jsonb_agg(jsonb_build_object('item', x.item, 'quantidade', x.quantidade)), '[]') from public.ordens_produtos x where x.ordem = p_id) end), true);
  -- nunca começou: sai da lista do operador
  delete from public.servicos where ordem = p_id and empresa = v_empresa and status <> 'feito' and inicio_em is null;
  for s in update public.servicos set status = 'feito', fim_em = now(), mudou_em = now() where ordem = p_id and empresa = v_empresa and status <> 'feito' returning id loop
    delete from public.servicos_posicao where servico = s.id;
  end loop;
  return o.numero;
end $function$;

CREATE OR REPLACE FUNCTION public.ordem_minha(p_id uuid, p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u public.perfis; f uuid; v_em timestamptz; v_dia date; v_oque text := nullif(left(btrim(coalesce(p ->> 'oque', '')), 60), ''); v_tipo text; v_numero text; v_feito boolean := coalesce((p ->> 'feito')::boolean, false); v_kind text := coalesce(p ->> 'kind', 'outro'); v_geo jsonb; v_serv uuid := coalesce((p ->> 'servico')::uuid, gen_random_uuid()); v_maq boolean := coalesce((p ->> 'maquina_no_talhao')::boolean, false); o public.ordens;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or not public.trabalha(u.funcao, u.opera) or not public.plugin_ativo('ordens') or not public.plugin_ativo('servico') or not public.minha_lista() then raise exception 'OS_ACESSO'; end if;
  select * into o from public.ordens where id = p_id;
  if found then if o.empresa <> u.empresa then raise exception 'OS_ACESSO'; end if; return o.numero; end if;
  if v_oque is null then raise exception 'LISTA_OQUE'; end if;
  v_em := least(now(), greatest(coalesce((p ->> 'em')::timestamptz, now()), now() - interval '10 days'));
  v_dia := coalesce((p ->> 'dia')::date, (v_em at time zone public.fuso(public.minha_empresa()))::date);
  if v_dia > (v_em at time zone public.fuso(public.minha_empresa()))::date or v_dia < (v_em at time zone public.fuso(public.minha_empresa()))::date - 1 then raise exception 'OS_DATA'; end if;
  if (select count(*) from public.ordens where por = u.id and criado_em > now() - interval '1 day') >= 60 then raise exception 'SERVICO_LIMITE'; end if;
  f := public.funcionario_de(u.id);
  v_tipo := coalesce(nullif(left(btrim(coalesce(p ->> 'tipo', '')), 40), ''), 'Outro serviço');
  perform set_config('app.lista', '1', true); perform set_config('app.programa', '1', true);
  v_numero := public.ordem_salvar(p_id, jsonb_build_object('campo', case when p ->> 'local' is not null then 'local' else p ->> 'campo' end, 'local', p ->> 'local', 'safra', coalesce(p ->> 'safra', ''), 'tipo', v_tipo, 'data', v_dia, 'etapa', 'aberta', 'por_dia', true, 'funcionario', f, 'equipe', '[]'::jsonb, 'bracal', case when not v_maq then true end, 'prioridade', null, 'observacao', case when v_tipo = 'Outro serviço' then v_oque else '' end, 'produtos', '[]'::jsonb), false);
  perform set_config('app.lista', '', true); perform set_config('app.programa', '', true);
  update public.ordens set aberta_por_operador = true, enviada_em = now(), falta_produto = case when v_tipo in ('Pulverização', 'Dessecação', 'Aplicação com drone') then true end where id = p_id;
  if v_maq then
    select data -> 'geometry' into v_geo from public.maps_items where empresa = u.empresa and kind = 'fields' and id = p ->> 'campo' and not deleted;
    if v_geo is null then raise exception 'SERVICO_TALHAO'; end if;
  end if;
  insert into public.servicos (id, empresa, campo, safra, tipo, largura, contorno, dia, operador, ordem, nome, bracal, local, avisado_em)
    values (v_serv, u.empresa, case when p ->> 'local' is not null then 'local' else p ->> 'campo' end, coalesce(nullif(p ->> 'safra', ''), '-'), case when v_maq then v_kind else 'outro' end, least(60, greatest(0.5, coalesce((p ->> 'largura')::numeric, 3))), v_geo, v_dia, u.id, p_id, v_oque, case when not v_maq then true end, (select local from public.ordens where id = p_id), now());
  if v_feito then
    update public.servicos set status = 'parado', feito = 100, inicio_em = v_em, pediu = u.nome where id = v_serv;
    update public.servicos set terminou_em = least(now(), (v_dia + time '18:00') at time zone public.fuso(public.minha_empresa())) where id = v_serv and v_dia < (now() at time zone public.fuso(public.minha_empresa()))::date;
  end if;
  perform public.avisar_editor(u.empresa, case when v_feito then 'Serviço para conferir' else 'O operador abriu uma OS' end, format('%s abriu a OS %s: %s, %s%s.', u.nome, v_numero, v_oque, public.onde(u.empresa, coalesce(p ->> 'campo', 'local'), p ->> 'local'), case when v_feito then ', já feito' else '' end), u.nome);
  return v_numero;
end $function$;

CREATE OR REPLACE FUNCTION public.ordem_passar(p_id uuid, p_dia date, p_motivo text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); o public.ordens; v_motivo text := nullif(left(btrim(coalesce(p_motivo, '')), 120), ''); v_hoje date := (now() at time zone public.fuso(public.minha_empresa()))::date;
begin
  if v_empresa is null or not public.mexe_nas_ordens() then raise exception 'OS_ACESSO'; end if;
  select * into o from public.ordens where id = p_id and empresa = v_empresa for update;
  if not found then raise exception 'OS_SUMIU'; end if;
  if not o.aberta then raise exception 'OS_FECHADA'; end if;
  if p_dia is null or p_dia < v_hoje or p_dia > v_hoje + 60 then raise exception 'OS_DATA'; end if;
  if p_dia = o.data then return o.numero; end if;
  update public.ordens set data = p_dia, mudancas = coalesce(mudancas, '[]') || jsonb_build_array(jsonb_build_object('de', o.data, 'para', p_dia, 'motivo', v_motivo, 'por', (select nome from public.perfis where id = auth.uid()), 'em', now())) where id = p_id;
  update public.servicos set dia = p_dia, terminou_em = null, terminou_por = null, mudou_em = now() where ordem = p_id and empresa = v_empresa and status <> 'feito' and not coalesce(bracal, false);
  update public.servicos set dia = p_dia, status = case when feito >= 100 then 'programado' else status end, feito = 0, inicio_em = null, pediu = null, mudou_em = now() where ordem = p_id and empresa = v_empresa and status <> 'feito' and bracal;
  perform public.solo_audita('acesso', format('Passou a OS %s, %s, de %s para %s%s', o.numero, o.tipo, to_char(o.data, 'DD/MM'), to_char(p_dia, 'DD/MM'), coalesce(': ' || v_motivo, '')));
  return o.numero;
end $function$;

CREATE OR REPLACE FUNCTION public.pecuaria_entregar(p_id uuid, p_nome text, p_args jsonb, p_em timestamp with time zone)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u public.perfis; v_em timestamptz := least(now(), greatest(p_em, now() - interval '30 days')); v_dia date := (least(now(), greatest(p_em, now() - interval '30 days')) at time zone public.fuso(public.minha_empresa()))::date; v_desde date := public.consulta_desde(); v_erro text; v_outro record; v_aviso text := ''; v_args jsonb := p_args; e public.animais_eventos;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or p_id is null or u.funcao = 'VISITANTE' then raise exception 'GUARDADO_ACESSO'; end if;
  if exists (select 1 from public.para_conferir where id = p_id) then return 'conferir'; end if;
  if exists (select 1 from public.ordenhas where id = p_id union all select 1 from public.animais_eventos where id = p_id union all select 1 from public.pecuaria_giros where id = p_id union all select 1 from public.tonel_movimentos where id = p_id) then return 'ok'; end if;
  perform set_config('app.dia', v_dia::text, true);
  -- remédio dado depois da ordenha não prende o leite que já tinha saído
  perform set_config('app.em', v_em::text, true);
  -- lançado antes de o plano vencer: entra
  if v_desde is not null then if v_dia >= v_desde then raise exception 'SO_CONSULTA'; end if; perform set_config('app.antes', '1', true); end if;
  -- o Escritório escolhe a data; sem escolha, é a do lançamento
  if v_args ? 'p_data' and v_args ->> 'p_data' is null then v_args := v_args || jsonb_build_object('p_data', v_dia); end if;
  begin
    perform public.lancar_guardado(p_id, p_nome, v_args); perform public.guardado_hora(p_id, v_em);
  exception when others then v_erro := sqlerrm; end;
  -- o pedido de antes, que parecia perdido, chegou junto com este: é o mesmo lançamento
  if v_erro is not null and exists (select 1 from public.ordenhas where id = p_id union all select 1 from public.animais_eventos where id = p_id union all select 1 from public.pecuaria_giros where id = p_id union all select 1 from public.tonel_movimentos where id = p_id) then return 'ok'; end if;
  if v_erro = 'SO_CONSULTA' or v_erro = 'GUARDADO_NOME' then raise exception '%', v_erro; end if;
  if v_erro is not null then
    insert into public.para_conferir (id, empresa, nome, args, em, motivo, pessoa, pessoa_nome) values (p_id, u.empresa, p_nome, v_args, v_em, left(v_erro, 300), u.id, u.nome);
    perform public.avisar_editor(u.empresa, case when v_erro like 'PEC_CARENCIA%' then 'Urgente: leite com remédio, para conferir' else 'Lançamento para conferir' end, format('%s, feito por %s em %s, sem sinal, não combinou com o que está no sistema. Ele está guardado. Abra a Pecuária, Para conferir.', public.guardado_texto(u.empresa, p_nome, v_args), u.nome, to_char(v_em at time zone public.fuso(public.minha_empresa()), 'DD/MM às HH24:MI')), u.nome);
    if v_erro like 'PEC_CARENCIA%' then perform public.avisar_adm(u.empresa, 'Urgente: leite com remédio, para conferir', format('%s, feito por %s sem sinal. A vaca está em carência.', public.guardado_texto(u.empresa, p_nome, v_args), u.nome), 'urgente', u.nome); end if;
    return 'conferir|' || left(v_erro, 200);
  end if;
  select * into e from public.animais_eventos where id = p_id;
  if e.tipo in ('medicacao', 'vacina') then
    v_aviso := public.carencia_atrasada(u.empresa, p_id);
    -- dois celulares na mesma vaca, no mesmo dia
    select x.por_nome, x.criado_em into v_outro from public.animais_eventos x where x.empresa = u.empresa and x.id <> p_id and x.tipo = e.tipo and x.data = e.data and x.por is distinct from u.id and (x.animal = e.animal or x.lote = e.lote or (e.animal is not null and x.lote = (select a.lote from public.animais a where a.id = e.animal))) order by x.criado_em desc limit 1;
    if found then
      v_aviso := v_aviso || case when v_aviso <> '' then ' ' else '' end || format('%s também lançou %s para %s, em %s. Confira se não foi dada duas vezes.', v_outro.por_nome, case e.tipo when 'vacina' then 'vacina' else 'remédio' end, case when e.animal is not null then 'a mesma vaca' else 'o mesmo lote' end, to_char(v_outro.criado_em at time zone public.fuso(public.minha_empresa()), 'DD/MM às HH24:MI'));
      perform public.avisar_editor(u.empresa, 'Remédio lançado duas vezes?', format('%s: %s e %s lançaram no mesmo dia, em celulares diferentes. Confira.', public.guardado_texto(u.empresa, p_nome, v_args), u.nome, v_outro.por_nome), 'Sistema');
    end if;
  end if;
  return case when v_aviso <> '' then 'aviso|' || v_aviso else 'ok' end;
end $function$;

CREATE OR REPLACE FUNCTION public.pecuaria_hoje()
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$ select coalesce(nullif(current_setting('app.dia', true), '')::date, (now() at time zone public.fuso(public.minha_empresa()))::date) $function$;

CREATE OR REPLACE FUNCTION public.rotina_marcar(p_rotina uuid, p_dia date, p_feita boolean, p_em timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u public.perfis; r public.rotinas; v_hoje date := (now() at time zone public.fuso(public.minha_empresa()))::date;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or not public.ve_as_ordens() then raise exception 'OS_ACESSO'; end if;
  select * into r from public.rotinas where id = p_rotina and empresa = u.empresa;
  if not found then return; end if;
  if u.papel not in ('ADM', 'EDITOR') and r.pessoas is not null and not r.pessoas @> jsonb_build_array(jsonb_build_object('id', u.id)) then raise exception 'OS_ACESSO'; end if;
  if p_dia > v_hoje or p_dia < v_hoje - 10 then raise exception 'OS_DATA'; end if;
  insert into public.rotinas_feitas as t (rotina, dia, empresa, feita, por, por_nome, em) values (p_rotina, p_dia, u.empresa, p_feita, u.id, u.nome, least(now(), coalesce(p_em, now())))
    on conflict (rotina, dia) do update set feita = excluded.feita, por = excluded.por, por_nome = excluded.por_nome, em = excluded.em where excluded.em >= t.em;
end $function$;

CREATE OR REPLACE FUNCTION public.rotina_salvar(p_id uuid, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_nome text := nullif(left(btrim(coalesce(p ->> 'nome', '')), 60), ''); v_pessoas jsonb; v_dias int[];
begin
  if public.minha_empresa() is null or not public.mexe_nas_ordens() then raise exception 'OS_ACESSO'; end if;
  if v_nome is null then raise exception 'LISTA_OQUE'; end if;
  select array_agg(distinct d::int) into v_dias from jsonb_array_elements_text(coalesce(p -> 'dias', '[0,1,2,3,4,5,6]')) d where d::int between 0 and 6;
  if v_dias is null then raise exception 'LISTA_DIAS'; end if;
  select jsonb_agg(jsonb_build_object('id', u.id, 'nome', u.nome) order by u.nome) into v_pessoas from public.perfis u where u.empresa = public.minha_empresa() and (p -> 'pessoas') ? u.id::text;
  insert into public.rotinas (id, empresa, nome, campo, local, dias, pessoas, prioridade, por_nome) values (p_id, public.minha_empresa(), v_nome, p ->> 'campo', nullif(left(btrim(coalesce(p ->> 'local', '')), 60), ''), v_dias, v_pessoas, (p ->> 'prioridade')::smallint, (select nome from public.perfis where id = auth.uid()))
    on conflict (id) do update set nome = excluded.nome, campo = excluded.campo, local = excluded.local, dias = excluded.dias, pessoas = excluded.pessoas, prioridade = excluded.prioridade, ativa = coalesce((p ->> 'ativa')::boolean, true), ate = case when (p ->> 'ativa')::boolean is false then (now() at time zone public.fuso(public.minha_empresa()))::date end where public.rotinas.empresa = public.minha_empresa();
  perform public.audita_ordem('alterou', format('Rotina %s%s', v_nome, case when (p ->> 'ativa')::boolean is false then ', encerrada' else '' end));
end $function$;

CREATE OR REPLACE FUNCTION public.meu_perfil()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'funcao', p.funcao, 'trocarSenha', p.trocar_senha,
    'jeito', e.jeito, 'fuso', public.fuso(e.codigo), 'setor', e.setor, 'meuSetor', p.setor, 'parada', case when e.etapa = 'consulta' or x.travado_em is not null then 'consulta' end, 'excesso', case when x.passou_em is not null and p.papel in ('ADM', 'EDITOR') or x.travado_em is not null then json_build_object('itens', x.itens, 'prazo', x.prazo, 'travado', x.travado_em is not null) end, 'planoAte', case when p.papel = 'ADM' and e.etapa in ('tolerancia', 'consulta') then public.contrato_limite(e.codigo) end, 'opera', p.opera, 'principal', e.principal, 'telefone', p.telefone, 'aceitarTermos', p.funcao in ('ADM', 'DIRETOR') and (p.aceitou_em is null or p.aceitou_em < '2026-12-30 20:00:00+00'), 'venceEm', p.vence_em,
    'editaMapa', p.papel = 'EDITOR' or (p.papel = 'ADM' and e.adm_edita),
    'logo', (select extract(epoch from l.alterado_em)::bigint from public.empresas_logo l where l.empresa = p.empresa),
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa left join public.limites_estado x on x.empresa = p.empresa
  where p.id = (select auth.uid()) and p.ativo and (p.vence_em is null or p.vence_em > now()) and e.ativa and not e.excluida and public.sessao_ok()
$function$;

CREATE OR REPLACE FUNCTION public.servico_enviar(p_id uuid, p_pintura text, p_feito integer, p_estado text, p_lng double precision DEFAULT NULL::double precision, p_lat double precision DEFAULT NULL::double precision, p_folha uuid DEFAULT NULL::uuid, p_troca uuid[] DEFAULT NULL::uuid[])
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos; u public.perfis; v_novo text; v_quem jsonb; v_alheio boolean;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  if p_estado is null or p_estado not in ('andando', 'parado', 'feito') then raise exception 'SERVICO_ESTADO'; end if;
  -- até a 1.30.3 o operador podia terminar: agora só para, e quem encerra é o ADM ou o Editor
  if p_estado = 'feito' then p_estado := 'parado'; end if;
  select * into s from public.servicos where id = p_id and empresa = u.empresa for update;
  -- excluído, ou tirado da lista ao fechar a ordem, enquanto o celular estava sem sinal: a pintura não se perde
  if not found then return public.pintura_guardar(u.empresa, u.id, u.nome, p_id, p_folha, p_pintura, p_troca); end if;
  v_alheio := s.operador is not null and s.operador <> u.id and not coalesce(s.equipe @> jsonb_build_array(jsonb_build_object('id', u.id)), false) and u.papel not in ('ADM', 'EDITOR');
  if v_alheio and s.bracal then raise exception 'SERVICO_OUTRO'; end if;
  -- braçal: sem GPS e sem acompanhamento. A pessoa diz que começou e pede para finalizar, e quem fecha é o Editor
  if s.bracal then
    if s.status = 'feito' then return 'feito'; end if;
    -- quem está fazendo agora. 'inicio' e 'pausa' chegam no lugar da pintura, que o braçal não tem
    v_quem := case when s.status = 'andando' or s.feito >= 100 then coalesce(s.fazendo, '[]') else '[]' end;
    if p_pintura = 'inicio' then
      if s.status = 'andando' and v_quem @> jsonb_build_array(jsonb_build_object('id', u.id)) then return 'ok'; end if;
      select coalesce(jsonb_agg(e), '[]') into v_quem from jsonb_array_elements(v_quem) e where e ->> 'id' <> u.id::text;
      update public.servicos set status = 'andando', feito = 0, inicio_em = null, pediu = null, fazendo = v_quem || jsonb_build_array(jsonb_build_object('id', u.id, 'nome', u.nome, 'em', now())), mudou_em = now() where id = p_id;
      perform public.solo_audita('acesso', format('%s %s, %s', case when s.feito >= 100 then 'Desistiu de finalizar' else 'Começou' end, s.nome, coalesce(s.local, lower(public.solo_talhao(s.empresa, s.campo)))));
    elsif p_pintura = 'pausa' then
      if s.status <> 'andando' or not v_quem @> jsonb_build_array(jsonb_build_object('id', u.id)) then return 'ok'; end if;
      select jsonb_agg(e) into v_quem from jsonb_array_elements(v_quem) e where e ->> 'id' <> u.id::text;
      update public.servicos set status = case when v_quem is null then 'programado' else 'andando' end, fazendo = v_quem, mudou_em = now() where id = p_id;
      perform public.solo_audita('acesso', format('Parou %s, %s', s.nome, coalesce(s.local, lower(public.solo_talhao(s.empresa, s.campo)))));
    elsif p_estado = 'parado' and p_feito >= 100 then
      if s.feito >= 100 then return 'ok'; end if;
      update public.servicos set status = 'parado', feito = 100, inicio_em = now(), pediu = u.nome, fazendo = nullif(v_quem, '[]'), devolvido = null, mudou_em = now() where id = p_id;
      select numero into v_novo from public.ordens where id = s.ordem;
      perform public.solo_audita('acesso', format('Pediu para finalizar %s, %s', s.nome, coalesce(s.local, lower(public.solo_talhao(s.empresa, s.campo)))));
      perform public.avisar_editor(s.empresa, 'Serviço para conferir e fechar', format('%s terminou: %s, %s.%s Abra Registro de OS para conferir, fechar ou devolver.', u.nome, s.nome, public.onde(s.empresa, s.campo, s.local), coalesce(' OS ' || v_novo || '.', '')), u.nome);
    elsif s.feito >= 100 then
      update public.servicos set status = 'programado', feito = 0, inicio_em = null, pediu = null, fazendo = null, mudou_em = now() where id = p_id;
      perform public.solo_audita('acesso', format('Desistiu de finalizar %s, %s', s.nome, coalesce(s.local, lower(public.solo_talhao(s.empresa, s.campo)))));
    end if;
    return 'ok';
  end if;
  if p_pintura is not null then perform public.pintura_guardar(u.empresa, u.id, u.nome, p_id, p_folha, p_pintura, p_troca); end if;
  -- passou para outra pessoa com este celular sem sinal: o que foi pintado vale, e o resto do serviço é de quem ficou
  if v_alheio then return case when p_folha is null then 'sumiu' else 'outro' end; end if;
  if p_estado = 'andando' and p_lng is not null and p_lat is not null and s.status <> 'feito' then
    insert into public.servicos_posicao (por, servico, empresa, nome, lng, lat) values (u.id, p_id, u.empresa, u.nome, p_lng, p_lat)
      on conflict (por) do update set servico = excluded.servico, nome = excluded.nome, lng = excluded.lng, lat = excluded.lat, mudou_em = now();
  elsif p_estado <> 'andando' then
    delete from public.servicos_posicao where por = u.id;
  end if;
  if s.status = 'feito' then
    -- fechado antes de a última pintura chegar: a porcentagem acompanha
    update public.servicos set feito = least(100, p_feito) where id = p_id and p_feito > feito;
    return 'feito';
  end if;
  -- quem para não para o serviço do colega que continua no talhão
  v_novo := case when p_estado = 'parado' and exists (select 1 from public.servicos_posicao where servico = p_id and mudou_em > now() - interval '5 minutes') then 'andando' else p_estado end;
  -- a cada 10 segundos chega o andamento. Se nada mudou, a linha só é regravada de 40 em 40 segundos: cada gravação vira um aviso para todos os conectados
  if v_novo = 'andando' and s.status = 'andando' and s.inicio_em is not null and coalesce(p_feito, 0) <= s.feito and s.mudou_em > now() - interval '40 seconds' then return 'ok'; end if;
  update public.servicos set status = v_novo, feito = case when bracal then least(100, greatest(0, coalesce(p_feito, 0))) else greatest(feito, least(100, greatest(0, coalesce(p_feito, 0)))) end, inicio_em = coalesce(inicio_em, now()), fim_em = case when v_novo = 'feito' then now() end, mudou_em = now() where id = p_id;
  if s.status is distinct from v_novo then
    perform public.solo_audita('acesso', format('%s %s, %s%s', case v_novo when 'andando' then case when s.inicio_em is null then 'Começou' else 'Continuou' end when 'parado' then case when s.bracal and p_feito >= 100 then 'Terminou' else 'Parou' end else 'Terminou' end, coalesce(s.nome, public.servico_nome(s.tipo)), coalesce(s.local, lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído'))), case when v_novo = 'andando' or s.tipo = 'outro' then '' else format(', com %s%% feito', greatest(s.feito, coalesce(p_feito, 0))) end));
  end if;
  return 'ok';
end $function$;
commit;
