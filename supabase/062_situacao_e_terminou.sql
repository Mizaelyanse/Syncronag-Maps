-- A situação do serviço, com as mesmas cinco palavras em toda tela, e o "Terminou?".
-- Esperando iniciar, Em andamento, Parado, Aguardando conferência, Finalizado.
alter table public.servicos add column if not exists terminou_em timestamptz, add column if not exists terminou_por text, add column if not exists parou_motivo text, add column if not exists comecou_em timestamptz, add column if not exists paradas jsonb;
comment on column public.servicos.terminou_em is 'Quando o operador disse que terminou. Vazio em um serviço parado: ele continua depois.';
comment on column public.servicos.paradas is 'Cada vez que ficou para depois: em, motivo, por.';
alter table public.ordens add column if not exists mudancas jsonb, add column if not exists conferida_em timestamptz, add column if not exists conferida_por text, add column if not exists terminou_em timestamptz;
comment on column public.ordens.mudancas is 'Trocas de dia: de, para, motivo, por, em.';

-- uma conta só, usada pela TV e pelas rotinas. No aplicativo, a mesma regra está em src/servico/situation.ts
create or replace function public.servico_situacao(p_status text, p_feito int, p_bracal boolean, p_terminou timestamptz, p_comecou timestamptz, p_aberta boolean) returns text
language sql immutable set search_path to '' as $$
  select case when not coalesce(p_aberta, true) or p_status = 'feito' then 'feito'
    when p_terminou is not null or (coalesce(p_bracal, false) and coalesce(p_feito, 0) >= 100) then 'conferir'
    when p_status = 'andando' then 'andando'
    when p_status = 'parado' or (p_status = 'programado' and p_comecou is not null) then 'parado'
    else 'esperando' end
$$;
revoke all on function public.servico_situacao(text, int, boolean, timestamptz, timestamptz, boolean) from public, anon;

create or replace function public.servico_situa() returns trigger language plpgsql set search_path to '' as $$
begin
  if coalesce(new.bracal, false) then
    if new.feito >= 100 then new.terminou_em := coalesce(case when old.feito >= 100 then old.terminou_em end, now()); new.terminou_por := new.pediu;
    else new.terminou_em := null; new.terminou_por := null; end if;
    if new.status = 'andando' then new.comecou_em := coalesce(new.comecou_em, now()); end if;
  elsif new.status = 'andando' and old.status <> 'andando' then
    -- voltou a trabalhar. Um envio atrasado do celular, logo depois do Terminei, não conta como volta
    if old.terminou_em < now() - interval '2 minutes' then new.terminou_em := null; new.terminou_por := null; end if;
    if new.terminou_em is null then new.parou_motivo := null; new.devolvido := null; end if;
  end if;
  return new;
end $$;
drop trigger if exists servico_situa on public.servicos;
create trigger servico_situa before update on public.servicos for each row execute function public.servico_situa();

-- quem fechou, e quando o operador tinha terminado. A que encerra sozinha não tem quem conferiu
create or replace function public.ordem_conferida() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if old.aberta and not new.aberta then
    new.terminou_em := coalesce(new.terminou_em, (select max(s.terminou_em) from public.servicos s where s.ordem = new.id));
    if coalesce(current_setting('app.sozinha', true), '') <> '1' then new.conferida_em := now(); new.conferida_por := (select nome from public.perfis where id = auth.uid()); end if;
  end if;
  return new;
end $$;
revoke all on function public.ordem_conferida() from public, anon, authenticated;
drop trigger if exists ordem_conferida on public.ordens;
create trigger ordem_conferida before update on public.ordens for each row execute function public.ordem_conferida();

