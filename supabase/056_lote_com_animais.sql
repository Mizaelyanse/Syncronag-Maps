-- Pecuária: o lote nasce com os animais dele, e o que se desfaz volta ao que era. Rodar depois de 055.
begin;
-- quem estava no lote quando o registro foi feito. Na dúvida do mesmo dia, conta: carência é para sobrar, não para faltar
create or replace function public.pecuaria_vale(p_animal uuid, e public.animais_eventos) returns boolean language sql stable security definer set search_path to '' as $$
  select e.animal = p_animal or (e.lote is not null and exists (select 1 from public.animais_passagens p, (select greatest(e.data, (e.criado_em at time zone 'America/Sao_Paulo')::date) dia) d where p.animal = p_animal and p.lote = e.lote and p.desde <= d.dia and (p.ate is null or p.ate >= d.dia)))
$$;
create or replace function public.pecuaria_carencia(p_animal uuid) returns void language sql security definer set search_path to '' as $$
  update public.animais a set (carencia_ate, carne_ate) = (select max(e.carencia_ate), max(e.carne_ate) from public.animais_eventos e where e.empresa = a.empresa and (e.carencia_ate is not null or e.carne_ate is not null) and public.pecuaria_vale(a.id, e)) where a.id = p_animal
$$;
-- saúde ou prenhez pelo último registro que sobrou
create or replace function public.pecuaria_estado(p_animal uuid, p_saude boolean) returns void language plpgsql security definer set search_path to '' as $$
declare a public.animais; t text; k text;
begin
  select * into a from public.animais where id = p_animal;
  if not found then return; end if;
  select e.texto, e.tipo into t, k from public.animais_eventos e where e.empresa = a.empresa and e.tipo = any(case when p_saude then array['saude'] else array['prenhez', 'parto'] end) and public.pecuaria_vale(a.id, e) order by e.data desc, e.criado_em desc limit 1;
  if p_saude then update public.animais set saude = case when t like 'Em tratamento%' then 'tratamento' when t like 'Em observação%' then 'observacao' else 'saudavel' end where id = a.id;
  else update public.animais set prenhe = coalesce(k = 'prenhez' and t like 'Prenhe%', false), parto_previsto = case when k = 'prenhez' and t like 'Prenhe%' then to_date(substring(t from 'parto previsto para (\d\d/\d\d/\d{4})'), 'DD/MM/YYYY') end where id = a.id; end if;
end $$;
revoke all on function public.pecuaria_vale(uuid, public.animais_eventos), public.pecuaria_estado(uuid, boolean) from public, anon, authenticated;
-- a ficha do animal: os registros dele e os dos lotes em que ele estava na época
create or replace function public.pecuaria_historia(p_animal uuid) returns setof public.animais_eventos language sql stable security definer set search_path to '' as $$
  select e.* from public.animais_eventos e where e.empresa = public.minha_empresa() and public.pecuaria_ve() and public.pecuaria_vale(p_animal, e)
