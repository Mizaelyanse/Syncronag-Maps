-- Diesel em litros; os outros continuam em quilos. Os números já gravados não mudam: foram digitados em litros. Rodar depois de 047.
begin;
create function public.tonel_medida(p_tipo text) returns text language sql immutable set search_path = '' as $$ select case when p_tipo = 'combustivel' then 'litros' else 'kg' end $$;
CREATE OR REPLACE FUNCTION public.tonel_confere(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.toneis; v numeric;
begin
  if current_setting('app.devolve', true) = '1' then return; end if;
  select * into t from public.toneis where id = p_id;
  if not found then return; end if;
  v := case when t.origem = 'manual' then t.entrou - t.saiu else (select i.saldo * case lower(i.unidade) when 'l' then 1 when 'kg' then 1 / 0.84 when 't' then 1000 / 0.84 end from public.estoque_itens i where i.id::text = t.ref and i.empresa = t.empresa) end;
  if t.tipo <> 'combustivel' or t.minimo is null or v is null or (t.origem = 'manual' and t.entrou = 0) or v > t.minimo then
    if t.avisou_em is not null then update public.toneis set avisou_em = null where id = p_id; end if;
  elsif t.avisou_em is null then
    update public.toneis set avisou_em = now() where id = p_id;
    perform public.avisar_adm(t.empresa, 'Diesel baixo: ' || t.nome, format('O %s está com %s litros. O limite é de %s litros. É hora de comprar diesel.', t.nome, public.os_num(round(v)), public.os_num(t.minimo)), 'urgente', null);
  end if;
end $function$;
CREATE OR REPLACE FUNCTION public.tonel_mover(p_id uuid, p_tonel uuid, p_tipo text, p_quilos numeric, p_data date, p_observacao text DEFAULT ''::text, p_colheita uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); t public.toneis; v_nome text;
begin
  if v_empresa is null or not public.plugin_ativo('toneis') then raise exception 'TONEL_ACESSO'; end if;
  if exists (select 1 from public.tonel_movimentos where id = p_id) then return; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'TONEL_DATA'; end if;
  if p_quilos is null or not (p_quilos > 0) then raise exception 'TONEL_VALOR'; end if;
  select * into t from public.toneis where id = p_tonel and empresa = v_empresa for update;
  -- o operador só tira, só do que o Editor liberou, e com a data de hoje
  if not coalesce(public.pode_editar(), false) then
    if not found or p_tipo <> 'saida' or not coalesce(auth.uid() = any(t.liberados), false) or p_colheita is not null or not exists (select 1 from public.perfis where id = auth.uid() and funcao in ('OPERADOR', 'TECNICO')) then raise exception 'TONEL_ACESSO'; end if;
    p_data := (now() at time zone 'America/Sao_Paulo')::date;
  end if;
  if t.id is null or t.origem <> 'manual' then raise exception 'TONEL_SUMIU'; end if;
  if p_colheita is not null and not exists (select 1 from public.colheitas where id = p_colheita and empresa = v_empresa) then raise exception 'TONEL_ACESSO'; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, observacao, colheita, por, por_nome) values (p_id, p_tonel, v_empresa, p_tipo, round(p_quilos, 1), p_data, left(btrim(coalesce(p_observacao, '')), 120), p_colheita, auth.uid(), v_nome);
  perform public.solo_audita('acesso', format('%s de %s %s %s %s', case p_tipo when 'entrada' then 'Entrada' else 'Saída' end, public.os_num(round(p_quilos, 1)), public.tonel_medida(t.tipo), case p_tipo when 'entrada' then 'em' else 'de' end, t.nome));
end $function$;
CREATE OR REPLACE FUNCTION public.tonel_desfazer(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.tonel_movimentos;
begin
  if not coalesce(public.pode_editar() and public.plugin_ativo('toneis'), false) then raise exception 'TONEL_ACESSO'; end if;
  -- o que veio da colheita se desfaz na entrada da colheita
  delete from public.tonel_movimentos where id = p_id and empresa = public.minha_empresa() and colheita is null returning * into m;
  if found then perform public.solo_audita('excluiu', format('%s de %s %s, %s', case m.tipo when 'entrada' then 'Entrada' else 'Saída' end, public.os_num(m.quantidade), public.tonel_medida((select tipo from public.toneis where id = m.tonel)), coalesce((select nome from public.toneis where id = m.tonel), ''))); end if;
end $function$;
CREATE OR REPLACE FUNCTION public.tonel_pedir_exclusao(p_id uuid, p_quer boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.tonel_movimentos; t public.toneis; v_nome text;
begin
  if public.minha_empresa() is null or not public.plugin_ativo('toneis') then raise exception 'TONEL_ACESSO'; end if;
  -- só a própria saída
  select * into m from public.tonel_movimentos where id = p_id and empresa = public.minha_empresa() and por = auth.uid() and tipo = 'saida' for update;
  if not found then raise exception 'TONEL_ACESSO'; end if;
  if not p_quer then update public.tonel_movimentos set exclusao = null where id = p_id; return; end if;
  if m.exclusao is not null and not m.exclusao ? 'recusou' then return; end if;
  select * into t from public.toneis where id = m.tonel;
  select nome into v_nome from public.perfis where id = auth.uid();
  update public.tonel_movimentos set exclusao = jsonb_build_object('nome', v_nome, 'em', now()) where id = p_id;
  perform public.solo_audita('acesso', format('Pediu para excluir a saída de %s %s de %s', public.os_num(m.quantidade), public.tonel_medida(t.tipo), t.nome));
  perform public.avisar_editor(m.empresa, 'Autorizar exclusão de saída', format('%s lançou errado e pediu para excluir a saída de %s %s de %s, do dia %s. Abra Silos e tonéis para autorizar ou recusar.', v_nome, public.os_num(m.quantidade), public.tonel_medida(t.tipo), t.nome, to_char(m.data, 'DD/MM/YYYY')), v_nome);
end $function$;
CREATE OR REPLACE FUNCTION public.tonel_decidir_exclusao(p_id uuid, p_sim boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.tonel_movimentos; v_tonel text; v_nome text;
begin
  if public.minha_empresa() is null or not coalesce(public.pode_editar() and public.plugin_ativo('toneis'), false) then raise exception 'TONEL_ACESSO'; end if;
  select * into m from public.tonel_movimentos where id = p_id and empresa = public.minha_empresa() for update;
  if not found or m.exclusao is null or m.exclusao ? 'recusou' then return; end if;
  select nome into v_tonel from public.toneis where id = m.tonel;
  select nome into v_nome from public.perfis where id = auth.uid();
  perform public.solo_audita('acesso', format('%s a exclusão da saída de %s %s de %s, pedida por %s', case when p_sim then 'Autorizou' else 'Recusou' end, public.os_num(m.quantidade), public.tonel_medida((select tipo from public.toneis where id = m.tonel)), v_tonel, m.exclusao ->> 'nome'));
  -- apagar devolve a quantidade ao tonel
  if p_sim then delete from public.tonel_movimentos where id = p_id; else update public.tonel_movimentos set exclusao = exclusao || jsonb_build_object('recusou', v_nome) where id = p_id; end if;
end $function$;
revoke execute on function public.tonel_medida(text) from public, anon, authenticated;
commit;
