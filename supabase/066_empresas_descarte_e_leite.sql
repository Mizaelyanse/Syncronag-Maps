-- Ficha completa da empresa, descarte com motivo, tela de Perdas, preço do leite e correção da origem sem excluir.

-- o tipo fica à vista de quem escolhe a empresa. O resto da ficha, só do Escritório e da chefia
alter table public.armazens add column if not exists tipo text check (tipo in ('posto', 'laticinio', 'cooperativa', 'armazem', 'fornecedor', 'oficina', 'veterinario', 'outro'));
create table if not exists public.armazens_fichas (armazem uuid primary key references public.armazens (id) on delete cascade, empresa text not null references public.empresas (codigo) on delete cascade, documento text not null check (documento ~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$'), ie text not null default '' check (length(ie) <= 30), contato text not null default '' check (length(contato) <= 80), telefone text not null default '' check (telefone ~ '^[0-9]{0,13}$'), email text not null default '' check (length(email) <= 120), endereco text not null default '' check (length(endereco) <= 160), observacao text not null default '' check (length(observacao) <= 400), mudou_em timestamptz not null default now(), unique (empresa, documento));
alter table public.armazens_fichas enable row level security;
revoke all on public.armazens_fichas from anon, authenticated;
grant select on public.armazens_fichas to authenticated;
drop policy if exists "escritorio e chefia" on public.armazens_fichas;
create policy "escritorio e chefia" on public.armazens_fichas for select using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR'));

-- CPF, ou CNPJ com número ou com letra
create or replace function public.documento_vale(p text) returns boolean language plpgsql immutable set search_path to '' as $$
declare n int := length(p); a int; b int; i int; w int;
begin
  if p is null or p ~ '^(.)\1*$' then return false; end if;
  if p ~ '^[0-9]{11}$' then
    a := 0; for i in 1..9 loop a := a + substr(p, i, 1)::int * (11 - i); end loop; a := (a * 10) % 11 % 10;
    b := 0; for i in 1..10 loop b := b + substr(p, i, 1)::int * (12 - i); end loop; b := (b * 10) % 11 % 10;
    return substr(p, 10, 2) = a::text || b::text;
  elsif p ~ '^[0-9A-Z]{12}[0-9]{2}$' then
    a := 0; for i in 1..12 loop w := case when i <= 4 then 6 - i else 14 - i end; a := a + (ascii(substr(p, i, 1)) - 48) * w; end loop; a := a % 11; a := case when a < 2 then 0 else 11 - a end;
    b := 0; for i in 1..13 loop w := case when i <= 5 then 7 - i else 15 - i end; b := b + (ascii(substr(p, i, 1)) - 48) * w; end loop; b := b % 11; b := case when b < 2 then 0 else 11 - b end;
    return substr(p, 13, 2) = a::text || b::text;
  end if;
  return false;
end $$;
create or replace function public.empresa_salvar(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_empresa text := public.minha_empresa(); v_doc text := upper(regexp_replace(coalesce(p ->> 'documento', ''), '[^0-9A-Za-z]', '', 'g')); v_outra text;
begin
  if v_empresa is null or not coalesce(public.pode_editar(), false) then raise exception 'ARMAZEM_ACESSO'; end if;
  if length(btrim(coalesce(p ->> 'nome', ''))) < 2 then raise exception 'ARMAZEM_NOME'; end if;
  if p ->> 'tipo' is null then raise exception 'ARMAZEM_TIPO'; end if;
  if not public.documento_vale(v_doc) then raise exception 'ARMAZEM_DOCUMENTO'; end if;
  select a.nome into v_outra from public.armazens_fichas f join public.armazens a on a.id = f.armazem where f.empresa = v_empresa and f.documento = v_doc and f.armazem <> p_id;
  if found then raise exception 'ARMAZEM_REPETIDO|%', v_outra; end if;
  if exists (select 1 from public.armazens where id = p_id and empresa <> v_empresa) then raise exception 'ARMAZEM_ACESSO'; end if;
  insert into public.armazens as a (id, empresa, nome, cidade, tipo) values (p_id, v_empresa, btrim(p ->> 'nome'), btrim(coalesce(p ->> 'cidade', '')), p ->> 'tipo')
    on conflict (id) do update set nome = excluded.nome, cidade = excluded.cidade, tipo = excluded.tipo where a.empresa = v_empresa;
  insert into public.armazens_fichas as f (armazem, empresa, documento, ie, contato, telefone, email, endereco, observacao)
    values (p_id, v_empresa, v_doc, btrim(coalesce(p ->> 'ie', '')), btrim(coalesce(p ->> 'contato', '')), regexp_replace(coalesce(p ->> 'telefone', ''), '[^0-9]', '', 'g'), btrim(coalesce(p ->> 'email', '')), btrim(coalesce(p ->> 'endereco', '')), btrim(coalesce(p ->> 'observacao', '')))
    on conflict (armazem) do update set documento = excluded.documento, ie = excluded.ie, contato = excluded.contato, telefone = excluded.telefone, email = excluded.email, endereco = excluded.endereco, observacao = excluded.observacao, mudou_em = now();
end $$;
revoke all on function public.empresa_salvar(uuid, jsonb), public.documento_vale(text) from public, anon;
grant execute on function public.empresa_salvar(uuid, jsonb), public.documento_vale(text) to authenticated;

-- descarte: sai do tonel com motivo, e soma em Perdas. O acerto de contagem não é perda
alter table public.tonel_movimentos add column if not exists motivo text check (length(motivo) <= 60), add column if not exists acerto boolean;
alter table public.estoque_movimentos add column if not exists motivo text check (length(motivo) <= 60);
create or replace function public.tonel_descartar(p_id uuid, p_tonel uuid, p_quilos numeric, p_data date, p_motivo text, p_observacao text default '') returns void language plpgsql security definer set search_path to '' as $$
declare v_empresa text := public.minha_empresa(); t public.toneis; u public.perfis; v_office boolean := coalesce(public.pode_editar(), false); v_texto text; v_obs text := left(btrim(coalesce(p_observacao, '')), 120); v_motivo text := left(btrim(coalesce(p_motivo, '')), 60);
begin
  if v_empresa is null or not public.plugin_ativo('toneis') then raise exception 'TONEL_ACESSO'; end if;
  if exists (select 1 from public.tonel_movimentos where id = p_id) then return; end if;
  select * into u from public.perfis where id = auth.uid();
  select * into t from public.toneis where id = p_tonel and empresa = v_empresa for update;
  if not found then raise exception 'TONEL_SUMIU'; end if;
  if not v_office then
    if not coalesce(u.id = any(t.liberados), false) or u.funcao not in ('OPERADOR', 'TECNICO') then raise exception 'TONEL_ACESSO'; end if;
    p_data := (now() at time zone 'America/Sao_Paulo')::date;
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
end $$;
create or replace function public.estoque_descartar(p_id uuid, p_item uuid, p_quantidade numeric, p_data date, p_motivo text, p_observacao text default '') returns void language plpgsql security definer set search_path to '' as $$
declare v_empresa text := public.minha_empresa(); i public.estoque_itens; v_nome text; v_q numeric := round(p_quantidade, 3); v_motivo text := left(btrim(coalesce(p_motivo, '')), 60); v_obs text := left(btrim(coalesce(p_observacao, '')), 200);
begin
  if v_empresa is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
  if exists (select 1 from public.estoque_movimentos where id = p_id) then return; end if;
  select * into i from public.estoque_itens where id = p_item and empresa = v_empresa for update;
  if not found then raise exception 'OS_CADASTRO'; end if;
  if v_q is null or v_q <= 0 then raise exception 'ESTOQUE_VALOR'; end if;
  if v_q > i.saldo then raise exception 'ESTOQUE_FALTA|%|% %', i.nome, public.os_num(i.saldo), i.unidade; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'OS_DATA'; end if;
  if v_motivo = '' or (v_motivo = 'Outro' and v_obs = '') then raise exception 'ESTOQUE_MOTIVO'; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  update public.estoque_itens set saldo = saldo - v_q where id = p_item;
  insert into public.estoque_movimentos (id, empresa, item, tipo, quantidade, valor, data, observacao, motivo, por_nome) values (p_id, v_empresa, p_item, 'ajuste', -v_q, i.custo, p_data, v_obs, v_motivo, v_nome);
  perform public.solo_audita('alterou', format('Descarte de %s %s de %s: %s', public.os_num(v_q), i.unidade, i.nome, lower(v_motivo)));
end $$;
revoke all on function public.tonel_descartar(uuid, uuid, numeric, date, text, text), public.estoque_descartar(uuid, uuid, numeric, date, text, text) from public, anon;
grant execute on function public.tonel_descartar(uuid, uuid, numeric, date, text, text), public.estoque_descartar(uuid, uuid, numeric, date, text, text) to authenticated;

-- preço do leite vendido, por litro. Fica à parte: o operador não lê
create table if not exists public.tonel_vendas (movimento uuid primary key references public.tonel_movimentos (id) on delete cascade, empresa text not null references public.empresas (codigo) on delete cascade, preco numeric not null check (preco > 0 and preco <= 1000), valor numeric not null, quem text, em timestamptz not null default now());
alter table public.tonel_vendas enable row level security;
revoke all on public.tonel_vendas from anon, authenticated;
grant select on public.tonel_vendas to authenticated;
drop policy if exists "escritorio e chefia" on public.tonel_vendas;
create policy "escritorio e chefia" on public.tonel_vendas for select using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR') and (select public.plugin_ativo('toneis')));
create or replace function public.tonel_vender(p_id uuid, p_preco numeric) returns void language plpgsql security definer set search_path to '' as $$
declare m public.tonel_movimentos; v_litros numeric; v_nome text;
begin
  if public.minha_empresa() is null or not coalesce(public.pode_editar() and public.plugin_ativo('toneis'), false) then raise exception 'TONEL_ACESSO'; end if;
  select x.* into m from public.tonel_movimentos x join public.toneis t on t.id = x.tonel and t.tipo = 'leite' where x.id = p_id and x.empresa = public.minha_empresa() and x.tipo = 'saida' and x.motivo is null and x.armazem is not null;
  if not found then raise exception 'TONEL_SUMIU'; end if;
  if p_preco is null or p_preco <= 0 or p_preco > 1000 then raise exception 'TONEL_PRECO'; end if;
  v_litros := round(m.quantidade / 1.03, 1);
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.tonel_vendas (movimento, empresa, preco, valor, quem) values (p_id, m.empresa, p_preco, round(v_litros * p_preco, 2), v_nome) on conflict (movimento) do update set preco = excluded.preco, valor = excluded.valor, quem = excluded.quem, em = now();
  perform public.solo_audita('alterou', format('Preço do leite de %s, %s litros para %s: %s o litro', to_char(m.data, 'DD/MM/YYYY'), public.os_num(v_litros), m.destino, public.reais(p_preco)));
end $$;
revoke all on function public.tonel_vender(uuid, numeric) from public, anon;
grant execute on function public.tonel_vender(uuid, numeric) to authenticated;

-- origem ou destino errado: corrige sem excluir
create or replace function public.tonel_corrigir(p_id uuid, p_armazem uuid default null, p_campo text default null, p_texto text default null) returns void language plpgsql security definer set search_path to '' as $$
declare v_empresa text := public.minha_empresa(); m public.tonel_movimentos; t public.toneis; v_nome text := ''; v_antes text;
begin
  if v_empresa is null or not coalesce(public.pode_editar() and public.plugin_ativo('toneis'), false) then raise exception 'TONEL_ACESSO'; end if;
  select * into m from public.tonel_movimentos where id = p_id and empresa = v_empresa for update;
  if not found then raise exception 'TONEL_SUMIU'; end if;
  select * into t from public.toneis where id = m.tonel;
  -- o que veio da ordenha ou da colheita tem a origem ligada a elas
  if m.motivo is not null or m.colheita is not null or m.curral is not null or m.maquina is not null or exists (select 1 from public.ordenhas where movimento = p_id) then raise exception 'TONEL_ORIGEM'; end if;
  if p_armazem is not null then
    p_campo := null;
    select nome into v_nome from public.armazens where id = p_armazem and empresa = v_empresa;
    if not found then raise exception 'TONEL_ARMAZEM'; end if;
  elsif p_campo is not null then
    if m.tipo <> 'entrada' or t.tipo not in ('colheita', 'beneficiamento') then raise exception 'TONEL_ORIGEM'; end if;
    select 'Talhão ' || (data ->> 'number') into v_nome from public.maps_items where empresa = v_empresa and kind = 'fields' and id = p_campo and not deleted;
    if not found then raise exception 'TONEL_ORIGEM'; end if;
  else v_nome := left(btrim(coalesce(p_texto, '')), 80); if v_nome = '' or (m.tipo = 'saida' and t.tipo in ('leite', 'colheita')) then raise exception 'TONEL_ORIGEM'; end if; end if;
  if m.tipo = 'entrada' then
    v_antes := coalesce(nullif(m.origem, ''), nullif(m.fornecedor, ''), 'sem origem');
    update public.tonel_movimentos set armazem = p_armazem, campo = p_campo, origem = v_nome, fornecedor = case when p_armazem is not null then left(v_nome, 80) else '' end where id = p_id;
  else
    if t.tipo = 'combustivel' then raise exception 'TONEL_ORIGEM'; end if;
    v_antes := coalesce(nullif(m.destino, ''), 'sem destino');
    update public.tonel_movimentos set armazem = p_armazem, destino = left(v_nome, 80), acerto = null where id = p_id;
  end if;
  perform public.solo_audita('alterou', format('Corrigiu a %s de %s %s de %s: de %s para %s', case m.tipo when 'entrada' then 'origem da entrada' else 'saída' end, public.os_num(m.quantidade), public.tonel_medida(t.tipo), t.nome, v_antes, v_nome));
end $$;
revoke all on function public.tonel_corrigir(uuid, uuid, text, text) from public, anon;
grant execute on function public.tonel_corrigir(uuid, uuid, text, text) to authenticated;

-- tudo o que se perdeu no ano, uma linha por lançamento. O leite usa o preço médio de venda, e o resto o custo do que saiu
create or replace function public.perdas(p_ano int) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_empresa text := public.minha_empresa(); v_de date := make_date(p_ano, 1, 1); v_ate date := make_date(p_ano, 12, 31); v_leite numeric; r jsonb;
begin
  if v_empresa is null or not coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) then raise exception 'TONEL_ACESSO'; end if;
  select sum(v.valor) / nullif(sum(round(m.quantidade / 1.03, 1)), 0) into v_leite from public.tonel_vendas v join public.tonel_movimentos m on m.id = v.movimento where v.empresa = v_empresa and m.data between v_de and v_ate;
  -- sem venda no ano, vale a média das últimas
  if v_leite is null then select sum(x.valor) / nullif(sum(x.litros), 0) into v_leite from (select v.valor, round(m.quantidade / 1.03, 1) litros from public.tonel_vendas v join public.tonel_movimentos m on m.id = v.movimento where v.empresa = v_empresa order by m.data desc limit 10) x; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.data desc, x.id), '[]') into r from (
    select m.id, t.tipo fonte, t.nome lugar, m.data, m.motivo, m.observacao, m.por_nome, case when t.tipo = 'leite' then round(m.quantidade / 1.03, 1) else m.quantidade end qtd, case when t.tipo in ('leite', 'combustivel') then 'L' else 'kg' end unidade, case when t.tipo = 'leite' then round(m.quantidade / 1.03 * v_leite, 2) else c.valor end valor, false antiga
      from public.tonel_movimentos m join public.toneis t on t.id = m.tonel left join public.tonel_custos c on c.movimento = m.id where m.empresa = v_empresa and m.motivo is not null and m.data between v_de and v_ate and public.plugin_ativo('toneis')
    union all
    select m.id, t.tipo, t.nome, m.data, 'Perda ou acerto, do jeito antigo', m.observacao, m.por_nome, case when t.tipo = 'leite' then round(m.quantidade / 1.03, 1) else m.quantidade end, case when t.tipo in ('leite', 'combustivel') then 'L' else 'kg' end, null, true
      from public.tonel_movimentos m join public.toneis t on t.id = m.tonel where m.empresa = v_empresa and m.tipo = 'saida' and m.motivo is null and m.acerto is null and m.armazem is null and m.maquina is null and m.maquina_nome = '' and m.destino = '' and m.curral is null and m.data between v_de and v_ate and public.plugin_ativo('toneis')
    union all
    select o.id, 'leite', 'Ordenha', o.data, case when exists (select 1 from public.animais_eventos e where e.empresa = v_empresa and e.tipo in ('medicacao', 'vacina') and (e.animal = o.animal or (o.lote is not null and e.lote = o.lote)) and e.data between o.data - 30 and o.data) then 'Remédio na vaca' else 'Descartado na ordenha' end, '', o.por_nome, o.litros, 'L', round(o.litros * v_leite, 2), false
      from public.ordenhas o where o.empresa = v_empresa and o.destino = 'descarte' and o.data between v_de and v_ate and public.plugin_ativo('pecuaria')
    union all
    select m.id, 'estoque', i.nome, m.data, m.motivo, m.observacao, m.por_nome, -m.quantidade, i.unidade, round(-m.quantidade * m.valor, 2), false
      from public.estoque_movimentos m join public.estoque_itens i on i.id = m.item where m.empresa = v_empresa and m.motivo is not null and m.data between v_de and v_ate and public.plugin_ativo('estoque')) x;
  return jsonb_build_object('linhas', r, 'leite_medio', round(v_leite, 4));
