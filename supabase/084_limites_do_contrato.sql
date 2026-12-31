-- Limites do contrato: espaço, área, pessoas e, na Pecuária, cabeças. Máquina não tem limite. O sistema sugere pelo porte, o suporte muda, e o cliente é avisado antes de passar.
alter table public.portes add column if not exists gb numeric;
update public.portes p set gb = v.gb from (values ('pequeno', 2), ('medio1', 3), ('medio2', 5), ('grande', 10), ('muito', 20), ('especial', 30), ('g150', 1), ('g500', 2), ('g2000', 3), ('g5000', 5), ('g9999', 10)) v (codigo, gb) where p.codigo = v.codigo and p.gb is null;
drop function if exists public.portes_lista();
create function public.portes_lista() returns table (codigo text, setor text, nome text, ordem smallint, ate int, maquinas int, pessoas int, horas_mes int, gb numeric) language sql stable security definer set search_path to '' as $$ select p.codigo, p.setor, p.nome, p.ordem, p.ate, p.maquinas, p.pessoas, p.horas_mes, p.gb from public.portes p where public.meu_papel() = 'SUPORTE' order by p.setor, p.ordem $$;
revoke all on function public.portes_lista() from public, anon; grant execute on function public.portes_lista() to authenticated;
/* o que o suporte definiu na mão: area, pessoas, cabecas, gb. O que não está aqui vem do porte */
alter table public.clientes add column if not exists limites jsonb not null default '{}';
create table if not exists public.limites_estado (empresa text primary key references public.empresas (codigo) on delete cascade, avisados jsonb not null default '{}', itens jsonb not null default '[]', passou_em timestamptz, prazo timestamptz, travado_em timestamptz, segurado text not null default '', mudou_em timestamptz not null default now());
alter table public.limites_estado enable row level security; revoke all on public.limites_estado from anon, authenticated; grant select on public.limites_estado to authenticated;
drop policy if exists "suporte" on public.limites_estado; create policy "suporte" on public.limites_estado for select using ((select public.meu_papel()) = 'SUPORTE');
create table if not exists public.suporte_ajustes (chave text primary key, valor text not null, por_nome text not null default '', em timestamptz not null default now());
alter table public.suporte_ajustes enable row level security; revoke all on public.suporte_ajustes from anon, authenticated;
insert into public.suporte_ajustes (chave, valor) values ('servidor', 'gratis') on conflict do nothing;

create or replace function public.limites_de(p_empresa text) returns jsonb language sql stable security definer set search_path to '' as $$
  with porte as (select string_to_array(coalesce(nullif((select c.porte from public.contratos c where c.empresa = p_empresa and c.cancelado_em is null order by c.inicio desc limit 1), ''), (select k.porte from public.clientes k where k.empresa = p_empresa), ''), '+') l)
  select jsonb_build_object('gb', 5) || jsonb_strip_nulls((select jsonb_build_object('area', max(p.ate) filter (where p.setor = 'lavoura'), 'cabecas', max(p.ate) filter (where p.setor = 'pecuaria'), 'pessoas', max(p.pessoas), 'gb', sum(p.gb)) from public.portes p, porte where p.codigo = any (porte.l)))
    || coalesce((select jsonb_strip_nulls(k.limites) from public.clientes k where k.empresa = p_empresa), '{}')
$$;
/* PDFs e fotos da fazenda, nos dois lugares. O que o suporte anexa não conta para o cliente */
create or replace function public.espaco_fazenda(p_empresa text) returns bigint language sql stable security definer set search_path to '' as $$
  select coalesce((select sum((o.metadata ->> 'size')::bigint) from storage.objects o where o.bucket_id = 'arquivos' and o.path_tokens[2] = p_empresa and o.path_tokens[1] in ('laudo', 'nota')), 0)::bigint
    + coalesce((select sum(octet_length(a.pdf)) from public.solo_arquivos a join public.solo_laudos l on l.id = a.laudo where l.empresa = p_empresa and a.caminho is null), 0)::bigint
    + coalesce((select sum(length(dados) * 3 / 4) from public.anotacoes_arquivos where empresa = p_empresa and caminho is null), 0)::bigint
