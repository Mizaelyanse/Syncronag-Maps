-- O setor de cada pessoa, e o curral com lugares só de nome. Quem é só da Pecuária não recebe talhão nenhum.

alter table public.perfis add column if not exists setor text not null default 'completo' check (setor in ('lavoura', 'pecuaria', 'completo'));
comment on column public.perfis.setor is 'Do operador, decide o que o servidor entrega. Da chefia e do Escritório, só qual tela abre.';
-- quem já estava na equipe da Pecuária continua nos dois. Os outros operadores continuam só na lavoura, como hoje
update public.perfis p set setor = 'lavoura' where p.papel = 'TECNICO' and p.setor = 'completo' and not exists (select 1 from public.pecuaria_equipe q where q.usuario = p.id);

create or replace function public.perfil_setor() returns trigger language plpgsql security definer set search_path to '' as $$
declare v text;
begin
  if tg_op = 'INSERT' then
    select setor into v from public.empresas where codigo = new.empresa;
    if v in ('lavoura', 'pecuaria') then new.setor := v; elsif new.papel = 'TECNICO' and new.setor = 'completo' then new.setor := 'lavoura'; end if;
  elsif new.papel <> old.papel and new.papel = 'TECNICO' and new.setor = 'completo' and not new.opera and not exists (select 1 from public.pecuaria_equipe where usuario = new.id) then new.setor := 'lavoura'; end if;
  return new;
end $$;
drop trigger if exists perfil_setor on public.perfis; create trigger perfil_setor before insert or update of papel on public.perfis for each row execute function public.perfil_setor();

-- o setor já libera a equipe da Pecuária, sem cadastrar de novo
create or replace function public.setor_equipe() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if current_setting('app.setor', true) = '1' or new.papel = 'SUPORTE' then return null; end if;
  perform set_config('app.setor', '1', true);
  if new.setor <> 'lavoura' and public.trabalha(new.funcao, new.opera) then insert into public.pecuaria_equipe (usuario, empresa) values (new.id, new.empresa) on conflict do nothing; else delete from public.pecuaria_equipe where usuario = new.id; end if;
  perform set_config('app.setor', '', true);
  return null;
end $$;
drop trigger if exists setor_equipe on public.perfis; create trigger setor_equipe after insert or update of setor on public.perfis for each row execute function public.setor_equipe();
-- e a versão antiga do aplicativo, que marca a equipe, muda o setor
create or replace function public.equipe_setor() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if current_setting('app.setor', true) = '1' then return null; end if;
  perform set_config('app.setor', '1', true);
  if tg_op = 'INSERT' then update public.perfis set setor = 'completo' where id = new.usuario and setor = 'lavoura'; else update public.perfis set setor = 'lavoura' where id = old.usuario and papel = 'TECNICO' and setor <> 'lavoura'; end if;
  perform set_config('app.setor', '', true);
  return null;
end $$;
drop trigger if exists equipe_setor on public.pecuaria_equipe; create trigger equipe_setor after insert or delete on public.pecuaria_equipe for each row execute function public.equipe_setor();
create or replace function public.pessoa_setor(p_pessoa uuid, p_setor text) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis; x public.perfis;
begin
  select * into u from public.perfis where id = auth.uid(); select * into x from public.perfis where id = p_pessoa;
  if x.id is null or x.papel = 'SUPORTE' or p_setor not in ('lavoura', 'pecuaria', 'completo') then raise exception 'PESSOA_ACESSO'; end if;
  if public.meu_papel() is distinct from 'SUPORTE' and (public.minha_empresa() is null or x.empresa <> u.empresa or u.papel not in ('ADM', 'EDITOR')) then raise exception 'PESSOA_ACESSO'; end if;
  update public.perfis set setor = p_setor where id = p_pessoa and setor <> p_setor;
  if found then insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) values (x.empresa, u.id, u.nome, u.funcao, 'acesso', format('Setor de %s: %s', x.nome, case p_setor when 'lavoura' then 'Lavoura' when 'pecuaria' then 'Pecuária' else 'os dois' end)); end if;