end $$;
revoke all on function public.perdas(int) from public, anon;
grant execute on function public.perdas(int) to authenticated;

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
  return r || (select coalesce(jsonb_agg(jsonb_build_object('tipo', 'empresa', 'id', a.id, 'nome', a.nome, 'dica', concat_ws(', ', case a.tipo when 'posto' then 'Posto' when 'laticinio' then 'Laticínio' when 'cooperativa' then 'Cooperativa' when 'armazem' then 'Armazém' when 'fornecedor' then 'Fornecedor' when 'oficina' then 'Oficina' when 'veterinario' then 'Veterinário' else 'Empresa' end, nullif(a.cidade, ''))) order by coalesce(a.tipo = case t.tipo when 'combustivel' then 'posto' when 'leite' then 'laticinio' when 'beneficiamento' then 'fornecedor' else 'armazem' end, false) desc, a.nome), '[]') from public.armazens a where a.empresa = v_empresa and a.ativo);
end $function$;

CREATE OR REPLACE FUNCTION public.armazens_registro()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  -- com movimento, só desativa: a ficha guarda o que passou por ela
  if tg_op = 'DELETE' and exists (select 1 from public.tonel_movimentos where armazem = old.id) then raise exception 'ARMAZEM_USADO'; end if;
  if tg_op = 'DELETE' then perform public.solo_audita('excluiu', 'Empresa ' || old.nome); return old; end if;
  new.nome := btrim(new.nome); new.cidade := btrim(new.cidade);
  if tg_op = 'INSERT' then
    if (select count(*) from public.armazens where empresa = new.empresa) >= 200 then raise exception 'ARMAZEM_LIMITE'; end if;
    perform public.solo_audita('criou', 'Empresa ' || new.nome);
  elsif new is distinct from old then perform public.solo_audita('alterou', 'Empresa ' || old.nome || case when new.nome <> old.nome then ', agora ' || new.nome when new.ativo <> old.ativo then case when new.ativo then ', ativado' else ', desativado' end else '' end); end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.pecuaria_resumo(p_curral text, p_de date, p_ate date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); r jsonb;