$$;
create or replace function public.espaco_cheio(p_empresa text) returns boolean language sql stable security definer set search_path to '' as $$ select public.espaco_fazenda(p_empresa) >= (public.limites_de(p_empresa) ->> 'gb')::numeric * 1e9 $$;
create or replace function public.limite_travado() returns boolean language sql stable security definer set search_path to '' as $$ select exists (select 1 from public.perfis p join public.limites_estado x on x.empresa = p.empresa where p.id = (select auth.uid()) and p.papel <> 'SUPORTE' and x.travado_em is not null) $$;
create or replace function public.limites_uso(p_empresa text) returns table (item text, uso numeric, teto numeric) language sql stable security definer set search_path to '' as $$
  with l as (select public.limites_de(p_empresa) j) select v.item, v.uso, (l.j ->> v.item)::numeric * case v.item when 'gb' then 1e9 else 1 end from l, lateral (values
    ('gb', public.espaco_fazenda(p_empresa)::numeric),
    ('area', coalesce((select round(sum(public.area_ha(m.data -> 'geometry'))::numeric, 1) from public.maps_items m where m.empresa = p_empresa and m.kind = 'fields' and not m.deleted and m.data ->> 'arquivado' is null and jsonb_typeof(m.data -> 'geometry' -> 'coordinates') = 'array'), 0)),
    ('pessoas', (select count(*) from public.perfis p where p.empresa = p_empresa and p.funcao <> 'VISITANTE' and p.excluir_em is null)::numeric),
    ('cabecas', ((select count(*) from public.animais a where a.empresa = p_empresa and a.baixa_em is null) + coalesce((select sum(t.cabecas) from public.lotes t where t.empresa = p_empresa and t.ativo), 0))::numeric)) v (item, uso)
$$;
create or replace function public.limite_texto(p_item text, p_n numeric) returns text language sql immutable set search_path to '' as $$
  select case p_item when 'gb' then replace(trim(to_char(p_n / 1e9, 'FM999990.0')), '.', ',') || ' GB' when 'area' then to_char(ceil(p_n), 'FM999999') || ' ha' when 'pessoas' then p_n::int || case p_n when 1 then ' pessoa' else ' pessoas' end else p_n::int || case p_n when 1 then ' cabeça' else ' cabeças' end end
$$;

