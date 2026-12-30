-- Pecuária sem internet: o lançamento feito no curral chega depois, com a hora de verdade, uma vez só. O que não combina espera alguém conferir, e não some.

-- o dia do lançamento. Quem lança agora é hoje; o que ficou guardado no celular é o dia em que foi feito
create or replace function public.pecuaria_hoje() returns date language sql stable set search_path to '' as $$ select coalesce(nullif(current_setting('app.dia', true), '')::date, (now() at time zone 'America/Sao_Paulo')::date) $$;

create table if not exists public.para_conferir (id uuid primary key, empresa text not null references public.empresas (codigo) on delete cascade, nome text not null, args jsonb not null, em timestamptz not null, motivo text not null, pessoa uuid references auth.users (id) on delete set null, pessoa_nome text not null, criado_em timestamptz not null default now(), resolvido_em timestamptz, resolvido_por text, resolucao text check (resolucao in ('lancado', 'dispensado')), nota text not null default '');
create index if not exists para_conferir_aberto on public.para_conferir (empresa) where resolvido_em is null;
alter table public.para_conferir enable row level security; revoke all on public.para_conferir from anon, authenticated; grant select on public.para_conferir to authenticated;
drop policy if exists "ve" on public.para_conferir;
create policy "ve" on public.para_conferir for select using (empresa = (select public.minha_empresa()) and (pessoa = (select auth.uid()) or (select public.meu_papel()) in ('ADM', 'EDITOR')));

-- faz o lançamento guardado, do jeito que a tela faria
create or replace function public.lancar_guardado(p_id uuid, p_nome text, a jsonb) returns void language plpgsql security definer set search_path to '' as $$
begin
  if p_nome = 'pecuaria_ordenha' then perform public.pecuaria_ordenha(p_id, a ->> 'p_curral', (a ->> 'p_lote')::uuid, (a ->> 'p_animal')::uuid, (a ->> 'p_data')::date, a ->> 'p_turno', (a ->> 'p_litros')::numeric, a ->> 'p_destino', (a ->> 'p_tonel')::uuid, coalesce((a ->> 'p_separadas')::boolean, false));
  elsif p_nome = 'pecuaria_evento' then perform public.pecuaria_evento(p_id, a -> 'p');
  elsif p_nome = 'pecuaria_girar' then perform public.pecuaria_girar(p_id, a ->> 'p_curral', a ->> 'p_de', a ->> 'p_para', array(select jsonb_array_elements_text(coalesce(a -> 'p_animais', '[]')))::uuid[], coalesce(a -> 'p_cabecas', '{}'));
  elsif p_nome = 'tonel_mover' then perform public.tonel_mover(p_id => p_id, p_tonel => (a ->> 'p_tonel')::uuid, p_tipo => a ->> 'p_tipo', p_quilos => (a ->> 'p_quilos')::numeric, p_data => (a ->> 'p_data')::date, p_observacao => coalesce(a ->> 'p_observacao', ''), p_colheita => (a ->> 'p_colheita')::uuid, p_preco => (a ->> 'p_preco')::numeric, p_maquina => (a ->> 'p_maquina')::uuid, p_fornecedor => coalesce(a ->> 'p_fornecedor', ''), p_nota => coalesce(a ->> 'p_nota', ''), p_armazem => (a ->> 'p_armazem')::uuid, p_destino => coalesce(a ->> 'p_destino', ''), p_curral => a ->> 'p_curral', p_lote => (a ->> 'p_lote')::uuid, p_campo => a ->> 'p_campo', p_origem => a ->> 'p_origem');
  elsif p_nome = 'tonel_descartar' then perform public.tonel_descartar(p_id, (a ->> 'p_tonel')::uuid, (a ->> 'p_quilos')::numeric, (a ->> 'p_data')::date, a ->> 'p_motivo', coalesce(a ->> 'p_observacao', ''));
  else raise exception 'GUARDADO_NOME'; end if;
