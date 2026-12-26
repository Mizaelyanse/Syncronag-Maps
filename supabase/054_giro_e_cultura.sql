-- Giro dos animais entre as áreas do curral, e a cultura do silo de colheita. Rodar depois de 053.
begin;
alter table public.toneis add column cultura text check (length(cultura) <= 60);
grant insert (cultura), update (cultura) on public.toneis to authenticated;
-- cabeças do lote que estão fora do lugar dele: área do mapa e quantas
alter table public.lotes add column fora jsonb not null default '{}';
create table public.pecuaria_giros (
  id uuid primary key, empresa text not null references public.empresas (codigo) on delete cascade, curral text not null,
  de text, para text not null, de_nome text not null default '', para_nome text not null, quantidade int not null check (quantidade > 0),
  por uuid references auth.users (id) on delete set null, por_nome text not null default '', criado_em timestamptz not null default now()
);
create index pecuaria_giros_curral on public.pecuaria_giros (empresa, curral, criado_em);
create index pecuaria_giros_por on public.pecuaria_giros (por);
alter table public.pecuaria_giros enable row level security;
revoke all on public.pecuaria_giros from anon, authenticated;
grant select on public.pecuaria_giros to authenticated;
grant select, insert, update, delete on public.pecuaria_giros to service_role;
create policy "ve" on public.pecuaria_giros for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.pecuaria_ve()));
alter publication supabase_realtime add table public.pecuaria_giros;

-- Move animais de uma área para outra. p_cabecas: lote e quantas, dos que não têm cadastro
create function public.pecuaria_girar(p_id uuid, p_curral text, p_de text, p_para text, p_animais uuid[] default '{}', p_cabecas jsonb default '{}') returns void language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); v_nome text; v_para text; v_de text; v_total int := 0; v_n int; v_tem int; k record; l public.lotes; v_lotes uuid[] := '{}'; v_fora jsonb; v_id uuid;
begin
  if v_empresa is null or not coalesce(public.pecuaria_lanca(), false) then raise exception 'PEC_ACESSO'; end if;
  if exists (select 1 from public.pecuaria_giros where id = p_id) then return; end if;
  if public.curral_nome(v_empresa, p_curral) is null then raise exception 'PEC_CURRAL'; end if;
  if p_para is null or p_para is not distinct from p_de then raise exception 'PEC_LUGAR'; end if;
  select coalesce(nullif(btrim(data ->> 'name'), ''), 'outra área') into v_para from public.maps_plugin_items where empresa = v_empresa and kind = 'places' and id = p_para and not deleted and data ->> 'farmId' = p_curral and data -> 'geometry' ->> 'type' = 'Polygon' and data ->> 'type' not in ('represa', 'mata');
  if not found then raise exception 'PEC_LUGAR'; end if;
  select coalesce(nullif(btrim(data ->> 'name'), ''), 'outra área') into v_de from public.maps_plugin_items where empresa = v_empresa and kind = 'places' and id = p_de;
  -- um giro por vez em cada curral
  perform pg_advisory_xact_lock(hashtext(v_empresa || p_curral));
  perform set_config('app.pecuaria', '1', true);
  if cardinality(p_animais) > 0 then
    -- quem está em lote e sem lugar próprio está onde o lote está
    with quem as (select a.id, a.lote, o.area casa from public.animais a left join public.lotes o on o.id = a.lote where a.id = any(p_animais) and a.empresa = v_empresa and a.curral = p_curral and a.situacao = 'ativo' and coalesce(a.area, o.area) is not distinct from p_de),
      foi as (update public.animais a set area = case when quem.casa = p_para then null else p_para end from quem where a.id = quem.id returning a.lote)
    select count(*), coalesce(array_agg(distinct lote) filter (where lote is not null), '{}') into v_total, v_lotes from foi;
    if v_total <> (select count(distinct x) from unnest(p_animais) x) then raise exception 'PEC_MUDOU'; end if;
  end if;
  for k in select key::uuid id, value::int n from jsonb_each_text(coalesce(p_cabecas, '{}')) loop
    if k.n is null or k.n < 1 then raise exception 'PEC_VALOR'; end if;
    select * into l from public.lotes where id = k.id and empresa = v_empresa and curral = p_curral and ativo for update;
    if not found then raise exception 'PEC_SUMIU'; end if;
    v_n := (select coalesce(sum(value::int), 0) from jsonb_each_text(l.fora));
    v_tem := case when l.area is not distinct from p_de then l.cabecas - v_n else coalesce((l.fora ->> p_de)::int, 0) end;
    if v_tem < k.n then raise exception 'PEC_MUDOU'; end if;
    v_fora := l.fora;
    if l.area is distinct from p_de then v_fora := case when v_tem = k.n then v_fora - p_de else v_fora || jsonb_build_object(p_de, v_tem - k.n) end; end if;
    if l.area is distinct from p_para then v_fora := v_fora || jsonb_build_object(p_para, coalesce((v_fora ->> p_para)::int, 0) + k.n); end if;
    update public.lotes set fora = v_fora where id = l.id;
    v_total := v_total + k.n; v_lotes := v_lotes || l.id;
  end loop;
  if v_total = 0 then raise exception 'PEC_VALOR'; end if;
  -- foram todos: o lugar do lote passa a ser o novo
  foreach v_id in array v_lotes loop
    update public.lotes o set area = p_para, fora = '{}' where o.id = v_id and o.area is distinct from p_para
      and o.cabecas = coalesce((o.fora ->> p_para)::int, 0) and not exists (select 1 from public.animais a where a.lote = o.id and a.situacao = 'ativo' and a.area is distinct from p_para);
    if found then update public.animais set area = null where lote = v_id and situacao = 'ativo'; end if;
  end loop;
  perform set_config('app.pecuaria', '', true);
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.pecuaria_giros (id, empresa, curral, de, para, de_nome, para_nome, quantidade, por, por_nome) values (p_id, v_empresa, p_curral, p_de, p_para, left(coalesce(v_de, ''), 80), left(v_para, 80), v_total, auth.uid(), v_nome);
  perform public.solo_audita('acesso', format('Giro de %s %s%s para %s', v_total, case when v_total = 1 then 'animal' else 'animais' end, coalesce(', de ' || v_de, ''), v_para));
