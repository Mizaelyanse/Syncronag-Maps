-- Defensivos com ficha oficial, estoque por lote (nota e receita), aviso na ordem, EPI, talhão fechado, e a vida do animal.
-- Tudo é opcional: as versões antigas do aplicativo continuam gravando como antes.
begin;

-- 1. A lista do Ministério da Agricultura (Agrofit, dados abertos, CC BY). É a mesma para todas as fazendas.
create table public.defensivos (
  registro text primary key,
  marca text not null,
  ingrediente text not null default '',
  classe text not null default '',
  toxicidade text not null default '',
  cafe boolean not null default false,
  busca text not null default ''
);
alter table public.defensivos enable row level security;
revoke all on public.defensivos from anon, authenticated;
grant select, insert, update, delete on public.defensivos to service_role;

create function public.defensivo_buscar(p_texto text) returns table (registro text, marca text, ingrediente text, classe text, toxicidade text) language sql stable security definer set search_path to '' as $$
  with t as (select translate(lower(btrim(left(coalesce(p_texto, ''), 60))), 'áàâãéêíóôõúüç%_\', 'aaaaeeiooouuc') v)
  select d.registro, d.marca, d.ingrediente, d.classe, d.toxicidade from public.defensivos d, t
  where public.mexe_nas_ordens() and length(t.v) >= 2 and not exists (select 1 from regexp_split_to_table(t.v, '\s+') w where d.busca not like '%' || w || '%')
  order by (d.registro = t.v) desc, (d.busca like t.v || '%') desc, d.cafe desc, length(d.marca), d.marca limit 12
$$;
revoke all on function public.defensivo_buscar(text) from public, anon;
grant execute on function public.defensivo_buscar(text) to authenticated;

-- 2. A ficha do produto: registro, ingrediente, classe, toxicidade e por quantas horas o talhão fica fechado
alter table public.estoque_itens add column ficha jsonb check (jsonb_typeof(ficha) = 'object' and pg_column_size(ficha) < 4000 and coalesce((ficha ->> 'fecha')::numeric, 48) between 0 and 2000);
grant insert (ficha), update (ficha) on public.estoque_itens to authenticated;
create function public.estoque_ficha_fica() returns trigger language plpgsql set search_path to '' as $$
begin
  -- quem já tem ficha não volta a ficar sem: era o jeito de fugir da regra do lote
  if old.ficha is not null and new.ficha is null then new.ficha := old.ficha; end if;
  return new;
end $$;
revoke all on function public.estoque_ficha_fica() from public, anon, authenticated;
create trigger estoque_a_ficha before update on public.estoque_itens for each row execute function public.estoque_ficha_fica();

-- 3. Cada compra é um lote, com a nota e a receita dela. O id é o da entrada
create table public.estoque_lotes (
  id uuid primary key references public.estoque_movimentos (id) on delete cascade,
  empresa text not null references public.empresas (codigo) on delete cascade,
  item uuid not null references public.estoque_itens (id) on delete cascade,
  lote text not null default '' check (length(lote) <= 40),
  validade date,
  nota text not null default '' check (length(nota) <= 40),
  fornecedor text not null default '' check (length(fornecedor) <= 80),
  receita text not null default '' check (length(receita) <= 40),
  agronomo text not null default '' check (length(agronomo) <= 80),
  receita_em date,
  quantidade numeric not null check (quantidade > 0),
  saldo numeric not null check (saldo >= 0 and saldo <= quantidade),
  criado_em timestamptz not null default now()
);
create index estoque_lotes_item on public.estoque_lotes (item);
create index estoque_lotes_empresa on public.estoque_lotes (empresa);
alter table public.estoque_lotes enable row level security;
revoke all on public.estoque_lotes from anon, authenticated;
grant select on public.estoque_lotes to authenticated;
grant select, insert, update, delete on public.estoque_lotes to service_role;
create policy "vê" on public.estoque_lotes for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.cuida_das_ordens()));
create trigger contrato_trava before insert or delete or update on public.estoque_lotes for each statement execute function public.contrato_trava('fecha');

-- de que lotes saiu: [{"id": ..., "q": 3}]
alter table public.estoque_movimentos add column lotes jsonb;
alter table public.ordens_produtos add column lotes jsonb;

/* toda saída diz de que lote foi. Primeiro o escolhido na ordem, depois o que entrou sem lote (é o mais antigo), depois o que vence antes */
create function public.estoque_lotes_usa() returns trigger language plpgsql security definer set search_path to '' as $$
declare l record; x jsonb; v_falta numeric := -new.quantidade; v_solto numeric; v_q numeric; v_usou jsonb := '[]'; v_pede jsonb := coalesce(nullif(current_setting('app.lotes', true), ''), '[]')::jsonb;
begin
  if current_setting('app.devolve', true) = '1' or new.tipo = 'entrada' or not exists (select 1 from public.estoque_lotes where item = new.item) then return new; end if;
  if new.quantidade > 0 then
    -- a contagem devolveu: volta para os lotes de onde outra contagem tirou
    v_falta := new.quantidade;
    for l in select (e ->> 'id')::uuid id, sum((e ->> 'q')::numeric) q from public.estoque_movimentos m, jsonb_array_elements(m.lotes) e where m.item = new.item and m.tipo = 'ajuste' and m.motivo is null group by 1 having sum((e ->> 'q')::numeric) > 0 loop
      exit when v_falta <= 0;
      v_q := least(v_falta, l.q);
      update public.estoque_lotes set saldo = saldo + v_q where id = l.id and saldo + v_q <= quantidade;
      if found then v_usou := v_usou || jsonb_build_array(jsonb_build_object('id', l.id, 'q', -v_q)); v_falta := v_falta - v_q; end if;
    end loop;
    new.lotes := nullif(v_usou, '[]'); return new;
  end if;
  for x in select * from jsonb_array_elements(v_pede) loop
    exit when v_falta <= 0;
    select * into l from public.estoque_lotes where id = (x ->> 'id')::uuid and item = new.item for update;
    continue when not found;
    v_q := least(v_falta, l.saldo, coalesce((x ->> 'q')::numeric, v_falta));
    continue when v_q <= 0;
    update public.estoque_lotes set saldo = saldo - v_q where id = l.id;
    v_usou := v_usou || jsonb_build_array(jsonb_build_object('id', l.id, 'q', v_q)); v_falta := v_falta - v_q;
  end loop;
  -- o saldo do produto já saiu antes deste registro
  select i.saldo + v_falta - coalesce((select sum(saldo) from public.estoque_lotes where item = new.item), 0) into v_solto from public.estoque_itens i where i.id = new.item;
  v_falta := v_falta - least(v_falta, greatest(v_solto, 0));
  for l in select * from public.estoque_lotes where item = new.item and saldo > 0
      order by case when new.motivo is null and new.ordem is not null then coalesce(validade < new.data, false) else not coalesce(validade < new.data, false) end, validade nulls last, criado_em for update loop
    exit when v_falta <= 0;
    v_q := least(v_falta, l.saldo);
    update public.estoque_lotes set saldo = saldo - v_q where id = l.id;
    v_usou := (select coalesce(jsonb_agg(e), '[]') from jsonb_array_elements(v_usou) e where e ->> 'id' <> l.id::text) || jsonb_build_array(jsonb_build_object('id', l.id, 'q', v_q + coalesce((select (e ->> 'q')::numeric from jsonb_array_elements(v_usou) e where e ->> 'id' = l.id::text), 0)));
    v_falta := v_falta - v_q;
  end loop;
  new.lotes := nullif(v_usou, '[]');
  return new;