end $$;
create or replace function public.guardado_texto(p_empresa text, p_nome text, a jsonb) returns text language sql stable security definer set search_path to '' as $$
  select case p_nome when 'pecuaria_ordenha' then 'Ordenha, ' || public.os_num((a ->> 'p_litros')::numeric) || ' litros' when 'pecuaria_evento' then case a -> 'p' ->> 'tipo' when 'medicacao' then 'Remédio' when 'vacina' then 'Vacina' when 'peso' then 'Pesagem' when 'saude' then 'Saúde' else 'Anotação' end when 'pecuaria_girar' then 'Giro de animais' when 'tonel_descartar' then 'Descarte de tonel' else case when a ->> 'p_curral' is not null then 'Trato, ' || public.os_num((a ->> 'p_quilos')::numeric) || ' kg' when a ->> 'p_tipo' = 'entrada' then 'Entrada no tonel' else 'Saída do tonel' end end
    || coalesce(', vaca ' || (select x.numero from public.animais x where x.empresa = p_empresa and x.id = coalesce(a ->> 'p_animal', a -> 'p' ->> 'animal')::uuid), ', ' || (select l.nome from public.lotes l where l.empresa = p_empresa and l.id = coalesce(a ->> 'p_lote', a -> 'p' ->> 'lote')::uuid), '') $$;
revoke all on function public.lancar_guardado(uuid, text, jsonb), public.guardado_texto(text, text, jsonb) from public, anon, authenticated;

-- a hora do registro é a do curral, e não a do sinal
create or replace function public.guardado_hora(p_id uuid, p_em timestamptz) returns void language plpgsql security definer set search_path to '' as $$
begin
  update public.ordenhas set criado_em = p_em where id = p_id; update public.animais_eventos set criado_em = p_em where id = p_id; update public.pecuaria_giros set criado_em = p_em where id = p_id;
  update public.tonel_movimentos set criado_em = p_em where id = p_id or id = (select movimento from public.ordenhas where id = p_id);
  perform public.tonel_custeia(tonel) from public.tonel_movimentos where id = p_id;
end $$;
revoke all on function public.guardado_hora(uuid, timestamptz) from public, anon, authenticated;

-- leite que foi para o tanque de quem já tinha recebido remédio: nenhum sistema impede dois celulares sem sinal, mas avisa com urgência
create or replace function public.carencia_atrasada(p_empresa text, p_evento uuid) returns text language plpgsql security definer set search_path to '' as $$
declare e public.animais_eventos; o record; v_quem text; v_texto text;
begin
  select * into e from public.animais_eventos where id = p_evento and empresa = p_empresa and tipo in ('medicacao', 'vacina') and carencia_ate is not null;
  if not found then return ''; end if;
  select x.*, t.nome tanque into o from public.ordenhas x left join public.tonel_movimentos m on m.id = x.movimento left join public.toneis t on t.id = m.tonel
    where x.empresa = p_empresa and x.curral = e.curral and x.destino = 'tanque' and x.criado_em > e.criado_em and x.data <= e.carencia_ate and (x.animal is not distinct from e.animal and e.animal is not null or x.animal is null and (x.lote is null or x.lote = coalesce(e.lote, (select a.lote from public.animais a where a.id = e.animal)))) order by x.criado_em limit 1;
  if not found then return ''; end if;
  v_quem := case when e.animal is not null then 'A vaca ' || (select numero from public.animais where id = e.animal) else 'O lote ' || (select nome from public.lotes where id = e.lote) end;
  v_texto := format('%s recebeu remédio em %s, lançado por %s. Depois disso, em %s, entrou leite no tanque %s, lançado por %s. Os dois celulares estavam sem sinal. Confira se o leite dela foi separado antes de entregar o tanque.', v_quem, to_char(e.criado_em at time zone 'America/Sao_Paulo', 'DD/MM às HH24:MI'), e.por_nome, to_char(o.criado_em at time zone 'America/Sao_Paulo', 'DD/MM às HH24:MI'), coalesce(o.tanque, ''), o.por_nome);
  perform public.avisar_editor(p_empresa, 'Urgente: leite com remédio no tanque', v_texto, 'Sistema'); perform public.avisar_adm(p_empresa, 'Urgente: leite com remédio no tanque', v_texto, 'urgente', 'Sistema');
  return v_texto;