begin
  if v_empresa is null or not coalesce(public.pecuaria_gastos(), false) then raise exception 'PEC_ACESSO'; end if;
  with trato as (select m.id, m.lote, m.curral, m.data, m.quantidade kg, coalesce(m.cabecas, 0) cab, c.valor from public.tonel_movimentos m join public.toneis t on t.id = m.tonel left join public.tonel_custos c on c.movimento = m.id
      where m.empresa = v_empresa and t.tipo = 'beneficiamento' and m.tipo = 'saida' and coalesce(m.curral, t.centro) = p_curral and m.data between p_de and p_ate),
    remedio as (select e.id, e.lote, e.animal, e.data, e.cabecas cab, c.valor from public.animais_eventos e join public.pecuaria_custos c on c.evento = e.id where e.empresa = v_empresa and e.curral = p_curral and e.tipo in ('vacina', 'medicacao') and e.data between p_de and p_ate),
    grupo as (select id, lote, data, cab, valor, kg, true comeu from trato where curral is not null union all select id, lote, data, cab, valor, 0, false from remedio where lote is not null),
    parte as (select g.id, p.animal from grupo g join public.animais_passagens p on p.empresa = v_empresa and p.curral = p_curral and (g.lote is null or p.lote = g.lote) and p.desde <= g.data and (p.ate is null or p.ate > g.data)),
    quantos as (select g.id, g.cab + (select count(*) from parte p where p.id = g.id) n from grupo g),
    cada as (select p.animal, case when g.comeu then g.kg / n.n else 0 end kg, case when g.comeu then g.valor / n.n end racao, case when not g.comeu then g.valor / n.n end remedio from parte p join grupo g on g.id = p.id join quantos n on n.id = g.id
      union all select animal, 0, null, valor from remedio where animal is not null),
    leite as (select o.animal, o.lote, o.litros, o.destino from public.ordenhas o where o.empresa = v_empresa and o.curral = p_curral and o.data between p_de and p_ate)
  select jsonb_build_object(
    'racao', (select coalesce(sum(valor), 0) from trato), 'racao_kg', (select coalesce(sum(kg), 0) from trato), 'sem_preco', (select coalesce(sum(kg), 0) from trato where valor is null),
    'remedio', (select coalesce(sum(valor), 0) from remedio),
    'diesel', (select coalesce(sum(c.valor), 0) from public.tonel_movimentos m join public.toneis t on t.id = m.tonel join public.tonel_custos c on c.movimento = m.id where m.empresa = v_empresa and t.tipo = 'combustivel' and t.centro = p_curral and m.tipo = 'saida' and m.data between p_de and p_ate),
    'vendas', (select coalesce(sum(c.venda), 0) from public.animais_eventos e join public.pecuaria_custos c on c.evento = e.id where e.empresa = v_empresa and e.curral = p_curral and e.tipo = 'baixa' and e.data between p_de and p_ate),
    'vendido', (select jsonb_build_object('litros', coalesce(sum(x.l), 0), 'valor', coalesce(sum(x.valor), 0), 'sem_preco', coalesce(sum(x.l) filter (where x.valor is null), 0)) from (select round(m.quantidade / 1.03, 1) l, v.valor from public.tonel_movimentos m join public.toneis t on t.id = m.tonel left join public.tonel_vendas v on v.movimento = m.id
      where m.empresa = v_empresa and t.tipo = 'leite' and m.tipo = 'saida' and m.motivo is null and m.armazem is not null and m.data between p_de and p_ate and (t.centro = p_curral or (public.curral_nome(v_empresa, coalesce(t.centro, '')) is null and (select count(*) from public.maps_items f where f.empresa = v_empresa and f.kind = 'farms' and not f.deleted and f.data ->> 'tipo' = 'curral') = 1))) x),
    'tanque', (select coalesce(sum(litros), 0) from leite where destino = 'tanque'), 'descarte', (select coalesce(sum(litros), 0) from leite where destino = 'descarte'),
    'lotes', (select coalesce(jsonb_agg(x), '[]') from (select g.lote, sum(g.kg) kg, sum(g.valor) filter (where g.comeu) racao, sum(g.valor) filter (where not g.comeu) remedio from grupo g group by g.lote) x),
    'animais', (select coalesce(jsonb_agg(x), '[]') from (select y.animal, round(sum(y.kg), 1) kg, round(sum(y.racao), 2) racao, round(sum(y.remedio), 2) remedio, round(sum(y.litros), 1) litros from (select animal, kg, racao, remedio, null::numeric litros from cada union all select animal, 0, null, null, litros from leite where animal is not null) y group by y.animal) x)
  ) into r;
  return r;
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
  perform public.solo_audita('acesso', format('Pediu para excluir %s de %s %s de %s', case when m.motivo is not null then 'o descarte' when m.tipo = 'entrada' then 'a entrada' else 'a saída' end, public.os_num(m.quantidade), public.tonel_medida(t.tipo), t.nome));
  perform public.avisar_editor(m.empresa, case when m.motivo is not null then 'Autorizar exclusão de descarte' when m.tipo = 'entrada' then 'Autorizar exclusão de entrada' else 'Autorizar exclusão de saída' end, format('%s lançou errado e pediu para excluir %s de %s %s de %s, do dia %s. Abra Silos e tonéis para autorizar ou recusar.', v_nome, case when m.motivo is not null then 'o descarte' when m.tipo = 'entrada' then 'a entrada' else 'a saída' end, public.os_num(m.quantidade), public.tonel_medida(t.tipo), t.nome, to_char(m.data, 'DD/MM/YYYY')), v_nome);
end $function$;

CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas'] loop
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

-- a devolução trazia só as tabelas antigas: agora traz também as das últimas versões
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
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas'] loop
    -- quem registrou pode já ter saído do sistema
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, case when x ? ''por'' and not exists (select 1 from auth.users w where w.id = (x ->> ''por'')::uuid) then x || ''{"por":null}'' else x end)).* from jsonb_array_elements($1) x on conflict do nothing', t) using c.dados -> t;
    get diagnostics m = row_count; n := n + m;
  end loop;
  return n;
end $function$;