end $$;
revoke all on function public.estoque_lotes_usa() from public, anon, authenticated;
create trigger estoque_lotes_usa before insert on public.estoque_movimentos for each row when (new.quantidade <> 0) execute function public.estoque_lotes_usa();

/* a saída foi desfeita: volta para o mesmo lote */
create function public.estoque_lotes_volta() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  update public.estoque_lotes l set saldo = least(l.quantidade, greatest(0, l.saldo + (e ->> 'q')::numeric)) from jsonb_array_elements(old.lotes) e where l.id = (e ->> 'id')::uuid;
  return null;
end $$;
revoke all on function public.estoque_lotes_volta() from public, anon, authenticated;
create trigger estoque_lotes_volta after delete on public.estoque_movimentos for each row when (old.lotes is not null) execute function public.estoque_lotes_volta();

create function public.estoque_lote_limpo(p jsonb) returns jsonb language plpgsql immutable set search_path to '' as $$
declare v jsonb;
begin
  v := jsonb_build_object('lote', left(btrim(coalesce(p ->> 'lote', '')), 40), 'validade', (p ->> 'validade')::date, 'nota', left(btrim(coalesce(p ->> 'nota', '')), 40), 'fornecedor', left(btrim(coalesce(p ->> 'fornecedor', '')), 80), 'receita', left(btrim(coalesce(p ->> 'receita', '')), 40), 'agronomo', left(btrim(coalesce(p ->> 'agronomo', '')), 80), 'receita_em', (p ->> 'receita_em')::date);
  if (v ->> 'validade')::date not between '2000-01-01' and '2100-01-01' or (v ->> 'receita_em')::date not between '2000-01-01' and '2100-01-01' then raise exception 'OS_DATA'; end if;
  return v;
end $$;
revoke all on function public.estoque_lote_limpo(jsonb) from public, anon, authenticated;

/* a entrada com a nota: soma no saldo e abre o lote */
create function public.estoque_entrada(p_id uuid, p_item uuid, p_quantidade numeric, p_valor numeric, p_data date, p_observacao text, p_lote jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v jsonb := public.estoque_lote_limpo(p_lote);
begin
  perform public.estoque_mover(p_id, p_item, 'entrada', p_quantidade, p_valor, p_data, p_observacao);
  insert into public.estoque_lotes (id, empresa, item, lote, validade, nota, fornecedor, receita, agronomo, receita_em, quantidade, saldo)
    select m.id, m.empresa, m.item, v ->> 'lote', (v ->> 'validade')::date, v ->> 'nota', v ->> 'fornecedor', v ->> 'receita', v ->> 'agronomo', (v ->> 'receita_em')::date, m.quantidade, m.quantidade
    from public.estoque_movimentos m where m.id = p_id and m.item = p_item and m.empresa = public.minha_empresa() and m.tipo = 'entrada' on conflict (id) do nothing;
end $$;
revoke all on function public.estoque_entrada(uuid, uuid, numeric, numeric, date, text, jsonb) from public, anon;
grant execute on function public.estoque_entrada(uuid, uuid, numeric, numeric, date, text, jsonb) to authenticated;

/* completar a nota ou a receita depois. A quantidade nunca muda por aqui */
create function public.estoque_lote_editar(p_id uuid, p_lote jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare l public.estoque_lotes; n public.estoque_lotes; v jsonb := public.estoque_lote_limpo(p_lote); v_nome text;
begin
  if public.minha_empresa() is null or not public.mexe_nas_ordens() then raise exception 'OS_ACESSO'; end if;
  select * into l from public.estoque_lotes where id = p_id and empresa = public.minha_empresa() for update;
  if not found then raise exception 'OS_CADASTRO'; end if;
  update public.estoque_lotes set lote = v ->> 'lote', validade = (v ->> 'validade')::date, nota = v ->> 'nota', fornecedor = v ->> 'fornecedor', receita = v ->> 'receita', agronomo = v ->> 'agronomo', receita_em = (v ->> 'receita_em')::date where id = p_id returning * into n;
  if n is not distinct from l then return; end if;
  select nome into v_nome from public.estoque_itens where id = l.item;
  perform public.audita_ordem('alterou', 'Lote ' || coalesce(nullif(l.lote, ''), 'sem número') || ' de ' || v_nome, to_jsonb(l) - array['id', 'empresa', 'item', 'quantidade', 'saldo', 'criado_em'], to_jsonb(n) - array['id', 'empresa', 'item', 'quantidade', 'saldo', 'criado_em']);
end $$;
revoke all on function public.estoque_lote_editar(uuid, jsonb) from public, anon;
grant execute on function public.estoque_lote_editar(uuid, jsonb) to authenticated;

-- 4. O aviso que o Escritório leu e mandou assim mesmo
alter table public.ordens add column ciente jsonb;

-- 5. EPI: o operador confirma antes de começar a pulverização
alter table public.servicos add column epi jsonb;
create function public.servico_epi(p_id uuid, p_em timestamptz, p_itens text[], p_falta text default null) returns text language plpgsql security definer set search_path to '' as $$
declare s public.servicos; u public.perfis; v_falta text := nullif(left(btrim(coalesce(p_falta, '')), 200), '');
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  select * into s from public.servicos where id = p_id and empresa = u.empresa for update;
  if not found then return 'sumiu'; end if;
  if s.operador is not null and s.operador <> u.id and not coalesce(s.equipe @> jsonb_build_array(jsonb_build_object('id', u.id)), false) and u.papel not in ('ADM', 'EDITOR') then return 'outro'; end if;
  -- o mesmo aviso de novo, porque a resposta se perdeu no caminho
  if coalesce(s.epi, '[]') @> jsonb_build_array(jsonb_build_object('de', u.id, 'em', p_em)) or coalesce(jsonb_array_length(s.epi), 0) >= 40 then return 'ok'; end if;
  update public.servicos set epi = coalesce(epi, '[]') || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('de', u.id, 'por', u.nome, 'em', p_em, 'itens', to_jsonb((select array_agg(left(i, 40)) from unnest(p_itens[1:12]) i)), 'falta', v_falta))) where id = p_id;
  if v_falta is not null then
    perform public.avisar_editor(u.empresa, 'Falta EPI para pulverizar', format('%s não começou %s, %s. Falta: %s.', u.nome, lower(coalesce(s.nome, 'a pulverização')), public.onde(s.empresa, s.campo, s.local), v_falta), u.nome);
    perform public.solo_audita('acesso', format('Falta EPI, %s: %s', public.onde(s.empresa, s.campo, s.local), v_falta));
  end if;
  return 'ok';
