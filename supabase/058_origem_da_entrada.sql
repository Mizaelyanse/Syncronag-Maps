-- Toda entrada de tonel diz de onde veio. O leite entra pela ordenha, por qualquer uma das duas telas. Rodar depois de 057.
begin;
alter table public.tonel_movimentos add column if not exists campo text, add column if not exists origem text not null default '' check (length(origem) <= 160);
update public.tonel_movimentos set origem = 'Quantidade inicial' where tipo = 'entrada' and origem = '' and observacao = 'Quantidade inicial';
drop function public.tonel_mover(p_id uuid, p_tonel uuid, p_tipo text, p_quilos numeric, p_data date, p_observacao text, p_colheita uuid, p_preco numeric, p_maquina uuid, p_fornecedor text, p_nota text, p_armazem uuid, p_destino text, p_curral text, p_lote uuid);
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
    if not found or p_tipo not in ('entrada', 'saida') or not (coalesce(auth.uid() = any(case p_tipo when 'saida' then t.liberados else t.entram end) and (p_tipo = 'saida' or t.tipo in ('leite', 'beneficiamento')), false) or (p_tipo = 'saida' and t.tipo = 'beneficiamento' and p_curral is not null and coalesce(public.pecuaria_lanca(), false))) or p_colheita is not null or not exists (select 1 from public.perfis where id = auth.uid() and funcao in ('OPERADOR', 'TECNICO')) then raise exception 'TONEL_ACESSO'; end if;
    p_data := (now() at time zone 'America/Sao_Paulo')::date; p_preco := null; p_fornecedor := ''; p_nota := '';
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
  insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, observacao, colheita, maquina, maquina_nome, armazem, destino, curral, lote, cabecas, fornecedor, nota, campo, origem, por, por_nome) values (p_id, p_tonel, v_empresa, p_tipo, round(p_quilos, 1), p_data, left(btrim(coalesce(p_observacao, '')), 120), p_colheita, p_maquina, left(v_frota, 140), p_armazem, left(v_destino, 80), p_curral, p_lote, v_cabecas, left(btrim(coalesce(p_fornecedor, '')), 80), left(btrim(coalesce(p_nota, '')), 40), p_campo, v_origem, auth.uid(), v_nome);
  if p_preco is not null then insert into public.tonel_custos (movimento, empresa, preco) values (p_id, v_empresa, p_preco); end if;
  perform public.tonel_custeia(p_tonel);
  perform public.solo_audita('acesso', format('%s de %s %s %s %s%s', case p_tipo when 'entrada' then 'Entrada' else 'Saída' end, public.os_num(round(p_quilos, 1)), public.tonel_medida(t.tipo), case p_tipo when 'entrada' then 'em' else 'de' end, t.nome || case when v_origem <> '' then ', vindo de ' || v_origem else '' end, case when p_preco is not null then ', a ' || public.reais(p_preco) when v_frota || v_destino <> '' then ', para ' || v_frota || v_destino else '' end));
end $function$;
revoke all on function public.tonel_mover(p_id uuid, p_tonel uuid, p_tipo text, p_quilos numeric, p_data date, p_observacao text, p_colheita uuid, p_preco numeric, p_maquina uuid, p_fornecedor text, p_nota text, p_armazem uuid, p_destino text, p_curral text, p_lote uuid, text, text) from public, anon;
grant execute on function public.tonel_mover(p_id uuid, p_tonel uuid, p_tipo text, p_quilos numeric, p_data date, p_observacao text, p_colheita uuid, p_preco numeric, p_maquina uuid, p_fornecedor text, p_nota text, p_armazem uuid, p_destino text, p_curral text, p_lote uuid, text, text) to authenticated;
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
    select string_agg(x.n, ', ' order by x.n) into v_presas from (select a.numero n from public.animais a where a.empresa = v_empresa and a.curral = p_curral and a.situacao = 'ativo' and a.sexo = 'F' and a.carencia_ate >= p_data and (a.id = p_animal or (p_animal is null and (p_lote is null or a.lote = p_lote)))
      union all select 'lote ' || l.nome from public.lotes l where p_animal is null and l.empresa = v_empresa and l.curral = p_curral and l.ativo and l.cabecas > 0 and l.carencia_ate >= p_data and (p_lote is null or l.id = p_lote)) x;
    if v_presas is not null and (p_animal is not null or not coalesce(p_separadas, false)) then raise exception 'PEC_CARENCIA|%', v_presas; end if;
    select * into t from public.toneis where id = p_tonel and empresa = v_empresa and tipo = 'leite' and origem = 'manual' for update;
    if not found then raise exception 'PEC_TANQUE'; end if;
    v_mov := gen_random_uuid();
    insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, origem, curral, lote, por, por_nome) values (v_mov, t.id, v_empresa, 'entrada', v_kg, p_data, left('Ordenha, ' || v_onde, 120), p_curral, p_lote, auth.uid(), v_nome);
  elsif p_destino is null or p_destino not in ('medida', 'descarte') then raise exception 'PEC_VALOR'; end if;
  insert into public.ordenhas (id, empresa, curral, animal, lote, data, turno, litros, destino, movimento, por, por_nome) values (p_id, v_empresa, p_curral, p_animal, p_lote, p_data, p_turno, round(p_litros, 1), p_destino, v_mov, auth.uid(), v_nome);
  perform public.solo_audita('acesso', format('Ordenha de %s litros, %s%s', public.os_num(round(p_litros, 1)), v_onde, case p_destino when 'tanque' then ', para ' || t.nome || case when v_presas is not null then '. Separadas por carência: ' || v_presas else '' end when 'descarte' then ', descartado' else '' end));