$$;
revoke all on function public.pecuaria_historia(uuid) from public, anon;
grant execute on function public.pecuaria_historia(uuid) to authenticated;
-- cria ou corrige o lote e diz quem está nele, tudo ou nada. Sem a lista, só o cadastro muda
create or replace function public.pecuaria_lote(p_id uuid, p jsonb, p_animais uuid[] default null) returns void language plpgsql security definer set search_path to '' as $$
declare v_empresa text := public.minha_empresa(); l public.lotes; v_novo boolean; v_curral text := p ->> 'curral'; v_especie text := p ->> 'especie'; v_cab int := coalesce((p ->> 'cabecas')::int, 0); v_sai int := 0; v_entra int := 0;
begin
  if v_empresa is null or not coalesce(public.pecuaria_cuida(), false) then raise exception 'PEC_ACESSO'; end if;
  select * into l from public.lotes where id = p_id for update;
  v_novo := not found;
  if not v_novo and l.empresa <> v_empresa then raise exception 'PEC_ACESSO'; end if;
  if not v_novo and not l.ativo then raise exception 'PEC_SUMIU'; end if;
  if v_novo and v_cab < 1 and coalesce(cardinality(p_animais), 0) = 0 then raise exception 'PEC_VAZIO'; end if;
  if p_animais is not null and exists (select 1 from unnest(p_animais) x where not exists (select 1 from public.animais a where a.id = x and a.empresa = v_empresa and a.situacao = 'ativo' and (a.curral = v_curral or a.lote = p_id))) then raise exception 'PEC_SUMIU'; end if;
  if v_especie is distinct from 'outro' and exists (select 1 from public.animais a where a.situacao = 'ativo' and a.especie is distinct from v_especie and case when p_animais is null then a.lote = p_id else a.id = any(p_animais) end) then raise exception 'PEC_ESPECIE'; end if;
  -- quem sai fica onde está
  if p_animais is not null and not v_novo then
    perform set_config('app.pecuaria', '1', true);
    update public.animais set lote = null, area = coalesce(area, l.area) where lote = p_id and situacao = 'ativo' and not id = any(p_animais);
    get diagnostics v_sai = row_count;
    perform set_config('app.pecuaria', '', true);
  end if;
  if v_novo then insert into public.lotes (id, empresa, nome, especie, cabecas, curral, area) values (p_id, v_empresa, p ->> 'nome', v_especie, v_cab, v_curral, p ->> 'area');
  else update public.lotes set nome = p ->> 'nome', especie = v_especie, cabecas = v_cab, curral = v_curral, area = p ->> 'area' where id = p_id; end if;
  if p_animais is not null then
    perform set_config('app.pecuaria', '1', true);
    update public.animais set lote = p_id, area = case when p ->> 'area' is null then area end where id = any(p_animais) and empresa = v_empresa and lote is distinct from p_id;
    get diagnostics v_entra = row_count;
    perform set_config('app.pecuaria', '', true);
  end if;
  if v_entra + v_sai > 0 then perform public.solo_audita('alterou', format('Lote %s: %s', btrim(p ->> 'nome'), concat_ws(', ', case when v_entra > 0 then v_entra || case when v_entra = 1 then ' animal entrou' else ' animais entraram' end end, case when v_sai > 0 then v_sai || case when v_sai = 1 then ' saiu' else ' saíram' end end))); end if;
end $$;
revoke all on function public.pecuaria_lote(uuid, jsonb, uuid[]) from public, anon;
grant execute on function public.pecuaria_lote(uuid, jsonb, uuid[]) to authenticated;
CREATE OR REPLACE FUNCTION public.pecuaria_evento(p_id uuid, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); v_ed boolean := coalesce(public.pecuaria_cuida(), false); a public.animais; l public.lotes; i public.estoque_itens;
  v_tipo text := p ->> 'tipo'; v_data date := (p ->> 'data')::date; v_q numeric := round((p ->> 'quantidade')::numeric, 3); v_texto text := left(btrim(coalesce(p ->> 'texto', '')), 1000);
  v_leite date; v_carne date; v_nome text; v_alvo text; v_curral text; v_valor numeric; v_unidade text := ''; v_venda numeric := round((p ->> 'venda')::numeric, 2); v_proxima date := (p ->> 'proxima')::date; v_saude text := p ->> 'saude'; v_antes numeric;