end $$;
revoke all on function public.carencia_atrasada(text, uuid) from public, anon, authenticated;

create or replace function public.pecuaria_entregar(p_id uuid, p_nome text, p_args jsonb, p_em timestamptz) returns text language plpgsql security definer set search_path to '' as $$
declare u public.perfis; v_em timestamptz := least(now(), greatest(p_em, now() - interval '30 days')); v_dia date := (least(now(), greatest(p_em, now() - interval '30 days')) at time zone 'America/Sao_Paulo')::date; v_desde date := public.consulta_desde(); v_erro text; v_outro record; v_aviso text := ''; v_args jsonb := p_args; e public.animais_eventos;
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
    perform public.avisar_editor(u.empresa, case when v_erro like 'PEC_CARENCIA%' then 'Urgente: leite com remédio, para conferir' else 'Lançamento para conferir' end, format('%s, feito por %s em %s, sem sinal, não combinou com o que está no sistema. Ele está guardado. Abra a Pecuária, Para conferir.', public.guardado_texto(u.empresa, p_nome, v_args), u.nome, to_char(v_em at time zone 'America/Sao_Paulo', 'DD/MM às HH24:MI')), u.nome);
    if v_erro like 'PEC_CARENCIA%' then perform public.avisar_adm(u.empresa, 'Urgente: leite com remédio, para conferir', format('%s, feito por %s sem sinal. A vaca está em carência.', public.guardado_texto(u.empresa, p_nome, v_args), u.nome), 'urgente', u.nome); end if;
    return 'conferir|' || left(v_erro, 200);
  end if;
  select * into e from public.animais_eventos where id = p_id;
  if e.tipo in ('medicacao', 'vacina') then
    v_aviso := public.carencia_atrasada(u.empresa, p_id);
    -- dois celulares na mesma vaca, no mesmo dia
    select x.por_nome, x.criado_em into v_outro from public.animais_eventos x where x.empresa = u.empresa and x.id <> p_id and x.tipo = e.tipo and x.data = e.data and x.por is distinct from u.id and (x.animal = e.animal or x.lote = e.lote or (e.animal is not null and x.lote = (select a.lote from public.animais a where a.id = e.animal))) order by x.criado_em desc limit 1;
    if found then
      v_aviso := v_aviso || case when v_aviso <> '' then ' ' else '' end || format('%s também lançou %s para %s, em %s. Confira se não foi dada duas vezes.', v_outro.por_nome, case e.tipo when 'vacina' then 'vacina' else 'remédio' end, case when e.animal is not null then 'a mesma vaca' else 'o mesmo lote' end, to_char(v_outro.criado_em at time zone 'America/Sao_Paulo', 'DD/MM às HH24:MI'));
      perform public.avisar_editor(u.empresa, 'Remédio lançado duas vezes?', format('%s: %s e %s lançaram no mesmo dia, em celulares diferentes. Confira.', public.guardado_texto(u.empresa, p_nome, v_args), u.nome, v_outro.por_nome), 'Sistema');
    end if;
  end if;
  return case when v_aviso <> '' then 'aviso|' || v_aviso else 'ok' end;
end $$;
revoke all on function public.pecuaria_entregar(uuid, text, jsonb, timestamptz) from public, anon; grant execute on function public.pecuaria_entregar(uuid, text, jsonb, timestamptz) to authenticated;

