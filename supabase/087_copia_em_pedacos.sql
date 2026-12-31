-- A cópia da madrugada em pedaços, e as ordens que mudaram desde a última vez.
-- Antes, a cópia juntava a fazenda inteira na memória: com 2 anos de uso de uma fazenda grande, faltou memória e o banco caiu (medido em cópia de teste).
begin;

-- 1. Um pedaço por tabela e por mês. Mês que não mudou é guardado uma vez só, e serve a todas as cópias.
create table public.copias_blocos (
  empresa text not null references public.empresas (codigo) on delete cascade,
  resumo text not null,
  dados jsonb not null,
  primary key (empresa, resumo)
);
alter table public.copias_blocos enable row level security;
revoke all on public.copias_blocos from anon, authenticated;
grant select, insert, update, delete on public.copias_blocos to service_role;
-- nulo: cópia de antes, inteira em `dados`
alter table public.copias_gestao add column blocos jsonb;

create or replace function public.copiar_gestao(p_empresa text) returns bigint language plpgsql security definer set search_path to '' as $function$
declare v jsonb := '{}'; l jsonb; t text; k text; v_mes text; v_onde text; v_chave text; v_lista jsonb; v_resumo text; u record; v_id bigint; n int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('copia:' || p_empresa));
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'servicos_ruas', 'falhas', 'falhas_linhas', 'mudas', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas', 'contas', 'anotacoes', 'clientes', 'clientes_contatos', 'contratos', 'parcelas', 'atendimentos', 'suporte_tarefas', 'para_conferir', 'horarios', 'servicos_horas', 'horario_avisos', 'mudancas', 'ordens_produtos'] loop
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

-- a cópia inteira de novo, para baixar os dados de um cliente
create function public.gestao_dados(p_id bigint) returns jsonb language sql stable security definer set search_path to '' as $$
  select case when g.blocos is null then g.dados else (select jsonb_object_agg(t.key, coalesce((select jsonb_agg(e.value order by r.n) from jsonb_array_elements_text(t.value) with ordinality r(k, n) join public.copias_blocos b on b.empresa = g.empresa and b.resumo = r.k cross join lateral jsonb_array_elements(b.dados) e), '[]')) from jsonb_each(g.blocos) t) end
  from public.copias_gestao g where g.id = p_id
$$;
revoke all on function public.gestao_dados(bigint) from public, anon, authenticated;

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
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'servicos_ruas', 'falhas', 'falhas_linhas', 'mudas', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas', 'contas', 'anotacoes', 'clientes', 'clientes_contatos', 'contratos', 'parcelas', 'atendimentos', 'suporte_tarefas', 'para_conferir', 'horarios', 'servicos_horas', 'horario_avisos', 'mudancas'] loop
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

CREATE OR REPLACE FUNCTION public.dados_do_cliente(p_empresa text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u public.perfis := public.do_suporte(); v_id bigint;
begin
  if not public.sou_dev() or p_empresa = 'syncronag' then raise exception 'SUPORTE_ACESSO'; end if;
  v_id := public.copiar_gestao(p_empresa);
  -- fazenda grande não cabe em uma resposta só: a cópia completa do aplicativo baixa em partes
  if (select sum(pg_column_size(dados)) from public.copias_blocos where empresa = p_empresa) > 15000000 then raise exception 'DADOS_GRANDE'; end if;
  perform public.suporte_audita(u, 'Baixou todos os dados de ' || public.empresa_nome(p_empresa));
  return jsonb_build_object('empresa', (select to_jsonb(e) - 'observacoes' - 'etapa' - 'etapa_desde' - 'adm_edita' from public.empresas e where codigo = p_empresa), 'mapas', (select coalesce(jsonb_agg(jsonb_build_object('tipo', kind, 'dados', data)), '[]') from public.maps_items where empresa = p_empresa and not deleted), 'locais', (select coalesce(jsonb_agg(jsonb_build_object('tipo', kind, 'dados', data)), '[]') from public.maps_plugin_items where empresa = p_empresa and not deleted), 'gestao', public.gestao_dados(v_id) - array['clientes', 'clientes_contatos', 'contratos', 'parcelas', 'atendimentos', 'suporte_tarefas']);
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
  delete from public.entregas where usada_em < now() - interval '60 days';
end $function$;

-- 2. O aplicativo pergunta só o que mudou desde a última vez, em vez de baixar todas as ordens de novo.
-- Vazio nas ordens de antes: nenhuma linha que já existe é alterada.
alter table public.ordens add column mudou_em timestamptz;
alter table public.ordens_custos add column mudou_em timestamptz;
create function public.marca_mudanca() returns trigger language plpgsql set search_path to '' as $$ begin new.mudou_em := now(); return new; end $$;
create trigger ordens_z_mudou before insert or update on public.ordens for each row execute function public.marca_mudanca();
-- o salário novo muda o custo de ordens antigas sem mexer na ordem
create trigger ordens_custos_z_mudou before insert or update on public.ordens_custos for each row execute function public.marca_mudanca();
create index ordens_mudou on public.ordens (empresa, mudou_em) where mudou_em is not null;
create index ordens_custos_mudou on public.ordens_custos (empresa, mudou_em) where mudou_em is not null;
commit;
