-- Cada plugin funciona sozinho, em qualquer ordem de ativação. Rodar depois de 058.
begin;
-- as máquinas são da empresa: a Ordem de serviço usa, e Silos e tonéis também, na saída do diesel
drop policy cuida on public.ordens_equipamentos;
create policy cuida on public.ordens_equipamentos for all to authenticated
  using (empresa = (select public.minha_empresa()) and ((select public.cuida_das_ordens()) or (select public.pode_editar() and public.plugin_ativo('toneis'))))
  with check (empresa = (select public.minha_empresa()) and ((select public.cuida_das_ordens()) or (select public.pode_editar() and public.plugin_ativo('toneis'))));
create or replace function public.frotas() returns table(id uuid, nome text, identificacao text, tipo text) language sql stable security definer set search_path to '' as $$
  select e.id, e.nome, e.identificacao, e.tipo from public.ordens_equipamentos e
  where e.empresa = public.minha_empresa() and e.classe = 'maquina' and e.ativo and public.plugin_ativo('toneis')
    and (public.meu_papel() in ('ADM', 'EDITOR') or exists (select 1 from public.toneis t where t.empresa = e.empresa and (select auth.uid()) = any(t.liberados))) order by e.nome, e.identificacao
$$;
-- a Pecuária também escolhe quem lança pelo celular
create or replace function public.servico_operadores() returns table(id uuid, nome text) language sql stable security definer set search_path to '' as $$
  select p.id, p.nome from public.perfis p where p.empresa = public.minha_empresa() and p.ativo and p.excluir_em is null and p.funcao in ('OPERADOR', 'TECNICO')
    and public.meu_papel() in ('ADM', 'EDITOR') and (public.plugin_ativo('servico') or public.plugin_ativo('toneis') or public.plugin_ativo('pecuaria')) order by p.nome
$$;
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
CREATE OR REPLACE FUNCTION public.tonel_origens(p_tonel uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- leite da casa, enquanto a Pecuária não estiver ativa ou não tiver animal cadastrado
  if t.tipo = 'leite' and r = '[]' then
    select coalesce(jsonb_agg(jsonb_build_object('tipo', 'fazenda', 'id', f.id, 'nome', 'Ordenha, ' || (f.data ->> 'name'), 'dica', 'Leite da fazenda') order by f.created_at), '[]') into r from public.maps_items f where f.empresa = v_empresa and f.kind = 'farms' and not f.deleted and (public.plugin_ativo('pecuaria') or coalesce(f.data ->> 'tipo', '') <> 'curral');
  end if;
  return r || (select coalesce(jsonb_agg(jsonb_build_object('tipo', 'empresa', 'id', a.id, 'nome', a.nome, 'dica', case when a.cidade <> '' then 'Empresa, ' || a.cidade else 'Empresa' end) order by a.nome), '[]') from public.armazens a where a.empresa = v_empresa and a.ativo);
end $function$;
commit;