-- o Escritório confere: lança como foi feito, ou dispensa com o motivo
create or replace function public.conferir_resolver(p_id uuid, p_lancar boolean, p_nota text default '', p_troca jsonb default '{}') returns void language plpgsql security definer set search_path to '' as $$
declare c public.para_conferir; u public.perfis; v_args jsonb; v_dia date;
begin
  select * into u from public.perfis where id = auth.uid();
  if not coalesce(public.pode_editar(), false) then raise exception 'GUARDADO_ACESSO'; end if;
  select * into c from public.para_conferir where id = p_id and empresa = public.minha_empresa() and resolvido_em is null for update;
  if not found then raise exception 'GUARDADO_SUMIU'; end if;
  if p_lancar then
    v_dia := (c.em at time zone 'America/Sao_Paulo')::date; perform set_config('app.dia', v_dia::text, true);
    v_args := case when c.nome = 'pecuaria_evento' then jsonb_build_object('p', c.args -> 'p' || jsonb_build_object('data', v_dia) || p_troca) else c.args || jsonb_build_object('p_data', v_dia) || p_troca end;
    perform public.lancar_guardado(c.id, c.nome, v_args); perform public.guardado_hora(c.id, c.em);
    update public.ordenhas set por = c.pessoa, por_nome = c.pessoa_nome where id = c.id; update public.animais_eventos set por = c.pessoa, por_nome = c.pessoa_nome where id = c.id; update public.pecuaria_giros set por = c.pessoa, por_nome = c.pessoa_nome where id = c.id;
    update public.tonel_movimentos set por = c.pessoa, por_nome = c.pessoa_nome where id = c.id or id = (select movimento from public.ordenhas where id = c.id);
  elsif btrim(coalesce(p_nota, '')) = '' then raise exception 'GUARDADO_MOTIVO'; end if;
  update public.para_conferir set resolvido_em = now(), resolvido_por = u.nome, resolucao = case when p_lancar then 'lancado' else 'dispensado' end, nota = left(btrim(coalesce(p_nota, '')), 200) where id = p_id;
  perform public.solo_audita('acesso', format('%s o lançamento guardado de %s: %s%s', case when p_lancar then 'Conferiu e lançou' else 'Dispensou' end, c.pessoa_nome, public.guardado_texto(c.empresa, c.nome, c.args), case when p_lancar then '' else '. Motivo: ' || btrim(p_nota) end));
