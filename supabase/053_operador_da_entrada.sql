-- Operador autorizado pelo Editor dá entrada em leite e ração: a ordenha e a silagem própria. Rodar depois de 052.
begin;
alter table public.toneis add column entram uuid[];
grant insert (entram), update (entram) on public.toneis to authenticated;
alter policy "operador ve o tonel liberado" on public.toneis using (empresa = (select public.minha_empresa()) and ((select auth.uid()) = any (liberados) or (select auth.uid()) = any (entram)) and (select public.plugin_ativo('toneis')));
CREATE OR REPLACE FUNCTION public.usa_toneis()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.plugin_ativo('toneis') and (coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) or exists (select 1 from public.toneis where empresa = public.minha_empresa() and (select auth.uid()) in (select unnest(liberados || entram))))
$function$;
CREATE OR REPLACE FUNCTION public.toneis_registro()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if not old.oculto then perform public.solo_audita('excluiu', 'Silo ou tonel ' || old.nome); end if;
    return old;
  end if;
  new.nome := btrim(new.nome); new.mudou_em := now();
  if new.tipo not in ('combustivel', 'beneficiamento') then new.minimo := null; end if;
  if new.origem <> 'manual' then new.liberados := null; end if;
  if new.origem <> 'manual' or new.tipo not in ('leite', 'beneficiamento') then new.entram := null; end if;
  -- só operador desta empresa
  if tg_op = 'INSERT' or new.liberados is distinct from old.liberados then select array_agg(p.id order by p.nome) into new.liberados from public.perfis p where p.id = any(new.liberados) and p.empresa = public.minha_empresa() and p.funcao in ('OPERADOR', 'TECNICO'); end if;
  if tg_op = 'INSERT' or new.entram is distinct from old.entram then select array_agg(p.id order by p.nome) into new.entram from public.perfis p where p.id = any(new.entram) and p.empresa = public.minha_empresa() and p.funcao in ('OPERADOR', 'TECNICO'); end if;
  if tg_op = 'INSERT' then
    new.empresa := public.minha_empresa();
    if (select count(*) from public.toneis where empresa = new.empresa and not oculto) >= 24 and not new.oculto then raise exception 'TONEL_LIMITE'; end if;
    perform public.solo_audita(case when new.oculto then 'excluiu' else 'criou' end, 'Silo ou tonel ' || new.nome);
  elsif new.nome <> old.nome then perform public.solo_audita('alterou', format('Silo ou tonel %s, agora %s', old.nome, new.nome));
  elsif (new.quantidade, new.capacidade, new.tipo, new.origem, new.ref, new.minimo, new.centro) is distinct from (old.quantidade, old.capacidade, old.tipo, old.origem, old.ref, old.minimo, old.centro) then perform public.solo_audita('alterou', 'Silo ou tonel ' || new.nome);
  end if;
  if new.liberados is distinct from (case when tg_op = 'UPDATE' then old.liberados end) then perform public.solo_audita('acesso', format('Saída de %s liberada para %s', new.nome, coalesce((select string_agg(p.nome, ', ' order by p.nome) from public.perfis p where p.id = any(new.liberados)), 'ninguém'))); end if;
  if new.entram is distinct from (case when tg_op = 'UPDATE' then old.entram end) then perform public.solo_audita('acesso', format('Entrada de %s liberada para %s', new.nome, coalesce((select string_agg(p.nome, ', ' order by p.nome) from public.perfis p where p.id = any(new.entram)), 'ninguém'))); end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.tonel_mover(p_id uuid, p_tonel uuid, p_tipo text, p_quilos numeric, p_data date, p_observacao text DEFAULT ''::text, p_colheita uuid DEFAULT NULL::uuid, p_preco numeric DEFAULT NULL::numeric, p_maquina uuid DEFAULT NULL::uuid, p_fornecedor text DEFAULT ''::text, p_nota text DEFAULT ''::text, p_armazem uuid DEFAULT NULL::uuid, p_destino text DEFAULT ''::text, p_curral text DEFAULT NULL::text, p_lote uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); t public.toneis; v_nome text; v_frota text := ''; v_destino text := ''; v_cabecas int;