end $$;
revoke all on function public.pessoa_setor(uuid, text) from public, anon; grant execute on function public.pessoa_setor(uuid, text) to authenticated;
-- quem recebe serviço, com o setor: a tela avisa antes de mandar um talhão para quem é só da Pecuária
create or replace function public.pessoas_setor() returns table (id uuid, nome text, setor text) language sql stable security definer set search_path to '' as $$ select p.id, p.nome, p.setor from public.perfis p where p.empresa = public.minha_empresa() and p.ativo and p.excluir_em is null and p.funcao <> 'VISITANTE' and public.meu_papel() in ('ADM', 'EDITOR') order by p.nome $$;
revoke all on function public.pessoas_setor() from public, anon; grant execute on function public.pessoas_setor() to authenticated;

-- o que o servidor entrega para quem é só da Pecuária
create or replace function public.so_pecuaria() returns boolean language sql stable security definer set search_path to '' as $$ select exists (select 1 from public.perfis where id = (select auth.uid()) and papel = 'TECNICO' and setor = 'pecuaria') $$;
revoke all on function public.so_pecuaria() from public, anon; grant execute on function public.so_pecuaria() to authenticated;
drop policy if exists "ver da empresa" on public.maps_items;
create policy "ver da empresa" on public.maps_items for select using (empresa = (select public.minha_empresa()) and (not (select public.so_pecuaria()) or kind in ('seasons', 'crops') or (kind = 'farms' and data ->> 'tipo' = 'curral')));
drop policy if exists "ver da empresa" on public.maps_plugin_items;
create policy "ver da empresa" on public.maps_plugin_items for select using (empresa = (select public.minha_empresa()) and (not (select public.so_pecuaria()) or exists (select 1 from public.maps_items f where f.empresa = maps_plugin_items.empresa and f.kind = 'farms' and f.id = maps_plugin_items.data ->> 'farmId' and f.data ->> 'tipo' = 'curral')));
drop policy if exists "empresa ve servicos" on public.servicos;
create policy "empresa ve servicos" on public.servicos for select using (empresa = (select public.minha_empresa()) and (select public.plugin_ativo('servico')) and (not (select public.so_pecuaria()) or operador = (select auth.uid())));

-- estábulo e piquete só com o nome. Tipo novo, para a versão antiga não tentar desenhar o que não tem desenho
alter table public.maps_plugin_items drop constraint if exists maps_plugin_items_kind_check;
alter table public.maps_plugin_items add constraint maps_plugin_items_kind_check check (kind in ('places', 'spots'));

CREATE OR REPLACE FUNCTION public.pecuaria_girar(p_id uuid, p_curral text, p_de text, p_para text, p_animais uuid[] DEFAULT '{}'::uuid[], p_cabecas jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); v_nome text; v_para text; v_de text; v_total int := 0; v_n int; v_tem int; k record; l public.lotes; v_lotes uuid[] := '{}'; v_fora jsonb; v_id uuid;
begin
  if v_empresa is null or not coalesce(public.pecuaria_lanca(), false) then raise exception 'PEC_ACESSO'; end if;
  if exists (select 1 from public.pecuaria_giros where id = p_id) then return; end if;
  if public.curral_nome(v_empresa, p_curral) is null then raise exception 'PEC_CURRAL'; end if;
  if p_para is null or p_para is not distinct from p_de then raise exception 'PEC_LUGAR'; end if;
  select coalesce(nullif(btrim(data ->> 'name'), ''), 'outra área') into v_para from public.maps_plugin_items where empresa = v_empresa and kind in ('places', 'spots') and id = p_para and not deleted and data ->> 'farmId' = p_curral and (kind = 'spots' or data -> 'geometry' ->> 'type' = 'Polygon') and data ->> 'type' not in ('represa', 'mata');
  if not found then raise exception 'PEC_LUGAR'; end if;
  select coalesce(nullif(btrim(data ->> 'name'), ''), 'outra área') into v_de from public.maps_plugin_items where empresa = v_empresa and kind in ('places', 'spots') and id = p_de;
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
end $function$;