end $$;
revoke all on function public.conferir_resolver(uuid, boolean, text, jsonb) from public, anon; grant execute on function public.conferir_resolver(uuid, boolean, text, jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.tonel_mover(p_id uuid, p_tonel uuid, p_tipo text, p_quilos numeric, p_data date, p_observacao text DEFAULT ''::text, p_colheita uuid DEFAULT NULL::uuid, p_preco numeric DEFAULT NULL::numeric, p_maquina uuid DEFAULT NULL::uuid, p_fornecedor text DEFAULT ''::text, p_nota text DEFAULT ''::text, p_armazem uuid DEFAULT NULL::uuid, p_destino text DEFAULT ''::text, p_curral text DEFAULT NULL::text, p_lote uuid DEFAULT NULL::uuid, p_campo text DEFAULT NULL::text, p_origem text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); t public.toneis; v_nome text; v_frota text := ''; v_destino text := ''; v_cabecas int; v_origem text := '';
begin
  if v_empresa is null or not public.plugin_ativo('toneis') then raise exception 'TONEL_ACESSO'; end if;
  if exists (select 1 from public.tonel_movimentos where id = p_id) then return; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'TONEL_DATA'; end if;
  if p_quilos is null or not (p_quilos > 0) then raise exception 'TONEL_VALOR'; end if;
  select * into t from public.toneis where id = p_tonel and empresa = v_empresa for update;
  -- o operador só mexe no que o Editor liberou, com a data de hoje. Entrada, só de leite e ração, e quem põe o preço é o Editor
  if not coalesce(public.pode_editar(), false) then
    if not found or p_tipo not in ('entrada', 'saida') or not (coalesce(auth.uid() = any(case p_tipo when 'saida' then t.liberados else t.entram end) and (p_tipo = 'saida' or t.tipo in ('leite', 'beneficiamento')), false) or (p_tipo = 'saida' and t.tipo = 'beneficiamento' and p_curral is not null and coalesce(public.pecuaria_lanca(), false))) or p_colheita is not null or not exists (select 1 from public.perfis where id = auth.uid() and public.trabalha(funcao, opera)) then raise exception 'TONEL_ACESSO'; end if;
    p_data := public.pecuaria_hoje(); p_preco := null; p_fornecedor := ''; p_nota := '';
  end if;
  if t.id is null or t.origem <> 'manual' then raise exception 'TONEL_SUMIU'; end if;
  if p_colheita is not null and not exists (select 1 from public.colheitas where id = p_colheita and empresa = v_empresa) then raise exception 'TONEL_ACESSO'; end if;
  if p_tipo = 'entrada' then
    p_maquina := null; p_curral := null; p_lote := null;
    -- de onde veio: colheita e ração de um talhão, e qualquer um de uma empresa cadastrada. O leite da fazenda entra pela ordenha
    if p_colheita is not null then p_armazem := null; select campo into p_campo from public.colheitas where id = p_colheita; end if;
    if p_campo is not null then
      p_armazem := null;
      if t.tipo not in ('colheita', 'beneficiamento') then raise exception 'TONEL_ORIGEM'; end if;
      select 'Talhão ' || (data ->> 'number') into v_origem from public.maps_items where empresa = v_empresa and kind = 'fields' and id = p_campo and (not deleted or p_colheita is not null);
      if v_origem is null then if p_colheita is null then raise exception 'TONEL_ORIGEM'; end if; v_origem := ''; end if;
    elsif p_armazem is not null then
      select a.nome into v_origem from public.armazens a where a.id = p_armazem and a.empresa = v_empresa and a.ativo;
      if not found then raise exception 'TONEL_ORIGEM'; end if;
      if p_fornecedor = '' then p_fornecedor := v_origem; end if;
    else
      v_origem := left(btrim(coalesce(p_origem, '')), 80);
      -- o aplicativo de antes desta versão não mandava a origem: ele grava, e a tela mostra que faltou
      if p_origem is not null and v_origem = '' then raise exception 'TONEL_ORIGEM'; end if;
    end if;
    if (p_preco is null and (t.tipo = 'combustivel' or (t.tipo = 'beneficiamento' and public.plugin_ativo('pecuaria') and public.pode_editar()))) or p_preco <= 0 then raise exception 'TONEL_PRECO'; end if;
  else
    p_preco := null; p_fornecedor := ''; p_nota := ''; p_campo := null;
    if p_maquina is not null then
      select e.nome || case when e.identificacao <> '' then ' (' || e.identificacao || ')' else '' end into v_frota from public.ordens_equipamentos e where e.id = p_maquina and e.empresa = v_empresa and e.classe = 'maquina' and e.ativo;
      if not found then raise exception 'TONEL_FROTA'; end if;
    -- diesel sempre sai para uma frota. Só o Editor lança perda ou acerto, e diz o que foi
    elsif t.tipo = 'combustivel' and (not coalesce(public.pode_editar(), false) or btrim(coalesce(p_observacao, '')) = '') then raise exception 'TONEL_FROTA'; end if;
    if t.tipo in ('leite', 'colheita') then
      if p_armazem is not null then
        select a.nome into v_destino from public.armazens a where a.id = p_armazem and a.empresa = v_empresa and a.ativo;
        if not found then raise exception 'TONEL_ARMAZEM'; end if;
      elsif not coalesce(public.pode_editar(), false) or btrim(coalesce(p_observacao, '')) = '' then raise exception 'TONEL_ARMAZEM'; end if;
    else p_armazem := null; end if;
    if t.tipo <> 'beneficiamento' or not public.plugin_ativo('pecuaria') then p_curral := null; p_lote := null; end if;
    if p_curral is not null then
      v_destino := public.curral_nome(v_empresa, p_curral);
      if v_destino is null then raise exception 'TONEL_DESTINO'; end if;
      if p_lote is not null then
        select left(l.nome || ', ' || v_destino, 80), l.cabecas into v_destino, v_cabecas from public.lotes l where l.id = p_lote and l.empresa = v_empresa and l.curral = p_curral and l.ativo;
        if not found then raise exception 'TONEL_DESTINO'; end if;
      else select coalesce(sum(l.cabecas), 0) into v_cabecas from public.lotes l where l.empresa = v_empresa and l.curral = p_curral and l.ativo; end if;
    elsif t.tipo = 'beneficiamento' then
      v_destino := left(btrim(regexp_replace(coalesce(nullif(p_destino, '(acerto)'), ''), '\s+', ' ', 'g')), 80);
      if v_destino = '' and (not coalesce(public.pode_editar(), false) or btrim(coalesce(p_observacao, '')) = '') then raise exception 'TONEL_DESTINO'; end if;
      -- "curral" e "Curral" são o mesmo lugar
      v_destino := coalesce((select l.nome from public.lugares_da_fazenda() l where lower(l.nome) = lower(v_destino) limit 1), upper(left(v_destino, 1)) || substr(v_destino, 2));
    end if;
  end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, observacao, acerto, colheita, maquina, maquina_nome, armazem, destino, curral, lote, cabecas, fornecedor, nota, campo, origem, por, por_nome) values (p_id, p_tonel, v_empresa, p_tipo, round(p_quilos, 1), p_data, left(btrim(coalesce(p_observacao, '')), 120), case when p_tipo = 'saida' and p_destino = '(acerto)' and coalesce(public.pode_editar(), false) then true end, p_colheita, p_maquina, left(v_frota, 140), p_armazem, left(v_destino, 80), p_curral, p_lote, v_cabecas, left(btrim(coalesce(p_fornecedor, '')), 80), left(btrim(coalesce(p_nota, '')), 40), p_campo, v_origem, auth.uid(), v_nome);
  if p_preco is not null then insert into public.tonel_custos (movimento, empresa, preco) values (p_id, v_empresa, p_preco); end if;
  perform public.tonel_custeia(p_tonel);
  perform public.solo_audita('acesso', format('%s de %s %s %s %s%s', case p_tipo when 'entrada' then 'Entrada' else 'Saída' end, public.os_num(round(p_quilos, 1)), public.tonel_medida(t.tipo), case p_tipo when 'entrada' then 'em' else 'de' end, t.nome || case when v_origem <> '' then ', vindo de ' || v_origem else '' end, case when p_preco is not null then ', a ' || public.reais(p_preco) when v_frota || v_destino <> '' then ', para ' || v_frota || v_destino else '' end));