end $function$;
-- o que a pessoa pode escolher como origem daquele tonel, só para quem dá entrada nele
create or replace function public.tonel_origens(p_tonel uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_empresa text := public.minha_empresa(); t public.toneis; v_hoje date := public.pecuaria_hoje(); r jsonb := '[]';
begin
  select * into t from public.toneis where id = p_tonel and empresa = v_empresa;
  if not found or not public.plugin_ativo('toneis') or not (coalesce(public.pode_editar(), false) or coalesce(auth.uid() = any(t.entram), false)) then raise exception 'TONEL_ACESSO'; end if;
  if t.tipo in ('colheita', 'beneficiamento') then
    select coalesce(jsonb_agg(jsonb_build_object('tipo', 'talhao', 'id', f.id, 'nome', 'Talhão ' || (f.data ->> 'number'), 'dica', coalesce(z.data ->> 'name', '')) order by z.created_at, length(f.data ->> 'number'), f.data ->> 'number'), '[]') into r
      from public.maps_items f left join public.maps_items z on z.empresa = f.empresa and z.kind = 'farms' and z.id = f.data ->> 'farmId' where f.empresa = v_empresa and f.kind = 'fields' and not f.deleted;
  elsif t.tipo = 'leite' and public.plugin_ativo('pecuaria') then
    with vacas as (select a.*, a.carencia_ate >= v_hoje presa from public.animais a where a.empresa = v_empresa and a.situacao = 'ativo' and a.sexo = 'F' and a.especie in ('bovino', 'bufalo', 'caprino', 'ovino')),
      currais as (select f.id, f.data ->> 'name' nome from public.maps_items f where f.empresa = v_empresa and f.kind = 'farms' and not f.deleted and f.data ->> 'tipo' = 'curral'),
      lotes as (select l.id, l.nome, l.curral, l.cabecas, c.nome onde, l.cabecas > 0 and l.carencia_ate >= v_hoje presa from public.lotes l join currais c on c.id = l.curral where l.empresa = v_empresa and l.ativo and (exists (select 1 from vacas v where v.lote = l.id) or (l.cabecas > 0 and l.especie in ('bovino', 'bufalo', 'caprino', 'ovino', 'outro')))),
      tudo as (
        select 1 ordem, l.nome nome, jsonb_build_object('tipo', 'lote', 'id', l.id, 'nome', l.nome, 'dica', 'Lote, ' || l.onde, 'curral', l.curral, 'presas', concat_ws(', ', (select string_agg(v.numero, ', ' order by v.numero) from vacas v where v.lote = l.id and v.presa), case when l.presa then 'animais sem número' end)) x from lotes l
        union all select 2, c.nome, jsonb_build_object('tipo', 'curral', 'id', c.id, 'nome', c.nome, 'dica', 'Curral inteiro', 'curral', c.id, 'presas', concat_ws(', ', (select string_agg(v.numero, ', ' order by v.numero) from vacas v where v.curral = c.id and v.presa), (select string_agg('lote ' || l.nome, ', ') from lotes l where l.curral = c.id and l.presa))) from currais c where exists (select 1 from vacas v where v.curral = c.id) or exists (select 1 from lotes l where l.curral = c.id)
        union all select 3, lpad(v.numero, 20, '0'), jsonb_build_object('tipo', 'vaca', 'id', v.id, 'nome', v.numero || case when v.nome <> '' then ', ' || v.nome else '' end, 'dica', case when v.presa then 'Em carência' else 'Uma vaca só' end, 'curral', v.curral, 'presas', case when v.presa then v.numero else '' end) from vacas v join currais c on c.id = v.curral)
    select coalesce(jsonb_agg(x order by ordem, nome), '[]') into r from tudo;
  end if;
  return r || (select coalesce(jsonb_agg(jsonb_build_object('tipo', 'empresa', 'id', a.id, 'nome', a.nome, 'dica', case when a.cidade <> '' then 'Empresa, ' || a.cidade else 'Empresa' end) order by a.nome), '[]') from public.armazens a where a.empresa = v_empresa and a.ativo);
end $$;
revoke all on function public.tonel_origens(uuid) from public, anon;
grant execute on function public.tonel_origens(uuid) to authenticated;
commit;