CREATE OR REPLACE FUNCTION public.tv_dados(p_segredo text, p_versao text DEFAULT ''::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t record; v_versao text; v_solo boolean; v_locais boolean;
begin
  select x.*, e.nome as empresa_nome, e.excluida, e.ativa, e.excluir_em, e.ativa and not e.excluida as vale into t from public.tvs x left join public.empresas e on e.codigo = x.empresa where x.segredo = public.tv_resumo(coalesce(p_segredo, ''));
  if not found then return json_build_object('estado', 'fim'); end if;
  if t.empresa is null then return json_build_object('estado', case when t.criada_em > now() - interval '30 minutes' then 'espera' else 'fim' end); end if;
  if not t.vale or not exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'tv' and status = 'ativo') then return json_build_object('estado', 'parada', 'empresa', t.empresa_nome, 'motivo', case when t.excluida then 'encerrada' when not t.ativa then 'bloqueada' else 'sem_tv' end, 'dia', case when t.excluida then to_char(t.excluir_em - interval '30 days', 'DD/MM/YYYY') end); end if;
  if t.vista_em is null or t.vista_em < now() - interval '1 minute' then update public.tvs set vista_em = now() where id = t.id; end if;
  v_solo := exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'solo' and status = 'ativo');
  v_locais := exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'locais' and status = 'ativo');
  v_versao := md5(concat_ws('|', t.mudou_em, t.empresa_nome, v_solo, v_locais,
    (select max(updated_at) from public.maps_items where empresa = t.empresa), (select max(updated_at) from public.maps_plugin_items where empresa = t.empresa),
    (select string_agg(id::text || campo, ',' order by id) from public.solo_amostras where empresa = t.empresa)));
  if v_versao = p_versao then return json_build_object('estado', 'igual'); end if;
  return json_build_object('estado', 'ok', 'versao', v_versao, 'empresa', t.empresa_nome, 'ajustes', t.ajustes,
    'itens', (select coalesce(json_agg(json_build_object('k', x.kind || ':' || x.id, 'd', x.data - 'phone' - 'notes') order by x.created_at), '[]') from (
      select kind, id, data, created_at from public.maps_items where empresa = t.empresa and not deleted
      union all select kind, id, data, created_at from public.maps_plugin_items where empresa = t.empresa and kind = 'places' and not deleted and v_locais) x),
    'solo', case when v_solo then (select coalesce(json_agg(json_build_object('id', a.id, 'laudo', a.laudo, 'campo', a.campo, 'data', a.data, 'laboratorio', a.laboratorio, 'descricao', a.descricao, 'de', a.de, 'ate', a.ate, 'cultura', a.cultura, 'valores', a.valores, 'abaixo', a.abaixo, 'safra', a.safra)), '[]') from public.solo_amostras a where a.empresa = t.empresa) else '[]'::json end,
    'novidades', '[]'::json);
end $function$;

CREATE OR REPLACE FUNCTION public.maps_items_audita()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  eu record; ultimo record; v_tipo text; v_alvo text; v_antes jsonb; v_depois jsonb; base jsonb;
  v_item text := new.kind || ':' || new.id;