end $function$;

CREATE OR REPLACE FUNCTION public.tonel_descartar(p_id uuid, p_tonel uuid, p_quilos numeric, p_data date, p_motivo text, p_observacao text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); t public.toneis; u public.perfis; v_office boolean := coalesce(public.pode_editar(), false); v_texto text; v_obs text := left(btrim(coalesce(p_observacao, '')), 120); v_motivo text := left(btrim(coalesce(p_motivo, '')), 60);
begin
  if v_empresa is null or not public.plugin_ativo('toneis') then raise exception 'TONEL_ACESSO'; end if;
  if exists (select 1 from public.tonel_movimentos where id = p_id) then return; end if;
  select * into u from public.perfis where id = auth.uid();
  select * into t from public.toneis where id = p_tonel and empresa = v_empresa for update;
  if not found then raise exception 'TONEL_SUMIU'; end if;
  if not v_office then
    if not coalesce(u.id = any(t.liberados), false) or not public.trabalha(u.funcao, u.opera) then raise exception 'TONEL_ACESSO'; end if;
    p_data := public.pecuaria_hoje();
  end if;
  if t.origem <> 'manual' then raise exception 'TONEL_SUMIU'; end if;
  if p_quilos is null or not (p_quilos > 0) then raise exception 'TONEL_VALOR'; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'TONEL_DATA'; end if;
  if v_motivo = '' or (v_motivo = 'Outro' and v_obs = '') then raise exception 'TONEL_MOTIVO'; end if;
  insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, observacao, motivo, por, por_nome) values (p_id, p_tonel, v_empresa, 'saida', round(p_quilos, 1), p_data, v_obs, v_motivo, u.id, u.nome);
  perform public.tonel_custeia(p_tonel);
  v_texto := format('%s %s de %s: %s%s', case when t.tipo = 'leite' then public.os_num(round(p_quilos / 1.03)) else public.os_num(round(p_quilos, 1)) end, case when t.tipo = 'leite' then 'litros' else public.tonel_medida(t.tipo) end, t.nome, lower(v_motivo), case when v_obs <> '' then ', ' || v_obs else '' end);
  perform public.solo_audita('acesso', 'Descarte de ' || v_texto);
  if not v_office then
    perform public.avisar_editor(v_empresa, 'Descarte em ' || t.nome, format('%s descartou %s.', u.nome, v_texto), u.nome);
    perform public.avisar_adm(v_empresa, 'Descarte em ' || t.nome, format('%s descartou %s.', u.nome, v_texto), 'geral', u.nome);
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.pecuaria_ordenha(p_id uuid, p_curral text, p_lote uuid, p_animal uuid, p_data date, p_turno text, p_litros numeric, p_destino text, p_tonel uuid DEFAULT NULL::uuid, p_separadas boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); v_nome text; v_onde text; v_presas text; t public.toneis; v_mov uuid; v_kg numeric := round(p_litros * 1.03, 1);
begin
  -- quem o Editor liberou para dar entrada no tanque também registra a ordenha dele
  if v_empresa is null or not (coalesce(public.pecuaria_lanca(), false) or (p_destino = 'tanque' and public.plugin_ativo('pecuaria') and exists (select 1 from public.toneis where id = p_tonel and empresa = v_empresa and tipo = 'leite' and auth.uid() = any(entram)))) then raise exception 'PEC_ACESSO'; end if;
  if exists (select 1 from public.ordenhas where id = p_id) then return; end if;
  if not coalesce(public.pode_editar(), false) then p_data := public.pecuaria_hoje(); end if;
  if p_data is null or p_data > public.pecuaria_hoje() then raise exception 'PEC_DATA'; end if;
  if p_litros is null or p_litros <= 0 then raise exception 'PEC_VALOR'; end if;
  v_onde := public.curral_nome(v_empresa, p_curral);
  if v_onde is null then raise exception 'PEC_CURRAL'; end if;
  if p_animal is not null then
    select 'vaca ' || numero into v_onde from public.animais where id = p_animal and empresa = v_empresa and curral = p_curral and situacao = 'ativo' and sexo = 'F';
    if not found then raise exception 'PEC_SUMIU'; end if;
    p_lote := null;
  elsif p_lote is not null then
    select 'lote ' || nome into v_onde from public.lotes where id = p_lote and empresa = v_empresa and curral = p_curral and ativo;
    if not found then raise exception 'PEC_SUMIU'; end if;
  end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  if p_destino = 'tanque' then
    if not public.plugin_ativo('toneis') then raise exception 'PEC_TANQUE'; end if;
    -- uma vaca só: não vai. Várias: quem ordenhou confirma que separou
    select string_agg(x.n, ', ' order by x.n) into v_presas from (select a.numero n from public.animais a where a.empresa = v_empresa and a.curral = p_curral and a.situacao = 'ativo' and a.sexo = 'F' and a.carencia_ate >= p_data and (nullif(current_setting('app.em', true), '') is null or exists (select 1 from public.animais_eventos y where y.empresa = v_empresa and y.tipo in ('medicacao', 'vacina') and y.carencia_ate >= p_data and y.criado_em <= current_setting('app.em')::timestamptz and (y.animal = a.id or y.lote = a.lote))) and (a.id = p_animal or (p_animal is null and (p_lote is null or a.lote = p_lote)))
      union all select 'lote ' || l.nome from public.lotes l where p_animal is null and l.empresa = v_empresa and l.curral = p_curral and l.ativo and l.cabecas > 0 and l.carencia_ate >= p_data and (nullif(current_setting('app.em', true), '') is null or exists (select 1 from public.animais_eventos y where y.empresa = v_empresa and y.tipo in ('medicacao', 'vacina') and y.carencia_ate >= p_data and y.criado_em <= current_setting('app.em')::timestamptz and y.lote = l.id)) and (p_lote is null or l.id = p_lote)) x;
    if v_presas is not null and (p_animal is not null or not coalesce(p_separadas, false)) then raise exception 'PEC_CARENCIA|%', v_presas; end if;
    select * into t from public.toneis where id = p_tonel and empresa = v_empresa and tipo = 'leite' and origem = 'manual' for update;
    if not found then raise exception 'PEC_TANQUE'; end if;
    v_mov := gen_random_uuid();
    insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, origem, curral, lote, por, por_nome) values (v_mov, t.id, v_empresa, 'entrada', v_kg, p_data, left('Ordenha, ' || v_onde, 120), p_curral, p_lote, auth.uid(), v_nome);
  elsif p_destino is null or p_destino not in ('medida', 'descarte') then raise exception 'PEC_VALOR'; end if;
  insert into public.ordenhas (id, empresa, curral, animal, lote, data, turno, litros, destino, movimento, por, por_nome) values (p_id, v_empresa, p_curral, p_animal, p_lote, p_data, p_turno, round(p_litros, 1), p_destino, v_mov, auth.uid(), v_nome);
  perform public.solo_audita('acesso', format('Ordenha de %s litros, %s%s', public.os_num(round(p_litros, 1)), v_onde, case p_destino when 'tanque' then ', para ' || t.nome || case when v_presas is not null then '. Separadas por carência: ' || v_presas else '' end when 'descarte' then ', descartado' else '' end));