begin
  if v_empresa is null or not coalesce(public.pecuaria_lanca(), false) then raise exception 'PEC_ACESSO'; end if;
  if exists (select 1 from public.animais_eventos where id = p_id) then return; end if;
  -- operador lança o dia a dia, com a data de hoje. Receita, prenhez, parto e baixa são do Editor
  if not v_ed then
    if v_tipo not in ('peso', 'saude', 'vacina', 'medicacao', 'nota') then raise exception 'PEC_ACESSO'; end if;
    v_data := public.pecuaria_hoje();
  end if;
  if v_data is null or v_data > public.pecuaria_hoje() then raise exception 'PEC_DATA'; end if;
  if p ->> 'animal' is not null then
    select * into a from public.animais where id = (p ->> 'animal')::uuid and empresa = v_empresa and situacao = 'ativo' for update;
    if not found then raise exception 'PEC_SUMIU'; end if;
    v_curral := a.curral; v_alvo := 'animal ' || a.numero;
  else
    select * into l from public.lotes where id = (p ->> 'lote')::uuid and empresa = v_empresa and ativo for update;
    if not found then raise exception 'PEC_SUMIU'; end if;
    if v_tipo in ('peso', 'prenhez', 'parto') then raise exception 'PEC_VALOR'; end if;
    v_curral := l.curral; v_alvo := 'lote ' || l.nome;
    -- sem ninguém dentro não há quem medicar
    if v_tipo <> 'nota' and l.cabecas = 0 and not exists (select 1 from public.animais where lote = l.id and situacao = 'ativo') then raise exception 'PEC_VAZIO'; end if;
  end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  perform set_config('app.pecuaria', '1', true);
  if v_tipo in ('medicacao', 'vacina') then
    if p ->> 'item' is not null then
      if not public.plugin_ativo('ordens') then raise exception 'PEC_ESTOQUE'; end if;
      if v_q is null or v_q <= 0 then raise exception 'PEC_VALOR'; end if;
      select * into i from public.estoque_itens where id = (p ->> 'item')::uuid and empresa = v_empresa and categoria = 'Medicação' and ativo for update;
      if not found then raise exception 'PEC_ESTOQUE'; end if;
      if i.saldo < v_q then raise exception 'ESTOQUE_FALTA|%|%|%', i.nome, trim_scale(i.saldo), i.unidade; end if;
      update public.estoque_itens set saldo = saldo - v_q where id = i.id;
      insert into public.estoque_movimentos (empresa, item, tipo, quantidade, valor, data, observacao, por_nome, evento) values (v_empresa, i.id, 'saida', -v_q, i.custo, v_data, left('Pecuária, ' || v_alvo, 200), v_nome, p_id);
      v_valor := round(v_q * i.custo, 2); v_unidade := i.unidade; v_texto := i.nome || case when v_texto <> '' then '. ' || v_texto else '' end;
    elsif v_texto = '' then raise exception 'PEC_TEXTO'; end if;
    if (p ->> 'carencia')::int > 0 then v_leite := v_data + least((p ->> 'carencia')::int, 400); end if;
    if (p ->> 'carne')::int > 0 then v_carne := v_data + least((p ->> 'carne')::int, 400); end if;
    if v_proxima <= v_data then raise exception 'PEC_DATA'; end if;
    update public.animais set carencia_ate = greatest(carencia_ate, v_leite), carne_ate = greatest(carne_ate, v_carne) where (id = a.id or lote = l.id) and situacao = 'ativo';
    update public.lotes set carencia_ate = greatest(carencia_ate, v_leite), carne_ate = greatest(carne_ate, v_carne) where id = l.id;
  elsif v_tipo = 'peso' then
    if v_q is null or v_q <= 0 or v_q > 5000 then raise exception 'PEC_VALOR'; end if;
    v_unidade := 'kg';
    if not exists (select 1 from public.animais_eventos where animal = a.id and tipo = 'peso' and data > v_data) then update public.animais set peso = v_q where id = a.id; end if;
  elsif v_tipo = 'saude' then
    if v_saude is null or v_saude not in ('saudavel', 'observacao', 'tratamento') then raise exception 'PEC_VALOR'; end if;
    update public.animais set saude = v_saude where (id = a.id or lote = l.id) and situacao = 'ativo';
    v_texto := case v_saude when 'saudavel' then 'Saudável' when 'observacao' then 'Em observação' else 'Em tratamento' end || case when v_texto <> '' then '. ' || v_texto else '' end;
    if not v_ed and v_saude <> 'saudavel' then perform public.avisar_editor(v_empresa, 'Pecuária: atenção com o ' || v_alvo, format('%s marcou o %s, em %s. %s', v_nome, v_alvo, coalesce(public.curral_nome(v_empresa, v_curral), 'curral'), v_texto), v_nome); end if;
  elsif v_tipo = 'receita' then
    if v_texto = '' or btrim(coalesce(p ->> 'veterinario', '')) = '' then raise exception 'PEC_RECEITA'; end if;
  elsif v_tipo = 'prenhez' then
    if a.sexo <> 'F' then raise exception 'PEC_VALOR'; end if;
    update public.animais set prenhe = coalesce((p ->> 'prenhe')::boolean, true), parto_previsto = case when coalesce((p ->> 'prenhe')::boolean, true) then v_proxima end where id = a.id;
    v_texto := case when coalesce((p ->> 'prenhe')::boolean, true) then 'Prenhe' || coalesce(', parto previsto para ' || to_char(v_proxima, 'DD/MM/YYYY'), '') else 'Não está prenhe' end || case when v_texto <> '' then '. ' || v_texto else '' end;
    v_proxima := null;
  elsif v_tipo = 'parto' then
    if a.sexo <> 'F' then raise exception 'PEC_VALOR'; end if;
    update public.animais set prenhe = false, parto_previsto = null, leite = leite or especie in ('bovino', 'bufalo', 'caprino') where id = a.id;
  elsif v_tipo = 'baixa' then
    if coalesce(p ->> 'motivo', '') not in ('vendido', 'morto', 'transferido', 'outro') or v_venda < 0 then raise exception 'PEC_VALOR'; end if;
    if a.id is not null then update public.animais set situacao = p ->> 'motivo', baixa_em = v_data where id = a.id; v_q := 1;
    else
      if v_q is null or v_q < 1 or v_q <> trunc(v_q) or v_q > l.cabecas then raise exception 'PEC_CABECAS|%', l.cabecas; end if;
      update public.lotes set cabecas = cabecas - v_q::int where id = l.id;
    end if;
    v_unidade := 'cabeça'; if p ->> 'motivo' <> 'vendido' then v_venda := null; end if;
    v_texto := case p ->> 'motivo' when 'vendido' then 'Venda' when 'morto' then 'Morte' when 'transferido' then 'Transferência' else 'Baixa' end || case when v_texto <> '' then '. ' || v_texto else '' end;
  elsif v_tipo = 'nota' then if v_texto = '' then raise exception 'PEC_TEXTO'; end if;
  else raise exception 'PEC_VALOR'; end if;
  insert into public.animais_eventos (id, empresa, curral, animal, lote, tipo, data, texto, quantidade, unidade, item, cabecas, carencia_ate, carne_ate, proxima, veterinario, crmv, ate, por, por_nome)
  values (p_id, v_empresa, v_curral, a.id, l.id, v_tipo, v_data, left(v_texto, 1000), v_q, v_unidade, i.id, coalesce(l.cabecas, 0), v_leite, v_carne, case when v_tipo in ('vacina', 'medicacao') then v_proxima end, left(btrim(coalesce(p ->> 'veterinario', '')), 80), left(btrim(coalesce(p ->> 'crmv', '')), 30), case when v_tipo = 'receita' then (p ->> 'ate')::date end, auth.uid(), v_nome);
  if v_valor is not null or v_venda is not null then insert into public.pecuaria_custos (evento, empresa, valor, venda) values (p_id, v_empresa, v_valor, v_venda); end if;
  perform set_config('app.pecuaria', '', true);
  perform public.solo_audita('acesso', format('%s, %s: %s', case v_tipo when 'peso' then 'Pesagem' when 'saude' then 'Saúde' when 'vacina' then 'Vacina' when 'medicacao' then 'Medicação' when 'receita' then 'Receita' when 'prenhez' then 'Prenhez' when 'parto' then 'Parto' when 'baixa' then 'Baixa' else 'Anotação' end, v_alvo, case when v_tipo = 'peso' then public.os_num(v_q) || ' kg' else v_texto end));