end $$;
revoke all on function public.servico_epi(uuid, timestamptz, text[], text) from public, anon;
grant execute on function public.servico_epi(uuid, timestamptz, text[], text) to authenticated;

-- 6. Talhão fechado depois de pulverizar. Todos da fazenda veem, até o visitante. Dura poucos dias, e por isso não vai na cópia
create table public.talhoes_fechados (
  id uuid primary key,
  empresa text not null references public.empresas (codigo) on delete cascade,
  campo text not null,
  ordem uuid references public.ordens (id) on delete cascade,
  servico uuid references public.servicos (id) on delete cascade,
  desde timestamptz not null,
  ate timestamptz not null
);
create index talhoes_fechados_empresa on public.talhoes_fechados (empresa, ate);
create index talhoes_fechados_ordem on public.talhoes_fechados (ordem);
create index talhoes_fechados_servico on public.talhoes_fechados (servico);
alter table public.talhoes_fechados enable row level security;
revoke all on public.talhoes_fechados from anon, authenticated;
grant select on public.talhoes_fechados to authenticated;
grant select, insert, update, delete on public.talhoes_fechados to service_role;
create policy "vê" on public.talhoes_fechados for select to authenticated using (empresa = (select public.minha_empresa()));

/* fecha, muda a hora ou abre: refaz a conta a partir do que está gravado */
create function public.talhao_fecha(p_ordem uuid, p_servico uuid) returns void language plpgsql security definer set search_path to '' as $$
declare o public.ordens; s public.servicos; v_horas numeric; v_desde timestamptz; v_id uuid;
begin
  if p_servico is not null then select * into s from public.servicos where id = p_servico; else select * into s from public.servicos where ordem = p_ordem order by terminou_em desc nulls last limit 1; end if;
  select * into o from public.ordens where id = coalesce(p_ordem, s.ordem);
  v_id := coalesce(o.id, s.id);
  if v_id is null or coalesce(o.campo, s.campo) = 'local' then return; end if;
  if coalesce(o.tipo, s.nome, case s.tipo when 'pulverizacao' then 'Pulverização' end, '') not in ('Pulverização', 'Dessecação', 'Aplicação com drone') or coalesce(o.bracal, s.bracal, false) then delete from public.talhoes_fechados where id = v_id; return; end if;
  v_desde := case when s.id is not null and s.inicio_em is not null then coalesce(s.terminou_em, case when s.status = 'feito' then s.fim_em end)
    when o.id is not null and not o.aberta and o.data_final is not null then least(coalesce(o.conferida_em, now()), (o.data_final + time '18:00') at time zone public.fuso(o.empresa)) end;
  -- o produto que pede mais tempo manda. Sem informação, 48 horas
  select max(coalesce((i.ficha ->> 'fecha')::numeric, 48)) into v_horas from public.ordens_produtos p join public.estoque_itens i on i.id = p.item where p.ordem = o.id and i.categoria in ('Herbicida', 'Inseticida', 'Fungicida', 'Outro');
  v_horas := coalesce(v_horas, 48);
  if v_desde is null or v_horas <= 0 or v_desde + v_horas * interval '1 hour' < now() then delete from public.talhoes_fechados where id = v_id; return; end if;
  insert into public.talhoes_fechados (id, empresa, campo, ordem, servico, desde, ate) values (v_id, coalesce(o.empresa, s.empresa), coalesce(o.campo, s.campo), o.id, s.id, v_desde, v_desde + v_horas * interval '1 hour')
    on conflict (id) do update set campo = excluded.campo, servico = excluded.servico, desde = excluded.desde, ate = excluded.ate;
end $$;
revoke all on function public.talhao_fecha(uuid, uuid) from public, anon, authenticated;
create function public.talhao_fecha_gatilho() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if current_setting('app.devolve', true) = '1' then return null; end if;
  if tg_table_name = 'servicos' then perform public.talhao_fecha(new.ordem, new.id); elsif tg_table_name = 'ordens' then perform public.talhao_fecha(new.id, null); else perform public.talhao_fecha(new.ordem, null); end if;
  return null;
end $$;
revoke all on function public.talhao_fecha_gatilho() from public, anon, authenticated;
create trigger talhao_fecha after update of terminou_em, status on public.servicos for each row when ((new.terminou_em, new.status = 'feito') is distinct from (old.terminou_em, old.status = 'feito')) execute function public.talhao_fecha_gatilho();
create trigger talhao_fecha after update on public.ordens for each row when ((new.aberta, new.campo, new.tipo) is distinct from (old.aberta, old.campo, old.tipo)) execute function public.talhao_fecha_gatilho();
create trigger talhao_fecha after insert on public.ordens_produtos for each row execute function public.talhao_fecha_gatilho();

-- 7. A vida do animal: o pai, de onde veio, a inseminação e o valor da compra
alter table public.animais add column pai uuid references public.animais (id) on delete set null, add column pai_nome text check (length(pai_nome) <= 60);
grant insert (pai, pai_nome), update (pai, pai_nome) on public.animais to authenticated;
create index animais_pai on public.animais (pai) where pai is not null;
alter table public.animais_eventos drop constraint animais_eventos_tipo_check;
alter table public.animais_eventos add constraint animais_eventos_tipo_check check (tipo in ('peso', 'saude', 'vacina', 'medicacao', 'receita', 'prenhez', 'parto', 'baixa', 'nota', 'cobertura', 'chegada'));
alter table public.pecuaria_custos add column compra numeric check (compra >= 0);