end $function$;

CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas', 'contas', 'anotacoes', 'clientes', 'clientes_contatos', 'contratos', 'parcelas', 'atendimentos', 'suporte_tarefas', 'para_conferir'] loop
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
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas', 'contas', 'anotacoes', 'clientes', 'clientes_contatos', 'contratos', 'parcelas', 'atendimentos', 'suporte_tarefas', 'para_conferir'] loop
    -- quem registrou pode já ter saído do sistema
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, case when x ? ''por'' and not exists (select 1 from auth.users w where w.id = (x ->> ''por'')::uuid) then x || ''{"por":null}'' else x end)).* from jsonb_array_elements($1) x on conflict do nothing', t) using c.dados -> t;
    get diagnostics m = row_count; n := n + m;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.dados_do_cliente(p_empresa text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u public.perfis := public.do_suporte();
begin
  if not public.sou_dev() or p_empresa = 'syncronag' then raise exception 'SUPORTE_ACESSO'; end if;
  perform public.copiar_gestao(p_empresa); perform public.suporte_audita(u, 'Baixou todos os dados de ' || public.empresa_nome(p_empresa));
  return jsonb_build_object('empresa', (select to_jsonb(e) - 'observacoes' - 'etapa' - 'etapa_desde' - 'adm_edita' from public.empresas e where codigo = p_empresa), 'mapas', (select coalesce(jsonb_agg(jsonb_build_object('tipo', kind, 'dados', data)), '[]') from public.maps_items where empresa = p_empresa and not deleted), 'locais', (select coalesce(jsonb_agg(jsonb_build_object('tipo', kind, 'dados', data)), '[]') from public.maps_plugin_items where empresa = p_empresa and not deleted), 'gestao', (select dados - array['clientes', 'clientes_contatos', 'contratos', 'parcelas', 'atendimentos', 'suporte_tarefas'] from public.copias_gestao where empresa = p_empresa order by id desc limit 1));
end $function$;