end $function$;
CREATE OR REPLACE FUNCTION public.pecuaria_desfazer(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.animais_eventos; m record; r record; v_alvo text;
begin
  if public.minha_empresa() is null or not coalesce(public.pecuaria_cuida(), false) then raise exception 'PEC_ACESSO'; end if;
  select * into e from public.animais_eventos where id = p_id and empresa = public.minha_empresa() for update;
  if not found then return; end if;
  v_alvo := coalesce((select 'animal ' || numero from public.animais where id = e.animal), (select 'lote ' || nome from public.lotes where id = e.lote));
  perform set_config('app.pecuaria', '1', true);
  -- o remédio volta para o estoque
  for m in delete from public.estoque_movimentos where evento = p_id returning item, quantidade, valor loop perform public.estoque_soma(m.item, -m.quantidade, m.valor); end loop;
  if e.tipo = 'baixa' then
    if e.animal is not null then update public.animais a set situacao = 'ativo', baixa_em = null, lote = (select l.id from public.lotes l where l.id = a.lote and l.ativo and l.curral = a.curral) where a.id = e.animal; else update public.lotes set cabecas = cabecas + e.quantidade::int where id = e.lote; end if;
  end if;
  delete from public.animais_eventos where id = p_id;
  if e.carencia_ate is not null or e.carne_ate is not null then
    if e.animal is not null then perform public.pecuaria_carencia(e.animal);
    else
      for r in select distinct animal from public.animais_passagens where lote = e.lote loop perform public.pecuaria_carencia(r.animal); end loop;
      update public.lotes set (carencia_ate, carne_ate) = (select max(x.carencia_ate), max(x.carne_ate) from public.animais_eventos x where x.lote = e.lote) where id = e.lote;
    end if;
  end if;
  -- volta ao que era antes do registro apagado
  if e.tipo in ('saude', 'prenhez', 'parto') then
    for r in select e.animal animal where e.animal is not null union select animal from public.animais_passagens where lote = e.lote loop perform public.pecuaria_estado(r.animal, e.tipo = 'saude'); end loop;
  end if;
  if e.tipo = 'peso' then update public.animais set peso = (select quantidade from public.animais_eventos where animal = e.animal and tipo = 'peso' order by data desc, criado_em desc limit 1) where id = e.animal; end if;
  perform set_config('app.pecuaria', '', true);
  perform public.solo_audita('excluiu', format('Registro do %s, de %s: %s', v_alvo, to_char(e.data, 'DD/MM/YYYY'), coalesce(nullif(e.texto, ''), e.tipo)));
end $function$;
CREATE OR REPLACE FUNCTION public.animais_registro()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_curral text; v_que text;
begin
  if auth.uid() is null or current_setting('app.pecuaria', true) = '1' then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if exists (select 1 from public.animais_eventos where animal = old.id) or exists (select 1 from public.ordenhas where animal = old.id) then raise exception 'PEC_HISTORICO'; end if;
    perform public.solo_audita('excluiu', 'Animal ' || old.numero); return old;
  end if;
  new.numero := btrim(new.numero); new.nome := btrim(new.nome); new.raca := btrim(new.raca);
  if new.nascimento > current_date + 1 then raise exception 'PEC_DATA'; end if;
  if new.mae is not null and (new.mae = new.id or not exists (select 1 from public.animais where id = new.mae and empresa = new.empresa and sexo = 'F')) then raise exception 'PEC_MAE'; end if;
  if tg_op = 'INSERT' or (new.curral, new.lote) is distinct from (old.curral, old.lote) then
    v_curral := public.curral_nome(new.empresa, new.curral);
    if v_curral is null then raise exception 'PEC_CURRAL'; end if;
    if new.lote is not null and not exists (select 1 from public.lotes where id = new.lote and empresa = new.empresa and curral = new.curral and ativo) then raise exception 'PEC_LOTE'; end if;
  end if;
  if new.lote is not null and (tg_op = 'INSERT' or (new.lote, new.especie) is distinct from (old.lote, old.especie)) and not exists (select 1 from public.lotes where id = new.lote and especie in (new.especie, 'outro')) then raise exception 'PEC_ESPECIE'; end if;
  if new.sexo = 'M' then new.leite := false; new.prenhe := false; new.parto_previsto := null; end if;
  -- quem entra em um lote vai para onde o lote está; depois, o giro pode mudar o lugar
  if new.lote is not null and (tg_op = 'INSERT' or new.lote is distinct from old.lote) and exists (select 1 from public.lotes where id = new.lote and area is not null) then new.area := null; end if;
  if tg_op = 'INSERT' then
    if (select count(*) from public.animais where empresa = new.empresa) >= 20000 then raise exception 'PEC_LIMITE'; end if;
    perform public.solo_audita('criou', format('Animal %s, %s', new.numero, v_curral));
  elsif new is distinct from old then
    v_que := case when new.numero <> old.numero then ', agora ' || new.numero when new.curral <> old.curral then ', foi para ' || v_curral when new.lote is distinct from old.lote then coalesce(', foi para o lote ' || (select nome from public.lotes where id = new.lote), ', saiu do lote') else '' end;
    perform public.solo_audita('alterou', 'Animal ' || old.numero || v_que);
  end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.pecuaria_avisar()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record; v_hoje date := public.pecuaria_hoje();
begin
  for r in select e.id, e.empresa, e.proxima, e.texto, coalesce('animal ' || a.numero, 'lote ' || l.nome) alvo from public.animais_eventos e join public.plugins g on g.empresa = e.empresa and g.plugin = 'pecuaria' and g.status = 'ativo' left join public.animais a on a.id = e.animal left join public.lotes l on l.id = e.lote
    where e.proxima between v_hoje and v_hoje + 3 and e.avisou_em is null and coalesce(a.situacao = 'ativo', l.ativo and (l.cabecas > 0 or exists (select 1 from public.animais x where x.lote = l.id and x.situacao = 'ativo'))) loop
    perform public.avisar_editor(r.empresa, 'Próxima dose: ' || r.alvo, format('O %s tem dose marcada para %s: %s.', r.alvo, to_char(r.proxima, 'DD/MM/YYYY'), r.texto), 'Sistema');
    update public.animais_eventos set avisou_em = now() where id = r.id;
  end loop;
  for r in select a.id, a.empresa, a.numero, a.parto_previsto from public.animais a join public.plugins g on g.empresa = a.empresa and g.plugin = 'pecuaria' and g.status = 'ativo' where a.situacao = 'ativo' and a.prenhe and a.parto_previsto between v_hoje and v_hoje + 7 and a.parto_avisado is distinct from a.parto_previsto loop
    perform public.avisar_editor(r.empresa, 'Parto previsto: animal ' || r.numero, format('O parto do animal %s está previsto para %s.', r.numero, to_char(r.parto_previsto, 'DD/MM/YYYY')), 'Sistema');
    update public.animais set parto_avisado = parto_previsto where id = r.id;
  end loop;
end $function$;
CREATE OR REPLACE FUNCTION public.pecuaria_destinos()
 RETURNS TABLE(curral text, lote uuid, nome text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select x.curral, x.lote, x.nome from (select l.curral, l.id lote, l.nome || ', ' || (f.data ->> 'name') nome from public.lotes l join public.maps_items f on f.empresa = l.empresa and f.kind = 'farms' and f.id = l.curral and not f.deleted where l.empresa = public.minha_empresa() and l.ativo and (l.cabecas > 0 or exists (select 1 from public.animais a where a.lote = l.id and a.situacao = 'ativo'))
    union all select f.id, null, f.data ->> 'name' from public.maps_items f where f.empresa = public.minha_empresa() and f.kind = 'farms' and not f.deleted and f.data ->> 'tipo' = 'curral') x
  where public.plugin_ativo('pecuaria') and (public.usa_toneis() or public.pecuaria_ve()) order by x.nome
$function$;
CREATE OR REPLACE FUNCTION public.animais_anda()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_hoje date := public.pecuaria_hoje(); v_fim date;
begin
  if current_setting('app.devolve', true) = '1' then return null; end if;
  if tg_op = 'UPDATE' and (new.curral, new.lote, new.situacao) is not distinct from (old.curral, old.lote, old.situacao) then return null; end if;
  if tg_op = 'UPDATE' then
    v_fim := case when new.situacao <> 'ativo' then coalesce(new.baixa_em, v_hoje) else v_hoje end;
    -- entrou e saiu no mesmo dia: fica guardado, porque o remédio do lote vale para ele. No custo não conta
    delete from public.animais_passagens where animal = new.id and ate is null and desde > v_fim;
    update public.animais_passagens set ate = v_fim where animal = new.id and ate is null;
  end if;
  if new.situacao = 'ativo' then insert into public.animais_passagens (empresa, animal, curral, lote, desde) values (new.empresa, new.id, new.curral, new.lote, v_hoje); end if;
  return null;
end $function$;
commit;