-- Funções que já existiam, com o pedaço novo
CREATE OR REPLACE FUNCTION public.backup_tabelas()
 RETURNS TABLE(ordem integer, tabela text, dono text, coluna text)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select row_number() over ()::int, t, nullif(d, ''), nullif(c, '') from (values
    ('maps_items','',''),('maps_plugin_items','',''),('empresas_logo','',''),('horarios','',''),
    ('ordens_funcionarios','',''),('ordens_salarios','ordens_funcionarios','funcionario'),('ordens_equipamentos','',''),('estoque_itens','',''),
    ('ordens','',''),('ordens_custos','ordens','ordem'),('ordens_dias','ordens','ordem'),('ordens_produtos','ordens','ordem'),('mudas','ordens','ordem'),('estoque_movimentos','estoque_itens','item'),('estoque_lotes','estoque_itens','item'),
    ('solo_laudos','',''),('solo_amostras','solo_laudos','laudo'),('solo_tratos','',''),
    ('servicos','',''),('servicos_pintura','servicos','servico'),('servicos_ruas','servicos','servico'),('servicos_tempos','servicos','servico'),('pinturas_originais','servicos','servico'),('falhas','',''),('falhas_linhas','servicos','servico'),('servicos_horas','servicos','servico'),
    ('colheitas','',''),('lotes','',''),('animais','',''),('animais_passagens','animais','animal'),('animais_eventos','animais','animal'),('pecuaria_custos','animais_eventos','evento'),('pecuaria_giros','',''),('pecuaria_fotos','animais','dono'),
    ('armazens','',''),('armazens_fichas','armazens','armazem'),('toneis','',''),('tonel_movimentos','toneis','tonel'),('tonel_custos','tonel_movimentos','movimento'),('tonel_precos','toneis','tonel'),('tonel_vendas','tonel_movimentos','movimento'),('ordenhas','',''),
    ('rotinas','',''),('rotinas_feitas','rotinas','rotina'),('ocorrencias','',''),('contas','',''),('anotacoes','','')) v (t, d, c)
$function$;
CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; k text; v_mes text; v_onde text; v_chave text; v_lista jsonb; v_resumo text; u record; v_id bigint; n int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('copia:' || p_empresa));
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'estoque_lotes', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'servicos_ruas', 'falhas', 'falhas_linhas', 'mudas', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas', 'contas', 'anotacoes', 'clientes', 'clientes_contatos', 'contratos', 'parcelas', 'atendimentos', 'suporte_tarefas', 'para_conferir', 'horarios', 'servicos_horas', 'horario_avisos', 'mudancas', 'ordens_produtos'] loop
    v_onde := case t when 'ordens_produtos' then 'exists (select 1 from public.ordens o where o.id = x.ordem and o.empresa = $1)' when 'anotacoes' then 'x.empresa = $1 and x.guardada_em is not null' else 'x.empresa = $1' end;
    v_mes := case when t in ('ordens_custos', 'ordens_produtos') then '(select to_char(o.data, ''YYYY-MM'') from public.ordens o where o.id = x.ordem)'
      when t in ('tonel_custos', 'tonel_vendas') then '(select to_char(m.data, ''YYYY-MM'') from public.tonel_movimentos m where m.id = x.movimento)'
      -- a mãe e a cria têm de voltar juntas
      when t = 'animais' then 'null::text'
      else coalesce((select case when c.data_type = 'date' then format('to_char(x.%I, ''YYYY-MM'')', c.column_name) else format('to_char(x.%I at time zone ''UTC'', ''YYYY-MM'')', c.column_name) end
        from information_schema.columns c where c.table_schema = 'public' and c.table_name = t and c.column_name in ('criado_em', 'em', 'data', 'dia', 'mudou_em') order by array_position(array['criado_em', 'em', 'data', 'dia', 'mudou_em'], c.column_name::text) limit 1), 'null::text') end;
    v_lista := '[]';
    for k in execute format('select distinct %s from public.%I x where %s order by 1 nulls first', v_mes, t, v_onde) using p_empresa loop
      execute format('select jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text) from public.%I x where %s and %s is not distinct from $2', t, v_onde, v_mes) into l using p_empresa, k;
      if l is null then continue; end if;
      v_chave := md5(l::text); n := n + jsonb_array_length(l); v_lista := v_lista || to_jsonb(v_chave);
      insert into public.copias_blocos (empresa, resumo, dados) values (p_empresa, v_chave, l) on conflict do nothing;
    end loop;
    v := v || jsonb_build_object(t, v_lista);
  end loop;
  if n = 0 then return null; end if;
  v_resumo := md5(v::text);
  select id, resumo into u from public.copias_gestao where empresa = p_empresa order by id desc limit 1;
  if u.resumo = v_resumo then
    update public.copias_gestao set ate = now() where id = u.id;
    return u.id;
  end if;
  insert into public.copias_gestao (empresa, resumo, dados, blocos) values (p_empresa, v_resumo, '{}', v) returning id into v_id;
  return v_id;
end $function$;
CREATE OR REPLACE FUNCTION public.devolver_gestao(p_id bigint)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.copias_gestao; t text; n int := 0; m int; d jsonb; v_zera text; v_so text;
begin
  select * into c from public.copias_gestao where id = p_id;
  if not found then raise exception 'COPIA'; end if;
  perform set_config('app.devolve', '1', true);
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'estoque_lotes', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'servicos_ruas', 'falhas', 'falhas_linhas', 'mudas', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas', 'contas', 'anotacoes', 'clientes', 'clientes_contatos', 'contratos', 'parcelas', 'atendimentos', 'suporte_tarefas', 'para_conferir', 'horarios', 'servicos_horas', 'horario_avisos', 'mudancas'] loop
    -- quem saiu do sistema depois da cópia fica em branco, e o que era só dela não volta. Antes, uma pessoa a menos impedia a volta inteira
    select coalesce(string_agg(format(' || case when x ->> %1$L is not null and not exists (select 1 from %2$s w where w.id = (x ->> %1$L)::uuid) then jsonb_build_object(%1$L, null) else ''{}''::jsonb end', a.attname, k.confrelid::regclass), '') filter (where k.confdeltype = 'n'), ''),
      coalesce(string_agg(format(' and (x ->> %1$L is null or exists (select 1 from %2$s w where w.id = (x ->> %1$L)::uuid))', a.attname, k.confrelid::regclass), '') filter (where k.confdeltype = 'c'), '')
      into v_zera, v_so from pg_catalog.pg_constraint k join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
      where k.contype = 'f' and k.conrelid = format('public.%I', t)::regclass and k.confrelid in ('auth.users'::regclass, 'public.perfis'::regclass) and cardinality(k.conkey) = 1;
    -- o cadastro só se liga a quem ainda trabalha no campo
    if t = 'ordens_funcionarios' then v_zera := v_zera || ' || case when x ->> ''usuario'' is not null and not exists (select 1 from public.perfis w where w.id = (x ->> ''usuario'')::uuid and public.trabalha(w.funcao, w.opera)) then ''{"usuario": null}''::jsonb else ''{}''::jsonb end'; end if;
    -- as cópias novas vêm em pedaços; as antigas, inteiras
    for d in select c.dados -> t where c.blocos is null union all select b.dados from jsonb_array_elements_text(c.blocos -> t) with ordinality r(k, n) join public.copias_blocos b on b.empresa = c.empresa and b.resumo = r.k where c.blocos is not null loop
      execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, x%2$s)).* from jsonb_array_elements($1) x where true%3$s on conflict do nothing', t, v_zera, v_so) using d;
      get diagnostics m = row_count; n := n + m;
    end loop;
  end loop;
  return n;