/* confere uma fazenda: avisa em 80%, dá 24 horas quando passa, e libera sozinho quando volta. A área tem 1% de folga, que é o arredondamento do desenho */
create or replace function public.limites_conferir(p_empresa text) returns void language plpgsql security definer set search_path to '' as $$
declare x public.limites_estado; r record; v_mais jsonb := '[]'; v_perto text[] := '{}'; v_avisados jsonb; v_nome text; v_txt text; v_bloqueia boolean;
begin
  if p_empresa = 'syncronag' or not exists (select 1 from public.empresas where codigo = p_empresa and not excluida) then return; end if;
  insert into public.limites_estado (empresa) values (p_empresa) on conflict do nothing;
  select * into x from public.limites_estado where empresa = p_empresa for update; v_avisados := x.avisados; v_nome := public.empresa_nome(p_empresa);
  for r in select * from public.limites_uso(p_empresa) where teto > 0 loop
    if r.uso > (r.teto * case r.item when 'area' then 1.01 else 1 end) then v_mais := v_mais || jsonb_build_object('item', r.item, 'uso', r.uso, 'teto', r.teto);
    elsif r.uso >= r.teto * 0.8 and not v_avisados ? r.item then v_perto := v_perto || format('%s de %s', public.limite_texto(r.item, r.uso), public.limite_texto(r.item, r.teto)); v_avisados := v_avisados || jsonb_build_object(r.item, now());
    elsif r.uso < r.teto * 0.7 then v_avisados := v_avisados - r.item; end if;
  end loop;
  if cardinality(v_perto) > 0 then
    v_txt := 'Já usou ' || array_to_string(v_perto, ', ') || '. Para aumentar, fale com o suporte.';
    perform public.avisar_adm(p_empresa, 'Você está chegando perto do seu limite', v_txt, 'geral', 'Syncronag Maps'); perform public.avisar_editor(p_empresa, 'Você está chegando perto do seu limite', v_txt, 'Syncronag Maps');
    insert into public.suporte_tarefas (empresa, tipo, texto, para, chave) values (p_empresa, 'ligar', 'Perto do limite: ' || array_to_string(v_perto, ', '), (now() at time zone 'America/Sao_Paulo')::date, 'limite80:' || p_empresa || ':' || to_char(now(), 'YYYYMMDDHH24MI')) on conflict (chave) do nothing;
  end if;
  if jsonb_array_length(v_mais) = 0 then
    if x.travado_em is not null then
      perform public.avisar_adm(p_empresa, 'Tudo liberado', 'A fazenda voltou ao limite do contrato, e o sistema voltou ao normal.', 'geral', 'Syncronag Maps'); perform public.avisar_editor(p_empresa, 'Tudo liberado', 'A fazenda voltou ao limite do contrato, e o sistema voltou ao normal.', 'Syncronag Maps');
      insert into public.auditoria (empresa, por_nome, papel, tipo, alvo) values ('syncronag', 'Sistema', 'SUPORTE', 'acesso', v_nome || ' voltou ao limite do contrato e foi liberada');
    end if;
    update public.limites_estado set avisados = v_avisados, itens = '[]', passou_em = null, prazo = null, travado_em = null, segurado = '', mudou_em = now() where empresa = p_empresa; return;
  end if;
  select string_agg(public.limite_texto(i ->> 'item', (i ->> 'uso')::numeric) || ', e o contrato vai até ' || public.limite_texto(i ->> 'item', (i ->> 'teto')::numeric), '; ') into v_txt from jsonb_array_elements(v_mais) i;
  select coalesce((select c.bloqueia from public.contratos c where c.empresa = p_empresa and c.cancelado_em is null order by c.inicio desc limit 1), false) into v_bloqueia;
  if x.passou_em is null then
    x.passou_em := now(); x.prazo := now() + interval '24 hours';
    perform public.avisar_adm(p_empresa, 'A fazenda passou do contrato', format('Está com %s. Ajuste até %s ou fale com o suporte.%s', v_txt, to_char(x.prazo at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"MI'), case when v_bloqueia then ' Depois disso o sistema fica só para consulta, até voltar ao limite. Nada é apagado.' else '' end), 'urgente', 'Syncronag Maps');
    perform public.avisar_editor(p_empresa, 'A fazenda passou do contrato', format('Está com %s. Ajuste até %s ou fale com o suporte.', v_txt, to_char(x.prazo at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"MI')), 'Syncronag Maps');
    insert into public.suporte_tarefas (empresa, tipo, texto, para, chave) values (p_empresa, 'ligar', 'Passou do contrato: ' || v_txt, (now() at time zone 'America/Sao_Paulo')::date, 'limite:' || p_empresa || ':' || to_char(now(), 'YYYYMMDDHH24MI')) on conflict (chave) do nothing;
  elsif x.travado_em is null and x.prazo <= now() and v_bloqueia and public.dia_util((now() at time zone 'America/Sao_Paulo')::date) and not exists (select 1 from public.servicos where empresa = p_empresa and status = 'andando' and not coalesce(bracal, false) and mudou_em > now() - interval '30 minutes') then
    x.travado_em := now();
    perform public.avisar_adm(p_empresa, 'O sistema está só para consulta', format('O prazo para voltar ao contrato acabou, e a fazenda está com %s. Tire o que passou ou fale com o suporte: libera sozinho. Nada foi apagado.', v_txt), 'urgente', 'Syncronag Maps');
    insert into public.auditoria (empresa, por_nome, papel, tipo, alvo) values ('syncronag', 'Sistema', 'SUPORTE', 'acesso', left(v_nome || ' ficou só para consulta: ' || v_txt, 300));
  end if;
  update public.limites_estado set avisados = v_avisados, itens = v_mais, passou_em = x.passou_em, prazo = x.prazo, travado_em = x.travado_em, mudou_em = now() where empresa = p_empresa;
end $$;
create or replace function public.limites_todas() returns void language plpgsql security definer set search_path to '' as $$
declare e record; begin for e in select codigo from public.empresas where codigo <> 'syncronag' and ativa and not excluida loop begin perform public.limites_conferir(e.codigo); exception when others then raise warning 'limites de %: %', e.codigo, sqlerrm; end; end loop; end $$;

create or replace function public.limites_resumo(p_empresa text) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('itens', (select jsonb_agg(jsonb_build_object('item', u.item, 'uso', u.uso, 'teto', u.teto)) from public.limites_uso(p_empresa) u),
    'tipos', (select coalesce(jsonb_agg(jsonb_build_object('tipo', t.tipo, 'n', t.n, 'bytes', t.b)), '[]') from (
      select 'laudo' tipo, count(*) n, coalesce(sum(case when a.caminho is null then octet_length(a.pdf) else (select (o.metadata ->> 'size')::bigint from storage.objects o where o.bucket_id = 'arquivos' and o.name = a.caminho) end), 0) b from public.solo_arquivos a join public.solo_laudos l on l.id = a.laudo where l.empresa = p_empresa
      union all select f.tipo, count(*), coalesce(sum(case when f.caminho is null then length(f.dados) * 3 / 4 else (select (o.metadata ->> 'size')::bigint from storage.objects o where o.bucket_id = 'arquivos' and o.name = f.caminho) end), 0) from public.anotacoes_arquivos f where f.empresa = p_empresa group by f.tipo) t where t.n > 0),
    'excesso', (select case when x.passou_em is null then null else jsonb_build_object('itens', x.itens, 'desde', x.passou_em, 'prazo', x.prazo, 'travado', x.travado_em is not null, 'segurado', x.segurado) end from public.limites_estado x where x.empresa = p_empresa))
$$;
/* o reloginho: o Escritório e a chefia veem o uso da própria fazenda, com os arquivos do maior para o menor */
create or replace function public.meu_uso() returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_emp text := public.minha_empresa();
begin
  if v_emp is null or not coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) then return null; end if;
  perform public.limites_conferir(v_emp);
  return public.limites_resumo(v_emp) || jsonb_build_object('arquivos', (select coalesce(jsonb_agg(z order by z.bytes desc), '[]') from (select * from (
    select 'laudo' tipo, l.id, l.arquivo nome, l.data::text em, (select s.campo from public.solo_amostras s where s.laudo = l.id limit 1) campo, case when a.caminho is null then octet_length(a.pdf)::bigint else (select (o.metadata ->> 'size')::bigint from storage.objects o where o.bucket_id = 'arquivos' and o.name = a.caminho) end bytes from public.solo_arquivos a join public.solo_laudos l on l.id = a.laudo where l.empresa = v_emp and public.cuida_do_solo()
    union all select f.tipo, n.id, case f.tipo when 'pdf' then f.nome else 'Foto de ' || n.por_nome end, n.criado_em::date::text, n.campo, case when f.caminho is null then length(f.dados)::bigint * 3 / 4 else (select (o.metadata ->> 'size')::bigint from storage.objects o where o.bucket_id = 'arquivos' and o.name = f.caminho) end from public.anotacoes_arquivos f join public.anotacoes n on n.id = f.anotacao where f.empresa = v_emp and public.anotacao_ve(n.empresa, n.por, n.guardada_em)) y order by y.bytes desc nulls last limit 60) z));
end $$;
/* do nosso lado: ver, liberar mais e dar mais prazo */
create or replace function public.cliente_uso(p_empresa text) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if public.meu_papel() is distinct from 'SUPORTE' then raise exception 'SUPORTE_ACESSO'; end if;
  perform public.limites_conferir(p_empresa);
  return public.limites_resumo(p_empresa) || jsonb_build_object('definidos', coalesce((select limites from public.clientes where empresa = p_empresa), '{}'), 'bloqueia', coalesce((select c.bloqueia from public.contratos c where c.empresa = p_empresa and c.cancelado_em is null order by c.inicio desc limit 1), false));
end $$;
create or replace function public.cliente_limites(p_empresa text, p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte(); k text; v jsonb := '{}'; v_antes jsonb;
begin
  if not public.sou_dev() or p_empresa = 'syncronag' or not exists (select 1 from public.empresas where codigo = p_empresa) then raise exception 'SUPORTE_ACESSO'; end if;
  foreach k in array array['area', 'pessoas', 'cabecas', 'gb'] loop
    if nullif(p ->> k, '') is not null then
      if (p ->> k)::numeric <= 0 or (p ->> k)::numeric > (case k when 'gb' then 1000 else 1000000 end) then raise exception 'SUPORTE_NUMERO'; end if;
      v := v || jsonb_build_object(k, (p ->> k)::numeric);
    end if;
  end loop;
  insert into public.clientes (empresa) values (p_empresa) on conflict do nothing;
  v_antes := public.limites_de(p_empresa); update public.clientes set limites = v, mudou_em = now() where empresa = p_empresa;
  if v_antes <> public.limites_de(p_empresa) then perform public.suporte_audita(u, format('Mudou os limites de %s: %s', public.empresa_nome(p_empresa), (select string_agg(public.limite_texto(e.key, e.value::numeric * case e.key when 'gb' then 1e9 else 1 end), ', ') from jsonb_each_text(public.limites_de(p_empresa)) e))); end if;
  perform public.limites_conferir(p_empresa);
end $$;
create or replace function public.limite_prazo(p_empresa text, p_horas int, p_motivo text) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte();
begin
  if length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'SUPORTE_MOTIVO'; end if;
  if p_horas not between 1 and (case when public.sou_dev() then 720 else 72 end) then raise exception 'CONTRATO_DIAS'; end if;
  update public.limites_estado set prazo = greatest(prazo, now()) + make_interval(hours => p_horas), travado_em = null, segurado = left(u.nome || ': ' || btrim(p_motivo), 300) where empresa = p_empresa and passou_em is not null;
  if found then
    perform public.suporte_audita(u, format('Deu mais %s horas para %s voltar ao contrato. %s', p_horas, public.empresa_nome(p_empresa), btrim(p_motivo)));
    perform public.avisar_adm(p_empresa, 'Prazo maior para voltar ao contrato', format('O novo prazo é %s.', (select to_char(prazo at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"MI') from public.limites_estado where empresa = p_empresa)), 'geral', 'Syncronag Maps');
  end if;
end $$;
/* todos os clientes juntos, contra o plano do servidor: ninguém recebe conta de surpresa */
create or replace function public.espaco_geral(p_plano text default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v text; u public.perfis := public.do_suporte();
begin
  if p_plano is not null then
    if not public.sou_dev() or p_plano not in ('gratis', 'pro') then raise exception 'SUPORTE_ACESSO'; end if;
    update public.suporte_ajustes set valor = p_plano, por_nome = u.nome, em = now() where chave = 'servidor' and valor <> p_plano; if found then perform public.suporte_audita(u, 'Marcou o servidor no plano ' || p_plano); end if;
  end if;
  select valor into v from public.suporte_ajustes where chave = 'servidor';
  return jsonb_build_object('plano', v, 'arquivos', coalesce((select sum((metadata ->> 'size')::bigint) from storage.objects), 0), 'arquivos_teto', case v when 'pro' then 100e9 else 1e9 end, 'banco', pg_database_size(current_database()), 'banco_teto', case v when 'pro' then 8e9 else 5e8 end,
    'liberado', (select coalesce(sum((public.limites_de(codigo) ->> 'gb')::numeric), 0) * 1e9 from public.empresas where codigo <> 'syncronag' and ativa and not excluida));
end $$;
CREATE OR REPLACE FUNCTION public.contrato_trava()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_desde date := public.consulta_desde();
begin
  if pg_trigger_depth() > 1 or current_setting('app.antes', true) = '1' then return null; end if;
  if v_desde is null then
    -- passou do contrato e o prazo acabou: não lança, mas pode tirar o que sobra (talhão, pessoa, laudo, animal)
    if not public.limite_travado() or tg_table_name in ('maps_items', 'maps_plugin_items', 'ordens_equipamentos', 'ordens_funcionarios', 'solo_laudos', 'anotacoes', 'animais', 'animais_eventos', 'lotes') then return null; end if;
    if tg_argv[0] = 'fecha' and (tg_op = 'UPDATE' or tg_table_name <> 'ordens') and public.meu_papel() = 'TECNICO' then return null; end if;
    raise exception 'SO_CONSULTA';
  end if;
  -- desenho e anotação feitos sem sinal não dizem a hora: três dias para chegarem
  if tg_argv[0] = 'espera' and v_desde > (now() at time zone 'America/Sao_Paulo')::date - 3 then return null; end if;
  -- o operador fecha o que já tinha começado
  if tg_argv[0] = 'fecha' and (tg_op = 'UPDATE' or tg_table_name <> 'ordens') and public.meu_papel() = 'TECNICO' then return null; end if;
  raise exception 'SO_CONSULTA';
end $function$;
CREATE OR REPLACE FUNCTION public.perfis_limite()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_grupo text[] := case when new.funcao in ('OPERADOR', 'TECNICO') then array['OPERADOR', 'TECNICO'] else array[new.funcao] end;
  v_max int := case when new.funcao in ('ADM', 'DIRETOR') then 2 when new.funcao in ('EDITOR', 'VISITANTE') then 4 when new.funcao in ('OPERADOR', 'TECNICO') then 80 end; v_teto int;
begin
  if v_max is not null and new.excluir_em is null and new.empresa <> 'syncronag' and (new.vence_em is null or new.vence_em > now())
    and (tg_op = 'INSERT' or not old.funcao = any (v_grupo) or old.excluir_em is not null) then
    perform pg_advisory_xact_lock(hashtext('limite:' || new.empresa));
    if (select count(*) from public.perfis p where p.empresa = new.empresa and p.funcao = any (v_grupo) and p.excluir_em is null and (p.vence_em is null or p.vence_em > now()) and p.id <> new.id) >= v_max then
      raise exception 'LIMITE_%', v_grupo[1];
    end if;
  end if;
  -- o que o contrato permite. Visitante não conta
  if new.funcao <> 'VISITANTE' and new.excluir_em is null and new.empresa <> 'syncronag' and (tg_op = 'INSERT' or old.excluir_em is not null or old.funcao = 'VISITANTE') then
    v_teto := (public.limites_de(new.empresa) ->> 'pessoas')::int;
    if v_teto is not null then
      perform pg_advisory_xact_lock(hashtext('limite:' || new.empresa));
      if (select count(*) from public.perfis p where p.empresa = new.empresa and p.funcao <> 'VISITANTE' and p.excluir_em is null and p.id <> new.id) >= v_teto then raise exception 'LIMITE_PLANO|%', v_teto; end if;
    end if;
  end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.meu_perfil()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'funcao', p.funcao, 'trocarSenha', p.trocar_senha,
    'jeito', e.jeito, 'setor', e.setor, 'meuSetor', p.setor, 'parada', case when e.etapa = 'consulta' or x.travado_em is not null then 'consulta' end, 'excesso', case when x.passou_em is not null and p.papel in ('ADM', 'EDITOR') or x.travado_em is not null then json_build_object('itens', x.itens, 'prazo', x.prazo, 'travado', x.travado_em is not null) end, 'planoAte', case when p.papel = 'ADM' and e.etapa in ('tolerancia', 'consulta') then public.contrato_limite(e.codigo) end, 'opera', p.opera, 'principal', e.principal, 'telefone', p.telefone, 'aceitarTermos', p.funcao in ('ADM', 'DIRETOR') and (p.aceitou_em is null or p.aceitou_em < '2026-12-30 20:00:00+00'), 'venceEm', p.vence_em,
    'editaMapa', p.papel = 'EDITOR' or (p.papel = 'ADM' and e.adm_edita),
    'logo', (select extract(epoch from l.alterado_em)::bigint from public.empresas_logo l where l.empresa = p.empresa),
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa left join public.limites_estado x on x.empresa = p.empresa
  where p.id = (select auth.uid()) and p.ativo and (p.vence_em is null or p.vence_em > now()) and e.ativa and not e.excluida and public.sessao_ok()
$function$;
CREATE OR REPLACE FUNCTION public.arquivo_poe(p_nome text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t text[] := string_to_array(p_nome, '/'); u public.perfis; v_emp text := public.minha_empresa();
begin
  if p_nome !~ '^(laudo|nota|cliente)/[a-z0-9-]{1,80}/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$' then return false; end if;
  select * into u from public.perfis where id = auth.uid();
  if public.sou_dev() and t[1] in ('laudo', 'nota') then return exists (select 1 from public.restauracoes where empresa = t[2] and aplicada_em is not null and em > now() - interval '1 day'); end if;
  if t[1] = 'cliente' then return coalesce(public.meu_papel() = 'SUPORTE', false) and exists (select 1 from public.empresas where codigo = t[2]); end if;
  if v_emp is null or t[2] <> v_emp or public.consulta_desde() is not null and t[1] = 'laudo' then return false; end if;
  if t[1] = 'laudo' and not public.cuida_do_solo() or t[1] = 'nota' and u.funcao <> 'VISITANTE' then return false; end if;
  if (select count(*) from storage.objects where bucket_id = 'arquivos' and owner_id = auth.uid()::text and created_at > now() - interval '1 day') >= 500 then return false; end if;
  return not public.espaco_cheio(v_emp);
end $function$;
CREATE OR REPLACE FUNCTION public.solo_salvar(p_laudo jsonb, p_amostras jsonb, p_pdf text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); v_id uuid; a jsonb; v_talhoes text[] := '{}'; v_talhao text; v_onde text;
begin
  if v_empresa is null or not public.cuida_do_solo() then raise exception 'SOLO_ACESSO'; end if;
  if jsonb_typeof(p_amostras) is distinct from 'array' or jsonb_array_length(p_amostras) not between 1 and 200 then raise exception 'SOLO_AMOSTRAS'; end if;
  insert into public.solo_laudos (empresa, laboratorio, numero, data, arquivo, safra, por_nome)
  values (v_empresa, coalesce(p_laudo ->> 'laboratorio', ''), coalesce(p_laudo ->> 'numero', ''), (p_laudo ->> 'data')::date, coalesce(p_laudo ->> 'arquivo', ''), nullif(left(p_laudo ->> 'safra', 80), ''), (select nome from public.perfis where id = auth.uid()))
  returning id into v_id;
  v_onde := public.arquivo_chegou('guardado:' || (p_laudo ->> 'caminho'), 'laudo/' || v_empresa || '/');
  if v_onde is not null then insert into public.solo_arquivos (laudo, pdf, caminho) values (v_id, decode(split_part(public.arquivo_aviso('pdf'), ',', 2), 'base64'), v_onde);
  elsif p_pdf is not null and public.espaco_cheio(v_empresa) then raise exception 'ESPACO_CHEIO';
  elsif p_pdf is not null then insert into public.solo_arquivos (laudo, pdf) values (v_id, decode(p_pdf, 'base64')); end if;
  for a in select * from jsonb_array_elements(p_amostras) loop
    v_talhao := public.solo_talhao(v_empresa, a ->> 'campo');
    if v_talhao is null then raise exception 'SOLO_TALHAO'; end if;
    if not v_talhao = any (v_talhoes) then v_talhoes := v_talhoes || v_talhao; end if;
    insert into public.solo_amostras (laudo, empresa, campo, data, laboratorio, descricao, de, ate, cultura, valores, abaixo, safra)
    select v_id, v_empresa, a ->> 'campo', l.data, l.laboratorio, coalesce(a ->> 'descricao', ''), (a ->> 'de')::int, (a ->> 'ate')::int, coalesce(a ->> 'cultura', ''), a -> 'valores', coalesce(a -> 'abaixo', '[]'), l.safra
    from public.solo_laudos l where l.id = v_id;
  end loop;
  perform public.solo_audita('criou', 'Análise de solo, ' || array_to_string(v_talhoes, ', '));
  return v_id;
end $function$;
CREATE OR REPLACE FUNCTION public.anotacao_arquivo(p_id uuid, p_anotacao uuid, p_tipo text, p_ordem integer, p_nome text, p_paginas integer, p_dados text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.anotacoes; v_onde text;
begin
  select * into a from public.anotacoes where id = p_anotacao and por = auth.uid() and empresa = public.minha_empresa() for update;
  if not found then raise exception 'ANOTA_ACESSO'; end if;
  if exists (select 1 from public.anotacoes_arquivos where id = p_id) then return; end if;
  if a.guardada_em is not null then raise exception 'ANOTA_GUARDADA'; end if;
  if (select count(*) from public.anotacoes_arquivos where anotacao = a.id and tipo = p_tipo) >= (case p_tipo when 'foto' then 6 else 1 end) then raise exception 'ANOTA_LIMITE'; end if;
  if (select coalesce(sum(length(dados)), 0) from public.anotacoes_arquivos where empresa = a.empresa) > 80000000 then raise exception 'ANOTA_CHEIO'; end if;
  if p_dados not like 'guardado:%' and public.espaco_cheio(a.empresa) then raise exception 'ESPACO_CHEIO'; end if;
  v_onde := public.arquivo_chegou(p_dados, 'nota/' || a.empresa || '/' || p_id || '.');
  insert into public.anotacoes_arquivos (id, anotacao, empresa, tipo, ordem, nome, paginas, dados, caminho) values (p_id, a.id, a.empresa, p_tipo, p_ordem, left(btrim(coalesce(p_nome, '')), 120), p_paginas, case when v_onde is null then p_dados else public.arquivo_aviso(p_tipo) end, v_onde);
  update public.anotacoes set mudou_em = now() where id = a.id;
end $function$;

revoke all on function public.limites_de(text), public.espaco_fazenda(text), public.espaco_cheio(text), public.limites_uso(text), public.limite_texto(text, numeric), public.limites_conferir(text), public.limites_todas(), public.limites_resumo(text) from public, anon, authenticated;
revoke all on function public.limite_travado(), public.meu_uso(), public.cliente_uso(text), public.cliente_limites(text, jsonb), public.limite_prazo(text, int, text), public.espaco_geral(text) from public, anon;
grant execute on function public.limite_travado(), public.meu_uso(), public.cliente_uso(text), public.cliente_limites(text, jsonb), public.limite_prazo(text, int, text), public.espaco_geral(text) to authenticated;