end $$;
revoke execute on function public.pecuaria_girar(uuid, text, text, text, uuid[], jsonb) from public, anon;
grant execute on function public.pecuaria_girar(uuid, text, text, text, uuid[], jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.lotes_registro()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_curral text;
begin
  -- baixa ou correção: não pode haver mais cabeças fora do que o lote tem
  if tg_op = 'UPDATE' and new.cabecas < old.cabecas and new.fora <> '{}' then
    declare v_sobra int := (select sum(value::int) from jsonb_each_text(new.fora)) - new.cabecas; r record;
    begin
      for r in select key, value::int n from jsonb_each_text(new.fora) order by value::int desc loop
        exit when v_sobra <= 0;
        new.fora := case when r.n <= v_sobra then new.fora - r.key else new.fora || jsonb_build_object(r.key, r.n - v_sobra) end; v_sobra := v_sobra - r.n;
      end loop;
    end;
  end if;
  if auth.uid() is null or current_setting('app.pecuaria', true) = '1' then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if exists (select 1 from public.animais_eventos where lote = old.id) or exists (select 1 from public.ordenhas where lote = old.id) or exists (select 1 from public.tonel_movimentos where lote = old.id) then raise exception 'PEC_HISTORICO'; end if;
    perform public.solo_audita('excluiu', 'Lote ' || old.nome); return old;
  end if;
  new.nome := btrim(new.nome);
  v_curral := public.curral_nome(new.empresa, new.curral);
  if v_curral is null then raise exception 'PEC_CURRAL'; end if;
  if tg_op = 'INSERT' then
    if (select count(*) from public.lotes where empresa = new.empresa) >= 500 then raise exception 'PEC_LIMITE'; end if;
    perform public.solo_audita('criou', format('Lote %s, %s', new.nome, v_curral));
  elsif new is distinct from old then
    -- mudou o lugar do lote: vão todos
    if (new.curral, new.area) is distinct from (old.curral, old.area) then new.fora := '{}'; end if;
    if not new.ativo and old.ativo and (new.cabecas > 0 or exists (select 1 from public.animais where lote = new.id and situacao = 'ativo')) then raise exception 'PEC_CHEIO'; end if;
    perform public.solo_audita('alterou', format('Lote %s%s%s', old.nome, case when new.nome <> old.nome then ', agora ' || new.nome when new.curral <> old.curral then ', foi para ' || v_curral when new.ativo <> old.ativo then case when new.ativo then ', reaberto' else ', encerrado' end else '' end, case when new.cabecas <> old.cabecas then format(', de %s para %s cabeças', old.cabecas, new.cabecas) else '' end));
  end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.lotes_mudou()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if current_setting('app.pecuaria', true) = '1' then return null; end if;
  perform set_config('app.pecuaria', '1', true);
  update public.animais set curral = new.curral, area = null where lote = new.id and situacao = 'ativo';
  perform set_config('app.pecuaria', '', true);
  return null;
end $function$;
drop trigger lotes_mudou on public.lotes;
create trigger lotes_mudou after update of curral, area on public.lotes for each row when ((new.curral, new.area) is distinct from (old.curral, old.area)) execute function public.lotes_mudou();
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
  -- quem entra em um lote vai para onde o lote está; depois, o giro pode mudar o lugar
  if new.lote is not null and (tg_op = 'INSERT' or new.lote is distinct from old.lote) then new.area := null; end if;
  if tg_op = 'INSERT' then
    if (select count(*) from public.animais where empresa = new.empresa) >= 20000 then raise exception 'PEC_LIMITE'; end if;
    perform public.solo_audita('criou', format('Animal %s, %s', new.numero, v_curral));
  elsif new is distinct from old then
    v_que := case when new.numero <> old.numero then ', agora ' || new.numero when new.curral <> old.curral then ', foi para ' || v_curral when new.lote is distinct from old.lote then coalesce(', foi para o lote ' || (select nome from public.lotes where id = new.lote), ', saiu do lote') else '' end;
    perform public.solo_audita('alterou', 'Animal ' || old.numero || v_que);
  end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas'] loop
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
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas'] loop
    -- quem registrou pode já ter saído do sistema
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, case when x ? ''por'' and not exists (select 1 from auth.users w where w.id = (x ->> ''por'')::uuid) then x || ''{"por":null}'' else x end)).* from jsonb_array_elements($1) x on conflict do nothing', t) using c.dados -> t;
    get diagnostics m = row_count; n := n + m;
  end loop;
  return n;