end $function$;
CREATE OR REPLACE FUNCTION public.ordem_salvar(p_id uuid, p jsonb, p_editar boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa text := public.minha_empresa(); v_nome text; o public.ordens; f public.ordens_funcionarios; m public.ordens_equipamentos; i public.ordens_equipamentos;
  v_talhao text; v_existe boolean; v_horas numeric; v_valor numeric := 0; v_litros numeric; v_preco numeric; x jsonb; v_q numeric; a public.ordens; v_antes jsonb; v_esperado numeric; v_mudou boolean; v_etapa text; v_final date; v_local text; v_equipe jsonb; v_dia boolean; v_lotes jsonb; v_ciente text;
begin
  -- na Lista de serviços o operador abre a própria ordem, por ordem_minha
  if v_empresa is null or not (public.mexe_nas_ordens() or coalesce(current_setting('app.lista', true), '') = '1') then raise exception 'OS_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('os:' || v_empresa));
  select * into o from public.ordens where id = p_id;
  v_existe := found;
  if v_existe and o.empresa <> v_empresa then raise exception 'OS_ACESSO'; end if;
  -- a mesma ordem de novo, porque a resposta se perdeu no caminho
  if v_existe and not p_editar then return o.numero; end if;
  if p_editar and not v_existe then raise exception 'OS_SUMIU'; end if;
  -- outra pessoa mudou esta ordem enquanto ela estava aberta na tela. As versões antigas não mandam `visto`, e seguem como eram
  if p_editar and p ? 'visto' and o.mudou_em is distinct from (p ->> 'visto')::timestamptz then raise exception 'OS_MUDOU'; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  -- por dia: sem hora nenhuma, e dá para deixar para quem puder
  v_dia := coalesce((p ->> 'por_dia')::boolean, o.por_dia, false);
  -- aberta: só o começo. fechada: com data e horímetro finais. Sem etapa é a ordem com horários, das versões até a 1.34
  v_etapa := case when p ->> 'etapa' in ('aberta', 'fechada') then p ->> 'etapa' when v_existe and o.aberta then 'aberta' when v_existe and o.horas is not null then 'fechada' end;
  if v_etapa = 'aberta' then p := p || jsonb_build_object('hor_final', p -> 'hor_inicial', 'diesel_gasto', null, 'abastecido', null, 'tanque', null, 'diesel_preco', null); end if;
  if v_etapa is not null then p := p || '{"inicio": "00:00", "fim": "00:00"}'; end if;
  -- o serviço braçal também pode ser fora dos talhões: o silo, a sede, o curral
  v_local := case when p ->> 'campo' = 'local' then coalesce(nullif(left(btrim(coalesce(p ->> 'local', '')), 60), ''), o.local) end;
  v_talhao := coalesce(v_local, public.solo_talhao(v_empresa, p ->> 'campo'));
  if v_talhao is null then raise exception 'SOLO_TALHAO'; end if;
  -- com a pintura programada, a ordem pode ser de um dia que ainda vem
  if (p ->> 'data')::date > current_date + (case when v_etapa = 'aberta' or current_setting('app.programa', true) = '1' then 60 else 1 end) then raise exception 'OS_DATA'; end if;
  if v_etapa = 'fechada' then
    v_final := coalesce((p ->> 'data_final')::date, o.data_final);
    if v_final is null or v_final < (p ->> 'data')::date or v_final > current_date + 1 then raise exception 'OS_FINAL'; end if;
    v_horas := coalesce((p ->> 'hor_final')::numeric - (p ->> 'hor_inicial')::numeric, (p ->> 'horas')::numeric, o.horas);
    if v_dia and v_horas is null then v_horas := null; elsif v_horas is null or v_horas < 0 or v_horas > 5000 then raise exception 'OS_HORAS'; end if;
  end if;
  select * into f from public.ordens_funcionarios where id = (p ->> 'funcionario')::uuid and empresa = v_empresa;
  if not found and not (v_dia and p ->> 'funcionario' is null) then raise exception 'OS_CADASTRO'; end if;
  if p ? 'equipe' then
    if jsonb_typeof(p -> 'equipe') <> 'array' or jsonb_array_length(p -> 'equipe') > 20 then raise exception 'OS_CADASTRO'; end if;
    select nullif(coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'nome', w.nome) order by w.nome), '[]'), '[]') into v_equipe from public.ordens_funcionarios w where w.empresa = v_empresa and w.id is distinct from f.id and (p -> 'equipe') ? w.id::text;
    if coalesce(jsonb_array_length(v_equipe), 0) <> (select count(distinct e) from jsonb_array_elements_text(p -> 'equipe') e where e is distinct from f.id::text) then raise exception 'OS_CADASTRO'; end if;
  else v_equipe := o.equipe; end if;
  if p ->> 'maquina' is not null then
    select * into m from public.ordens_equipamentos where id = (p ->> 'maquina')::uuid and empresa = v_empresa and classe = 'maquina';
    if not found then raise exception 'OS_CADASTRO'; end if;
  end if;
  if p ->> 'implemento' is not null then
    select * into i from public.ordens_equipamentos where id = (p ->> 'implemento')::uuid and empresa = v_empresa and classe = 'implemento';
    if not found then raise exception 'OS_CADASTRO'; end if;
  end if;
  if jsonb_typeof(coalesce(p -> 'produtos', '[]')) <> 'array' or jsonb_array_length(coalesce(p -> 'produtos', '[]')) > 40 then raise exception 'ESTOQUE_VALOR'; end if;
  if not v_dia and p ->> 'tipo' in ('Pulverização', 'Dessecação', 'Aplicação com drone') and jsonb_array_length(coalesce(p -> 'produtos', '[]')) = 0 then raise exception 'OS_PRODUTO'; end if;
  if p ->> 'tanque' is not null and not exists (select 1 from public.estoque_itens where id = (p ->> 'tanque')::uuid and empresa = v_empresa and categoria = 'Combustível' and unidade = 'L') then raise exception 'OS_CADASTRO'; end if;

  if v_existe then
    a := o;
    v_antes := public.ordem_resumo(p_id);
    -- o lote que esta ordem já usava continua sendo o dela
    select jsonb_object_agg(item, lotes) into v_lotes from public.ordens_produtos where ordem = p_id and lotes is not null;
    perform public.estoque_devolve(p_id);
    delete from public.ordens_produtos where ordem = p_id;
    delete from public.ordens_custos where ordem = p_id;
  else
    insert into public.ordens (id, empresa, numero, campo, safra, tipo, data, inicio, fim, funcionario, funcionario_nome, por, por_nome)
    values (p_id, v_empresa, public.ordem_numero(v_empresa), p ->> 'campo', p ->> 'safra', p ->> 'tipo', (p ->> 'data')::date, (p ->> 'inicio')::time, (p ->> 'fim')::time, f.id, coalesce(f.nome, ''), auth.uid(), v_nome);
  end if;
  update public.ordens set campo = p ->> 'campo', tipo = p ->> 'tipo', data = (p ->> 'data')::date, inicio = (p ->> 'inicio')::time, fim = (p ->> 'fim')::time, area = (p ->> 'area')::numeric,
    por_dia = nullif(v_dia, false), falta_produto = case when v_dia and v_etapa = 'aberta' and jsonb_array_length(coalesce(p -> 'produtos', '[]')) = 0 then falta_produto end, funcionario = f.id, funcionario_nome = coalesce(f.nome, ''), maquina = m.id, maquina_nome = coalesce(m.nome, ''), implemento = i.id, implemento_nome = coalesce(i.nome, ''),
    hor_inicial = (p ->> 'hor_inicial')::numeric, hor_final = (p ->> 'hor_final')::numeric, diesel_gasto = (p ->> 'diesel_gasto')::numeric, abastecido = (p ->> 'abastecido')::numeric,
    tanque = (p ->> 'tanque')::uuid, diesel_preco = (p ->> 'diesel_preco')::numeric, observacao = coalesce(p ->> 'observacao', ''), aberta = v_etapa is not distinct from 'aberta', local = v_local, equipe = v_equipe, bracal = case when p ? 'bracal' then (p ->> 'bracal')::boolean else bracal end, prioridade = case when p ? 'prioridade' then (p ->> 'prioridade')::smallint else prioridade end, data_final = v_final, horas = case when v_etapa = 'fechada' then v_horas end, alterado_em = case when v_existe then now() end
  where id = p_id returning * into o;

  for x in select * from jsonb_array_elements(coalesce(p -> 'produtos', '[]')) loop
    v_q := round((x ->> 'quantidade')::numeric, 3);
    if v_q is null or v_q <= 0 then raise exception 'ESTOQUE_VALOR'; end if;
    perform set_config('app.lotes', coalesce(case when x ->> 'lote' is not null then jsonb_build_array(jsonb_build_object('id', x ->> 'lote')) else v_lotes -> (x ->> 'item') end, '[]')::text, true);
    v_valor := v_valor + public.estoque_tira(v_empresa, (x ->> 'item')::uuid, v_q, p_id, o.data, v_nome);
    insert into public.ordens_produtos (ordem, item, nome, unidade, quantidade, lotes) select p_id, id, nome, unidade, v_q, (select mv.lotes from public.estoque_movimentos mv where mv.ordem = p_id and mv.item = (x ->> 'item')::uuid and mv.tipo = 'saida' limit 1) from public.estoque_itens where id = (x ->> 'item')::uuid;
    perform set_config('app.lotes', '', true);
  end loop;
  if o.tanque is not null and o.abastecido > 0 then perform public.estoque_tira(v_empresa, o.tanque, o.abastecido, p_id, o.data, v_nome); end if;
  if v_existe then perform public.ordem_horimetro(a.maquina, a.hor_inicial, a.hor_final); end if;
  if m.id is not null and o.hor_final > coalesce(m.horimetro, 0) then
    perform set_config('app.ordem', '1', true);
    update public.ordens_equipamentos set horimetro = o.hor_final where id = m.id;
    perform set_config('app.ordem', '', true);
  end if;

  -- fim antes do começo é virada de noite
  if v_etapa is null then
    v_horas := extract(epoch from o.fim - o.inicio) / 3600;
    if v_horas < 0 then v_horas := v_horas + 24; end if;
  end if;
  v_horas := coalesce(v_horas, 0);
  v_litros := coalesce(o.diesel_gasto, o.abastecido, 0);
  v_preco := coalesce((select nullif(custo, 0) from public.estoque_itens where id = o.tanque), o.diesel_preco);
  insert into public.ordens_custos (ordem, empresa, horas, mao_obra, diesel, produtos)
  values (p_id, v_empresa, v_horas, public.custo_da_equipe(v_horas, f.id, v_equipe), case when v_litros = 0 then 0 else round(v_litros * v_preco, 2) end, round(v_valor, 2));
  if v_dia then perform public.diaria_ordem(p_id); end if;
  perform public.audita_ordem(case when v_existe then 'alterou' else 'criou' end, 'OS ' || o.numero || ', ' || o.tipo || ' ' || public.onde(v_empresa, o.campo, o.local) || ', em ' || to_char(o.data, 'DD/MM/YYYY'), v_antes, public.ordem_resumo(p_id));

  -- litros abaixo do que o consumo da máquina dá, ou abaixo do que já constava
  v_esperado := case when m.id is not null and m.tipo <> 'Drone' then m.consumo * (o.hor_final - o.hor_inicial) end;
  v_mudou := not v_existe or (o.abastecido, o.diesel_gasto, o.hor_inicial, o.hor_final, o.maquina) is distinct from (a.abastecido, a.diesel_gasto, a.hor_inicial, a.hor_final, a.maquina);
  if v_mudou and o.abastecido < v_esperado - 0.5 then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, abastecido %s L, abaixo do calculado de %s L', o.numero, public.os_num(o.abastecido), public.os_num(v_esperado))); end if;
  if v_mudou and o.diesel_gasto < v_esperado - 0.5 then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, diesel gasto %s L, abaixo do calculado de %s L', o.numero, public.os_num(o.diesel_gasto), public.os_num(v_esperado))); end if;
  if coalesce(o.abastecido, 0) < coalesce(a.abastecido, 0) then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, litros abastecidos baixaram de %s para %s', o.numero, public.os_num(a.abastecido), public.os_num(coalesce(o.abastecido, 0)))); end if;
  if coalesce(o.diesel_gasto, 0) < coalesce(a.diesel_gasto, 0) then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, diesel gasto baixou de %s para %s L', o.numero, public.os_num(a.diesel_gasto), public.os_num(coalesce(o.diesel_gasto, 0)))); end if;
  -- mandou mesmo com aviso: fica o motivo, com nome e hora, e a Diretoria recebe
  v_ciente := nullif(left(btrim(coalesce(p #>> '{ciente,motivo}', '')), 200), '');
  if jsonb_typeof(p #> '{ciente,avisos}') = 'array' and jsonb_array_length(p #> '{ciente,avisos}') between 1 and 20 and v_ciente is not null and (o.ciente -> 'avisos', o.ciente ->> 'motivo') is distinct from (p #> '{ciente,avisos}', v_ciente) then
    update public.ordens set ciente = jsonb_build_object('avisos', (select jsonb_agg(left(e, 200)) from jsonb_array_elements_text(p #> '{ciente,avisos}') e), 'motivo', v_ciente, 'por', v_nome, 'em', now()) where id = p_id returning * into o;
    perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s enviada com aviso. Motivo: %s', o.numero, v_ciente));
    perform public.avisar_adm(v_empresa, 'OS ' || o.numero || ' enviada com aviso', format('%s enviou a OS %s, %s %s. Aviso: %s. Motivo: %s', v_nome, o.numero, o.tipo, public.onde(v_empresa, o.campo, o.local), (select string_agg(e, '; ') from jsonb_array_elements_text(o.ciente -> 'avisos') e), v_ciente), 'geral', v_nome);
  end if;
  return o.numero;
end $function$;
CREATE OR REPLACE FUNCTION public.estoque_mover(p_id uuid, p_item uuid, p_tipo text, p_quantidade numeric, p_valor numeric, p_data date, p_observacao text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); i public.estoque_itens; v_nome text; v_q numeric := round(p_quantidade, 3);
begin
  if v_empresa is null or not public.mexe_nas_ordens() then raise exception 'OS_ACESSO'; end if;
  select * into i from public.estoque_itens where id = p_item and empresa = v_empresa for update;
  if not found then raise exception 'OS_CADASTRO'; end if;
  if exists (select 1 from public.estoque_movimentos where id = p_id) then return; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'OS_DATA'; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  if p_tipo = 'entrada' then
    if v_q is null or v_q <= 0 or p_valor is null or p_valor < 0 then raise exception 'ESTOQUE_VALOR'; end if;
    perform public.estoque_soma(p_item, v_q, p_valor);
  elsif p_tipo = 'ajuste' then
    if v_q is null or v_q < 0 then raise exception 'ESTOQUE_VALOR'; end if;
    v_q := v_q - i.saldo;
    if v_q = 0 then return; end if;
    -- defensivo só aumenta com uma entrada, que tem nota e lote. A contagem devolve no máximo o que outra contagem tirou
    if v_q > 0 and i.ficha is not null and v_q + coalesce((select sum(m.quantidade) from public.estoque_movimentos m where m.item = p_item and m.tipo = 'ajuste' and m.motivo is null), 0) > 0 then raise exception 'ESTOQUE_SOBE'; end if;
    update public.estoque_itens set saldo = saldo + v_q where id = p_item;
  else raise exception 'ESTOQUE_VALOR'; end if;
  insert into public.estoque_movimentos (id, empresa, item, tipo, quantidade, valor, data, observacao, por_nome) values (p_id, v_empresa, p_item, p_tipo, v_q, case p_tipo when 'entrada' then p_valor else i.custo end, p_data, coalesce(p_observacao, ''), v_nome);
  perform public.solo_audita('alterou', 'Estoque de ' || i.nome || ': ' || case p_tipo when 'entrada' then 'entrada de ' else 'ajuste de ' end || trim_scale(v_q) || ' ' || i.unidade);
  if v_q < 0 then perform public.audita_ordem('sinalizado', format('Sinalizado: estoque de %s diminuído à mão, de %s para %s %s. Motivo: %s', i.nome, public.os_num(i.saldo), public.os_num(i.saldo + v_q), i.unidade, coalesce(nullif(p_observacao, ''), 'não informado'))); end if;
end $function$;
CREATE OR REPLACE FUNCTION public.estoque_desfazer(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); m public.estoque_movimentos; i public.estoque_itens;
begin
  if v_empresa is null or not public.mexe_nas_ordens() then raise exception 'OS_ACESSO'; end if;
  select * into m from public.estoque_movimentos where id = p_id and empresa = v_empresa and tipo = 'entrada';
  if not found then raise exception 'OS_CADASTRO'; end if;
  select * into i from public.estoque_itens where id = m.item for update;
  if exists (select 1 from public.estoque_lotes where id = p_id and saldo < quantidade) then raise exception 'ESTOQUE_LOTE_USADO'; end if;
  delete from public.estoque_movimentos where id = p_id;
  if not found then return; end if;
  if i.saldo < m.quantidade then raise exception 'ESTOQUE_FALTA|%|%|%', i.nome, trim_scale(i.saldo), i.unidade; end if;
  update public.estoque_itens set saldo = saldo - m.quantidade, custo = case when saldo > m.quantidade then greatest(0, (saldo * custo - m.quantidade * m.valor) / (saldo - m.quantidade)) else custo end where id = i.id;
  perform public.solo_audita('excluiu', 'Entrada de ' || trim_scale(m.quantidade) || ' ' || i.unidade || ' de ' || i.nome);
  perform public.audita_ordem('sinalizado', format('Sinalizado: entrada de %s %s de %s, de %s, foi desfeita', public.os_num(m.quantidade), i.unidade, i.nome, to_char(m.data, 'DD/MM/YYYY')));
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
    if exists (select 1 from public.animais_eventos where animal = old.id and tipo <> 'chegada') or exists (select 1 from public.ordenhas where animal = old.id) then raise exception 'PEC_HISTORICO'; end if;
    perform public.solo_audita('excluiu', 'Animal ' || old.numero); return old;
  end if;
  new.numero := btrim(new.numero); new.nome := btrim(new.nome); new.raca := btrim(new.raca);
  new.oficial := upper(regexp_replace(coalesce(new.oficial, ''), '[^0-9A-Za-z]', '', 'g'));
  if new.oficial <> '' and (tg_op = 'INSERT' or new.oficial <> old.oficial) then
    select a.numero || case when a.nome <> '' then ', ' || a.nome else '' end || case when a.situacao <> 'ativo' then ' (já saiu do rebanho)' else '' end into v_que from public.animais a where a.empresa = new.empresa and a.oficial = new.oficial and a.id <> new.id;
    if found then raise exception 'PEC_OFICIAL|%', v_que; end if;
  end if;
  if new.nascimento > current_date + 1 then raise exception 'PEC_DATA'; end if;
  if new.mae is not null and (new.mae = new.id or not exists (select 1 from public.animais where id = new.mae and empresa = new.empresa and sexo = 'F')) then raise exception 'PEC_MAE'; end if;
  if new.pai is not null and (tg_op = 'INSERT' or new.pai is distinct from old.pai) and (new.pai = new.id or not exists (select 1 from public.animais where id = new.pai and empresa = new.empresa and sexo = 'M')) then raise exception 'PEC_PAI'; end if;
  new.pai_nome := case when new.pai is null then nullif(btrim(new.pai_nome), '') end;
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
    v_que := case when new.numero <> old.numero then ', agora ' || new.numero when new.oficial <> old.oficial then case when new.oficial = '' then ', sem número oficial' else ', número oficial ' || new.oficial end when new.curral <> old.curral then ', foi para ' || v_curral when new.lote is distinct from old.lote then coalesce(', foi para o lote ' || (select nome from public.lotes where id = new.lote), ', saiu do lote') else '' end;
    perform public.solo_audita('alterou', 'Animal ' || old.numero || v_que);
  end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.pecuaria_evento(p_id uuid, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); v_ed boolean := coalesce(public.pecuaria_cuida(), false); a public.animais; l public.lotes; i public.estoque_itens;
  v_tipo text := p ->> 'tipo'; v_data date := (p ->> 'data')::date; v_q numeric := round((p ->> 'quantidade')::numeric, 3); v_texto text := left(btrim(coalesce(p ->> 'texto', '')), 1000);
  v_leite date; v_carne date; v_nome text; v_alvo text; v_curral text; v_valor numeric; v_unidade text := ''; v_venda numeric := round((p ->> 'venda')::numeric, 2); v_compra numeric; v_proxima date := (p ->> 'proxima')::date; v_saude text := p ->> 'saude'; v_antes numeric;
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
    if v_tipo in ('peso', 'prenhez', 'parto', 'cobertura', 'chegada') then raise exception 'PEC_VALOR'; end if;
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
  elsif v_tipo = 'cobertura' then
    if a.sexo <> 'F' then raise exception 'PEC_VALOR'; end if;
  elsif v_tipo = 'chegada' then
    if v_texto = '' then raise exception 'PEC_TEXTO'; end if;
    if exists (select 1 from public.animais_eventos where animal = a.id and tipo = 'chegada') then raise exception 'PEC_CHEGADA'; end if;
    v_compra := round((p ->> 'compra')::numeric, 2);
    if v_compra < 0 then raise exception 'PEC_VALOR'; end if;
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
  if v_valor is not null or v_venda is not null or v_compra is not null then insert into public.pecuaria_custos (evento, empresa, valor, venda, compra) values (p_id, v_empresa, v_valor, v_venda, v_compra); end if;
  perform set_config('app.pecuaria', '', true);
  perform public.solo_audita('acesso', format('%s, %s: %s', case v_tipo when 'peso' then 'Pesagem' when 'saude' then 'Saúde' when 'vacina' then 'Vacina' when 'medicacao' then 'Medicação' when 'receita' then 'Receita' when 'prenhez' then 'Prenhez' when 'parto' then 'Parto' when 'baixa' then 'Baixa' when 'cobertura' then 'Inseminação ou cobertura' when 'chegada' then 'Chegada' else 'Anotação' end, v_alvo, case when v_tipo = 'peso' then public.os_num(v_q) || ' kg' else v_texto end));
end $function$;
CREATE OR REPLACE FUNCTION public.rotina_diaria()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e record;
begin
  for e in select codigo from public.empresas where codigo <> 'syncronag' loop
    -- o problema de uma empresa não pode deixar as outras sem cópia
    begin perform public.copiar_mapas(e.codigo, 'diaria'); exception when others then raise warning 'cópia de %: %', e.codigo, sqlerrm; end;
    begin perform public.copiar_gestao(e.codigo); exception when others then raise warning 'cópia da gestão de %: %', e.codigo, sqlerrm; end;
  end loop;
  delete from public.copias where ate < now() - interval '14 days';
  delete from public.copias_gestao where ate < now() - interval '14 days';
  -- os pedaços que nenhuma cópia usa mais
  delete from public.copias_blocos b where not exists (select 1 from public.copias_gestao g, jsonb_each(g.blocos) t where g.empresa = b.empresa and t.value ? b.resumo);
  delete from public.maps_lixeira where em < now() - interval '30 days';
  -- celular que descarregou ou sumiu no meio do serviço
  update public.servicos set status = 'parado', mudou_em = now() where status = 'andando' and mudou_em < now() - interval '6 hours';
  delete from public.servicos_posicao where mudou_em < now() - interval '1 hour';
  delete from public.visitas_erros where em < now() - interval '1 day';
  delete from public.erros where ultimo < now() - interval '30 days';
  begin perform public.lista_encerra(); exception when others then raise warning 'lista de serviços: %', sqlerrm; end;
  begin perform public.pecuaria_avisar(); exception when others then raise warning 'avisos da pecuária: %', sqlerrm; end;
  -- telefone e e-mail de quem pediu só servem para devolver o acesso
  delete from public.recuperacoes where coalesce(respondido_em, em) < now() - interval '30 days';
  delete from public.servicos_apagados where em < now() - interval '90 days';
  delete from public.talhoes_fechados where ate < now() - interval '30 days';
  delete from public.entregas where usada_em < now() - interval '60 days';
end $function$;

commit;