begin
  if tg_op = 'UPDATE' and not old.deleted then v_antes := public.auditoria_resumo(new.empresa, old.data); end if;
  if not new.deleted then v_depois := public.auditoria_resumo(new.empresa, new.data); end if;
  if v_antes is not distinct from v_depois then return null; end if;
  v_tipo := case when v_antes is null then 'criou' when v_depois is null then 'excluiu' else 'alterou' end;

  -- a lista inicial de culturas, a fazenda e a safra de partida não são ação de ninguém
  if tg_op = 'INSERT' and ((new.kind = 'farms' and new.id = 'principal') or (new.kind = 'seasons' and new.id = 's1')
    or (new.kind = 'crops' and new.id in ('soja','milho','algodao','trigo','girassol','canola','sorgo','feijao','arroz','aveia','cana','cafe','pastagem','eucalipto'))) then
    return null;
  end if;

  base := case when new.deleted and tg_op = 'UPDATE' then old.data else new.data end;
  if new.kind = 'plantings' then
    select 'Talhão ' || (f.data ->> 'number') into v_alvo from public.maps_items f
      where f.empresa = new.empresa and f.kind = 'fields' and f.id = split_part(new.id, '|', 1) and not f.deleted;
    if v_alvo is null then return null; end if; -- o talhão foi excluído junto: já está registrado
    v_alvo := v_alvo || coalesce(', ' || (select s.data ->> 'name' from public.maps_items s where s.empresa = new.empresa and s.kind = 'seasons' and s.id = split_part(new.id, '|', 2)), '');
  elsif new.kind = 'fields' then v_alvo := 'Talhão ' || coalesce(base ->> 'number', '');
  else v_alvo := case new.kind when 'farms' then case when base ->> 'tipo' = 'curral' then 'Curral ' else 'Fazenda ' end when 'seasons' then 'Safra ' when 'places' then 'Local ' when 'spots' then 'Lugar do curral ' else 'Cultura ' end || coalesce(base ->> 'name', '');
  end if;

  select p.id, p.nome, p.funcao into eu from public.perfis p where p.id = auth.uid();

  -- digitação contínua no mesmo item vira um registro só
  select a.* into ultimo from public.auditoria a where a.empresa = new.empresa and a.item = v_item order by a.id desc limit 1;
  if ultimo.id is not null and ultimo.por is not distinct from eu.id and ultimo.em > now() - interval '5 minutes' and v_tipo = 'alterou' and ultimo.tipo in ('criou', 'alterou') then
    if ultimo.antes is not distinct from v_depois then
      delete from public.auditoria where id = ultimo.id;
    else
      update public.auditoria set depois = v_depois, alvo = left(v_alvo, 200), em = now() where id = ultimo.id;
    end if;
    return null;
  end if;
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo, item, antes, depois)
  values (new.empresa, eu.id, coalesce(eu.nome, 'Servidor'), coalesce(eu.funcao, 'SUPORTE'), v_tipo, left(v_alvo, 200), v_item, v_antes, v_depois);
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.pecuaria_equipe_registro()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_nome text;
begin
  if auth.uid() is null or current_setting('app.setor', true) = '1' then return coalesce(new, old); end if;
  select nome into v_nome from public.perfis where id = coalesce(new.usuario, old.usuario) and empresa = public.minha_empresa() and (tg_op = 'DELETE' or public.trabalha(funcao, opera));
  if v_nome is null and tg_op = 'INSERT' then raise exception 'PEC_ACESSO'; end if;
  if v_nome is not null then perform public.solo_audita('acesso', format('Pecuária %s para %s', case tg_op when 'INSERT' then 'liberada' else 'fechada' end, v_nome)); end if;
  return coalesce(new, old);
end $function$;

CREATE OR REPLACE FUNCTION public.meu_perfil()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'funcao', p.funcao, 'trocarSenha', p.trocar_senha,
    'jeito', e.jeito, 'setor', e.setor, 'meuSetor', p.setor, 'parada', case when e.etapa = 'consulta' then 'consulta' end, 'planoAte', case when p.papel = 'ADM' and e.etapa in ('tolerancia', 'consulta') then public.contrato_limite(e.codigo) end, 'opera', p.opera, 'principal', e.principal, 'telefone', p.telefone, 'aceitarTermos', p.funcao in ('ADM', 'DIRETOR') and (p.aceitou_em is null or p.aceitou_em < '2026-12-30 20:00:00+00'), 'venceEm', p.vence_em,
    'editaMapa', p.papel = 'EDITOR' or (p.papel = 'ADM' and e.adm_edita),
    'logo', (select extract(epoch from l.alterado_em)::bigint from public.empresas_logo l where l.empresa = p.empresa),
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and (p.vence_em is null or p.vence_em > now()) and e.ativa and not e.excluida and public.sessao_ok()
$function$;