begin
  if v_empresa is null or not public.plugin_ativo('toneis') then raise exception 'TONEL_ACESSO'; end if;
  if exists (select 1 from public.tonel_movimentos where id = p_id) then return; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'TONEL_DATA'; end if;
  if p_quilos is null or not (p_quilos > 0) then raise exception 'TONEL_VALOR'; end if;
  select * into t from public.toneis where id = p_tonel and empresa = v_empresa for update;
  -- o operador só mexe no que o Editor liberou, com a data de hoje. Entrada, só de leite e ração, e quem põe o preço é o Editor
  if not coalesce(public.pode_editar(), false) then
    if not found or p_tipo not in ('entrada', 'saida') or not (coalesce(auth.uid() = any(case p_tipo when 'saida' then t.liberados else t.entram end) and (p_tipo = 'saida' or t.tipo in ('leite', 'beneficiamento')), false) or (p_tipo = 'saida' and t.tipo = 'beneficiamento' and p_curral is not null and coalesce(public.pecuaria_lanca(), false))) or p_colheita is not null or not exists (select 1 from public.perfis where id = auth.uid() and funcao in ('OPERADOR', 'TECNICO')) then raise exception 'TONEL_ACESSO'; end if;
    p_data := (now() at time zone 'America/Sao_Paulo')::date; p_preco := null; p_fornecedor := ''; p_nota := '';
  end if;
  if t.id is null or t.origem <> 'manual' then raise exception 'TONEL_SUMIU'; end if;
  if p_colheita is not null and not exists (select 1 from public.colheitas where id = p_colheita and empresa = v_empresa) then raise exception 'TONEL_ACESSO'; end if;
  if p_tipo = 'entrada' then
    p_maquina := null; p_armazem := null; p_curral := null; p_lote := null;
    if (p_preco is null and (t.tipo = 'combustivel' or (t.tipo = 'beneficiamento' and public.plugin_ativo('pecuaria') and public.pode_editar()))) or p_preco <= 0 then raise exception 'TONEL_PRECO'; end if;
  else
    p_preco := null; p_fornecedor := ''; p_nota := '';
    if p_maquina is not null then
      select e.nome || case when e.identificacao <> '' then ' (' || e.identificacao || ')' else '' end into v_frota from public.ordens_equipamentos e where e.id = p_maquina and e.empresa = v_empresa and e.classe = 'maquina' and e.ativo;
      if not found then raise exception 'TONEL_FROTA'; end if;
    -- diesel sempre sai para uma frota. Só o Editor lança perda ou acerto, e diz o que foi
    elsif t.tipo = 'combustivel' and public.plugin_ativo('ordens') and (not coalesce(public.pode_editar(), false) or btrim(coalesce(p_observacao, '')) = '') then raise exception 'TONEL_FROTA'; end if;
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
      v_destino := left(btrim(regexp_replace(coalesce(p_destino, ''), '\s+', ' ', 'g')), 80);
      if v_destino = '' and (not coalesce(public.pode_editar(), false) or btrim(coalesce(p_observacao, '')) = '') then raise exception 'TONEL_DESTINO'; end if;
      -- "curral" e "Curral" são o mesmo lugar
      v_destino := coalesce((select l.nome from public.lugares_da_fazenda() l where lower(l.nome) = lower(v_destino) limit 1), upper(left(v_destino, 1)) || substr(v_destino, 2));
    end if;
  end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, observacao, colheita, maquina, maquina_nome, armazem, destino, curral, lote, cabecas, fornecedor, nota, por, por_nome) values (p_id, p_tonel, v_empresa, p_tipo, round(p_quilos, 1), p_data, left(btrim(coalesce(p_observacao, '')), 120), p_colheita, p_maquina, left(v_frota, 140), p_armazem, left(v_destino, 80), p_curral, p_lote, v_cabecas, left(btrim(coalesce(p_fornecedor, '')), 80), left(btrim(coalesce(p_nota, '')), 40), auth.uid(), v_nome);
  if p_preco is not null then insert into public.tonel_custos (movimento, empresa, preco) values (p_id, v_empresa, p_preco); end if;
  perform public.tonel_custeia(p_tonel);
  perform public.solo_audita('acesso', format('%s de %s %s %s %s%s', case p_tipo when 'entrada' then 'Entrada' else 'Saída' end, public.os_num(round(p_quilos, 1)), public.tonel_medida(t.tipo), case p_tipo when 'entrada' then 'em' else 'de' end, t.nome, case when p_preco is not null then ', a ' || public.reais(p_preco) when v_frota || v_destino <> '' then ', para ' || v_frota || v_destino else '' end));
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
  -- só o que a própria pessoa lançou. A da ordenha se desfaz na Pecuária
  select * into m from public.tonel_movimentos where id = p_id and empresa = public.minha_empresa() and por = auth.uid() and not exists (select 1 from public.ordenhas o where o.movimento = p_id) for update;
  if not found then raise exception 'TONEL_ACESSO'; end if;
  if not p_quer then update public.tonel_movimentos set exclusao = null where id = p_id; return; end if;
  if m.exclusao is not null and not m.exclusao ? 'recusou' then return; end if;
  select * into t from public.toneis where id = m.tonel;
  select nome into v_nome from public.perfis where id = auth.uid();
  update public.tonel_movimentos set exclusao = jsonb_build_object('nome', v_nome, 'em', now()) where id = p_id;
  perform public.solo_audita('acesso', format('Pediu para excluir a %s de %s %s de %s', case m.tipo when 'entrada' then 'entrada' else 'saída' end, public.os_num(m.quantidade), public.tonel_medida(t.tipo), t.nome));
  perform public.avisar_editor(m.empresa, case m.tipo when 'entrada' then 'Autorizar exclusão de entrada' else 'Autorizar exclusão de saída' end, format('%s lançou errado e pediu para excluir a %s de %s %s de %s, do dia %s. Abra Silos e tonéis para autorizar ou recusar.', v_nome, case m.tipo when 'entrada' then 'entrada' else 'saída' end, public.os_num(m.quantidade), public.tonel_medida(t.tipo), t.nome, to_char(m.data, 'DD/MM/YYYY')), v_nome);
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
  perform public.solo_audita('acesso', format('%s a exclusão da %s de %s %s de %s, pedida por %s', case when p_sim then 'Autorizou' else 'Recusou' end, case m.tipo when 'entrada' then 'entrada' else 'saída' end, public.os_num(m.quantidade), public.tonel_medida((select tipo from public.toneis where id = m.tonel)), v_tonel, m.exclusao ->> 'nome'));
  -- apagar refaz a quantidade do tonel
  if p_sim then delete from public.tonel_movimentos where id = p_id; else update public.tonel_movimentos set exclusao = exclusao || jsonb_build_object('recusou', v_nome) where id = p_id; end if;
end $function$;
commit;