end $function$;
CREATE OR REPLACE FUNCTION public.limpar_exclusoes()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p record; e record; v_validos text[]; v_marca text;
begin
  for e in select codigo from public.empresas where excluida and excluir_em <= now() and codigo <> 'syncronag' loop
    begin
      delete from public.pedidos where empresa = e.codigo;
      delete from public.auditoria_selos where empresa = e.codigo;
      delete from public.auditoria where empresa = e.codigo;
      delete from public.avisos where empresa = e.codigo;
      delete from public.maps_plugin_items where empresa = e.codigo;
      delete from public.maps_items where empresa = e.codigo;
      delete from public.plugins where empresa = e.codigo;
      delete from auth.users where id in (select id from public.perfis where empresa = e.codigo);
      delete from public.empresas where codigo = e.codigo;
    exception when others then raise warning 'exclusão de %: %', e.codigo, sqlerrm; end;
  end loop;

  for p in select * from public.perfis where excluir_em <= now() or vence_em <= now() loop
    begin
      -- o histórico da empresa continua, sem o nome da pessoa
      select coalesce(array_agg(s.codigo), '{}') into v_validos from public.auditoria_selos s, lateral public.auditoria_resumida(s.empresa, s.de, s.ate) c where s.empresa = p.empresa and c.hash = s.hash;
      v_marca := p.nome || ' (' || p.login || ')';
      update public.auditoria set alvo = replace(replace(alvo, 'Usuário ' || v_marca, 'Usuário excluído'), v_marca, 'usuário excluído') where empresa = p.empresa and position(v_marca in alvo) > 0;
      update public.auditoria set por = null, por_nome = 'Usuário excluído',
        antes = case when tipo = 'acesso' then null else antes end, depois = case when tipo = 'acesso' then null else depois end
        where empresa = p.empresa and por = p.id;
      update public.pedidos set perfil_nome = 'Usuário excluído', motivo = '' where perfil = p.id;
      update public.pedidos set por = null, por_nome = 'Usuário excluído' where por = p.id;
      update public.ordens set por = null, por_nome = 'Usuário excluído' where por = p.id;
      -- estes guardam só o nome: não mexe se outra pessoa da empresa se chama igual
      if not exists (select 1 from public.perfis x where x.empresa = p.empresa and x.nome = p.nome and x.id <> p.id) then
        update public.estoque_movimentos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.tonel_movimentos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.animais_eventos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.pecuaria_giros set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.ordenhas set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.solo_laudos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.tvs set ligada_por = 'Usuário excluído' where empresa = p.empresa and ligada_por = p.nome;
      end if;
      update public.auditoria_selos s set hash = c.hash, nota = 'Selo refeito em ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || ': o nome de uma pessoa saiu por exclusão de dados. O restante não mudou.'
        from public.auditoria_selos b, lateral public.auditoria_resumida(b.empresa, b.de, b.ate) c
        where b.codigo = s.codigo and s.codigo = any (v_validos) and c.hash <> s.hash;
      delete from auth.users where id = p.id;
    exception when others then raise warning 'exclusão do perfil %: %', p.id, sqlerrm; end;
  end loop;
end $function$;
commit;