-- ao parar: "Terminei" ou "Continuo depois". Vai depois da pintura, e sem sinal chega quando der
create or replace function public.servico_dizer(p_id uuid, p_terminou boolean, p_motivo text default null, p_em timestamptz default null) returns text
language plpgsql security definer set search_path to '' as $$
declare s public.servicos; u public.perfis; v_em timestamptz; v_motivo text := nullif(left(btrim(coalesce(p_motivo, '')), 120), ''); v_nome text; v_numero text;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  select * into s from public.servicos where id = p_id and empresa = u.empresa for update;
  if not found then return 'sumiu'; end if;
  if s.operador is not null and s.operador <> u.id and not coalesce(s.equipe @> jsonb_build_array(jsonb_build_object('id', u.id)), false) and u.papel not in ('ADM', 'EDITOR') then return 'outro'; end if;
  if s.status = 'feito' then return 'feito'; end if;
  v_em := least(now(), greatest(coalesce(p_em, now()), coalesce(s.inicio_em, s.comecou_em, '-infinity')));
  -- disse sem sinal e já voltou a trabalhar: vale o que está acontecendo
  if exists (select 1 from public.servicos_posicao where servico = p_id and por = u.id and mudou_em > v_em + interval '30 seconds') then return 'ok'; end if;
  v_nome := coalesce(s.nome, public.servico_nome(s.tipo));
  if not p_terminou then
    update public.servicos set parou_motivo = v_motivo, terminou_em = case when bracal then terminou_em end, terminou_por = case when bracal then terminou_por end, paradas = coalesce(paradas, '[]') || jsonb_build_array(jsonb_build_object('em', v_em, 'motivo', v_motivo, 'por', u.nome)) where id = p_id and coalesce(jsonb_array_length(paradas), 0) < 60;
    if v_motivo is not null then perform public.solo_audita('acesso', format('Deixou para depois %s, %s: %s', v_nome, coalesce(s.local, lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído'))), v_motivo)); end if;
    return 'ok';
  end if;
  -- no braçal quem diz é o pedido para finalizar
  if coalesce(s.bracal, false) or s.terminou_em is not null then return 'ok'; end if;
  -- um colega continua no talhão: o serviço ainda não terminou
  if exists (select 1 from public.servicos_posicao where servico = p_id and por <> u.id and mudou_em > now() - interval '5 minutes') then return 'colega'; end if;
  update public.servicos set status = 'parado', terminou_em = v_em, terminou_por = u.nome, parou_motivo = null, devolvido = null, inicio_em = coalesce(inicio_em, v_em), mudou_em = now() where id = p_id;
  delete from public.servicos_posicao where por = u.id;
  select numero into v_numero from public.ordens where id = s.ordem;
  perform public.solo_audita('acesso', format('Terminou %s, %s%s', v_nome, coalesce(s.local, lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído'))), case when s.tipo = 'outro' then '' else format(', com %s%% feito', s.feito) end));
  perform public.avisar_editor(s.empresa, 'Serviço para conferir', format('%s terminou: %s, %s.%s Abra Registro de OS para finalizar, passar para outra data ou devolver.', u.nome, v_nome, public.onde(s.empresa, s.campo, s.local), coalesce(' OS ' || v_numero || '.', '')), u.nome);
  return 'ok';
end $$;
revoke all on function public.servico_dizer(uuid, boolean, text, timestamptz) from public, anon;
grant execute on function public.servico_dizer(uuid, boolean, text, timestamptz) to authenticated;

-- a ordem muda de dia inteira: número, pessoa, máquina, produtos e pintura já feita. Custo e estoque não dobram
create or replace function public.ordem_passar(p_id uuid, p_dia date, p_motivo text default null) returns text
language plpgsql security definer set search_path to '' as $$
declare v_empresa text := public.minha_empresa(); o public.ordens; v_motivo text := nullif(left(btrim(coalesce(p_motivo, '')), 120), ''); v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if v_empresa is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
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
end $$;
revoke all on function public.ordem_passar(uuid, date, text) from public, anon;
grant execute on function public.ordem_passar(uuid, date, text) to authenticated;

-- a TV recebe a situação, o número da OS e de que dia ela veio
CREATE OR REPLACE FUNCTION public.tv_semana(p_segredo text, p_versao text DEFAULT ''::text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tvs; v_cenas jsonb; v_seg date := date_trunc('week', now() at time zone 'America/Sao_Paulo')::date; v_ordens json := '[]'; v_toneis json := '[]'; v_estoque json := '[]'; v_versao text;
begin
  select x.* into t from public.tvs x join public.empresas e on e.codigo = x.empresa and e.ativa and not e.excluida where x.segredo = public.tv_resumo(coalesce(p_segredo, ''));
  if not found or not exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'tv' and status = 'ativo') then return json_build_object('estado', 'desligado'); end if;
  v_cenas := coalesce(t.ajustes -> 'cenas', '[]');
  if (v_cenas ? 'agenda' or v_cenas ? 'resumo') then
    select coalesce(json_agg(x order by x.dia, x.prioridade nulls last, x.id), '[]') into v_ordens from (
      -- vai também a semana seguinte: no domingo, a agenda já mostra ela
      -- a que ainda está no rascunho do cronograma não aparece
      (select o.id, o.campo, o.local, case when o.aberta then o.data else coalesce(o.data_final, o.data) end dia, case when o.tipo = 'Outro serviço' then coalesce(nullif(left(btrim(o.observacao), 60), ''), o.tipo) else o.tipo end nome, o.prioridade, not o.aberta feita, coalesce(o.bracal, false) bracal, o.area, o.numero, (select e.v ->> 'de' from jsonb_array_elements(o.mudancas) with ordinality e(v, n) order by e.n desc limit 1) veio_de, public.servico_situacao(s.status, s.feito, s.bracal, s.terminou_em, s.comecou_em, o.aberta) situacao,
          s.status = 'andando' and (s.bracal or s.mudou_em > now() - interval '30 minutes') andando, public.servico_situacao(s.status, s.feito, s.bracal, s.terminou_em, s.comecou_em, o.aberta) = 'conferir' conferir
        from public.ordens o left join lateral (select * from public.servicos s where s.ordem = o.id order by s.criado_em desc limit 1) s on true
        where o.empresa = t.empresa and exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'ordens' and status = 'ativo') and case when o.aberta then o.data <= v_seg + 13 and not (o.missao is not null and o.enviada_em is null) else coalesce(o.data_final, o.data) between v_seg and v_seg + 6 end order by o.aberta desc, o.data desc limit 400)
      union all
      (select s.id, s.campo, s.local, case when s.status = 'feito' then coalesce((coalesce(s.terminou_em, s.fim_em) at time zone 'America/Sao_Paulo')::date, s.dia) else s.dia end, coalesce(s.nome, public.servico_nome(s.tipo)), s.prioridade, s.status = 'feito', coalesce(s.bracal, false), null, null, null, public.servico_situacao(s.status, s.feito, s.bracal, s.terminou_em, s.comecou_em, true), s.status = 'andando' and (s.bracal or s.mudou_em > now() - interval '30 minutes'), public.servico_situacao(s.status, s.feito, s.bracal, s.terminou_em, s.comecou_em, true) = 'conferir'
        from public.servicos s where s.empresa = t.empresa and s.ordem is null and exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'servico' and status = 'ativo') and s.dia <= v_seg + 13 and (s.status <> 'feito' or coalesce((coalesce(s.terminou_em, s.fim_em) at time zone 'America/Sao_Paulo')::date, s.dia) >= v_seg) order by s.dia desc limit 200)) x;
  end if;
  if v_cenas ? 'toneis' and exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'toneis' and status = 'ativo') then
    select coalesce(json_agg(json_build_object('id', x.id, 'nome', x.nome, 'tipo', x.tipo, 'capacidade', x.capacidade, 'origem', x.origem, 'ref', x.ref, 'entrou', x.entrou, 'saiu', x.saiu, 'minimo', x.minimo, 'cultura', x.cultura, 'centro', x.centro) order by x.criado_em), '[]') into v_toneis from public.toneis x where x.empresa = t.empresa and not coalesce(x.oculto, false);
    select coalesce(json_agg(json_build_object('id', i.id, 'nome', i.nome, 'categoria', i.categoria, 'unidade', i.unidade, 'saldo', i.saldo)), '[]') into v_estoque from public.estoque_itens i where i.empresa = t.empresa and i.id::text in (select ref from public.toneis where empresa = t.empresa and origem = 'estoque');
  end if;
  v_versao := md5(concat_ws('|', v_seg, v_ordens, v_toneis, v_estoque));
  if v_versao = p_versao then return json_build_object('estado', 'igual'); end if;
  return json_build_object('estado', 'ok', 'versao', v_versao, 'segunda', v_seg, 'ordens', v_ordens, 'toneis', v_toneis, 'estoque', v_estoque);
end $function$;

-- corrigir um serviço que já começou: outro operador, outra largura
CREATE OR REPLACE FUNCTION public.ordem_programar(p_id uuid, p jsonb, p_editar boolean, p_servico jsonb, p_enviar boolean DEFAULT true)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_numero text; v_status text;
begin
  perform set_config('app.programa', '1', true);
  v_numero := public.ordem_salvar(p_id, p, p_editar);
  perform set_config('app.programa', '', true);
  select status into v_status from public.servicos where ordem = p_id and empresa = public.minha_empresa();
  -- depois de começar, o que está no celular não muda
  if v_status is null or (p_editar and v_status = 'programado') then
    update public.ordens set missao = p_servico - 'id', enviada_em = null where id = p_id and empresa = public.minha_empresa();
    delete from public.servicos where ordem = p_id and empresa = public.minha_empresa();
    if p_enviar then perform public.ordem_mandar(p_id, (p_servico ->> 'id')::uuid); end if;
  elsif p_editar and v_status in ('andando', 'parado') and p_servico ? 'operador' then
    -- já começou: troca de operador, largura, recado e dia. A pintura feita continua
    if not exists (select 1 from public.perfis where id = (p_servico ->> 'operador')::uuid and empresa = public.minha_empresa() and ativo and funcao in ('OPERADOR', 'TECNICO')) then raise exception 'SERVICO_OPERADOR'; end if;
    update public.ordens set missao = coalesce(missao, '{}') || (p_servico - 'id' - 'feito') where id = p_id and empresa = public.minha_empresa();
    update public.servicos s set operador = (p_servico ->> 'operador')::uuid, largura = coalesce((p_servico ->> 'largura')::numeric, s.largura), recado = nullif(left(btrim(coalesce(p_servico ->> 'recado', '')), 300), ''),
        feito = coalesce(least(100, greatest(0, (p_servico ->> 'feito')::int)), s.feito), prioridade = (p ->> 'prioridade')::smallint, dia = (p ->> 'data')::date, mudou_em = now(), avisado_em = case when s.operador is distinct from (p_servico ->> 'operador')::uuid then null else s.avisado_em end
      where s.ordem = p_id and s.empresa = public.minha_empresa() and s.status in ('andando', 'parado') and not coalesce(s.bracal, false);
    delete from public.servicos_posicao x using public.servicos s where x.servico = s.id and s.ordem = p_id and x.por <> s.operador and s.operador is not null;
    update public.servicos s set status = 'parado' where s.ordem = p_id and s.empresa = public.minha_empresa() and s.status = 'andando' and not coalesce(s.bracal, false) and not exists (select 1 from public.servicos_posicao x where x.servico = s.id);
  end if;
  if p_servico ->> 'operador' is not null then
    update public.ordens_funcionarios set usuario = (p_servico ->> 'operador')::uuid where id = (p ->> 'funcionario')::uuid and empresa = public.minha_empresa() and usuario is distinct from (p_servico ->> 'operador')::uuid;
  end if;
  return v_numero;
end $function$;

-- devolver passa a valer para o trator
CREATE OR REPLACE FUNCTION public.servico_devolver(p_id uuid, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos;
begin
  if public.minha_empresa() is null or not coalesce(public.pode_editar(), false) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  update public.servicos set status = 'programado', feito = 0, inicio_em = null, pediu = null, devolvido = coalesce(nullif(left(btrim(coalesce(p_motivo, '')), 200), ''), 'Confira o serviço de novo.'), mudou_em = now()
    where id = p_id and empresa = public.minha_empresa() and bracal and status <> 'feito' and feito >= 100 returning * into s;
  if not found then
    -- trator: volta para a lista com a pintura que já tem, e o recado do que falta
    update public.servicos set status = case when status = 'andando' then status else 'parado' end, terminou_em = null, terminou_por = null, parou_motivo = null, devolvido = coalesce(nullif(left(btrim(coalesce(p_motivo, '')), 200), ''), 'Confira o serviço de novo.'), mudou_em = now()
      where id = p_id and empresa = public.minha_empresa() and not coalesce(bracal, false) and status <> 'feito' and inicio_em is not null returning * into s;
  end if;
  if found then perform public.solo_audita('acesso', format('Devolveu %s, %s: %s', coalesce(s.nome, public.servico_nome(s.tipo)), coalesce(s.local, lower(public.solo_talhao(s.empresa, s.campo))), s.devolvido)); end if;
end $function$;
