-- Toda ordem vai para o operador, inclusive cerca, estrada e outros serviços. E funcionário é sempre um operador cadastrado. Rodar depois de 039.
begin;
alter table public.servicos drop constraint servicos_tipo_check;
alter table public.servicos add constraint servicos_tipo_check check (tipo in ('preparo', 'plantio', 'adubacao', 'pulverizacao', 'colheita', 'outro'));
-- como a ordem chama o serviço: "Gradagem", "Cerca e porteira". Vazio usa o nome do tipo
alter table public.servicos add column nome text check (length(nome) between 1 and 60);
CREATE OR REPLACE FUNCTION public.servico_nome(p_tipo text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case p_tipo when 'preparo' then 'Preparo do solo' when 'plantio' then 'Plantio' when 'adubacao' then 'Adubação' when 'pulverizacao' then 'Pulverização' when 'outro' then 'Outro serviço' else 'Colheita' end
$function$;
CREATE OR REPLACE FUNCTION public.servico_programar(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); v_numero text; v_campo text := p ->> 'campo'; v_geo jsonb;
begin
  if v_empresa is null or not coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  select data -> 'geometry', data ->> 'number' into v_geo, v_numero from public.maps_items where empresa = v_empresa and kind = 'fields' and id = v_campo and not deleted;
  if v_geo is null then raise exception 'SERVICO_TALHAO'; end if;
  if (select count(*) from public.servicos where empresa = v_empresa and status <> 'feito') >= 300 then raise exception 'SERVICO_LIMITE'; end if;
  if exists (select 1 from public.servicos where empresa = v_empresa and campo = v_campo and tipo = p ->> 'tipo' and p ->> 'ordem' is null and status <> 'feito' and id <> (p ->> 'id')::uuid) then raise exception 'SERVICO_REPETIDO|%', v_numero; end if;
  if p ->> 'operador' is not null and not exists (select 1 from public.perfis where id = (p ->> 'operador')::uuid and empresa = v_empresa and ativo and funcao in ('OPERADOR', 'TECNICO')) then raise exception 'SERVICO_OPERADOR'; end if;
  if p ->> 'ordem' is not null and not exists (select 1 from public.ordens where id = (p ->> 'ordem')::uuid and empresa = v_empresa) then raise exception 'SERVICO_ACESSO'; end if;
  insert into public.servicos (id, empresa, campo, safra, tipo, cultura, largura, contorno, dia, operador, ordem, nome)
    values ((p ->> 'id')::uuid, v_empresa, v_campo, p ->> 'safra', p ->> 'tipo', case when p ->> 'tipo' = 'plantio' then p ->> 'cultura' end, (p ->> 'largura')::numeric, v_geo, coalesce((p ->> 'dia')::date, current_date), (p ->> 'operador')::uuid, (p ->> 'ordem')::uuid, nullif(left(btrim(coalesce(p ->> 'nome', '')), 60), ''))
    on conflict (id) do nothing;
  if found then perform public.solo_audita('acesso', format('Programou %s no talhão %s', coalesce(nullif(left(btrim(coalesce(p ->> 'nome', '')), 60), ''), public.servico_nome(p ->> 'tipo')), v_numero)); end if;
end $function$;
CREATE OR REPLACE FUNCTION public.ordem_programar(p_id uuid, p jsonb, p_editar boolean, p_servico jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_numero text; s public.servicos;
begin
  perform set_config('app.programa', '1', true);
  v_numero := public.ordem_salvar(p_id, p, p_editar);
  perform set_config('app.programa', '', true);
  select * into s from public.servicos where ordem = p_id and empresa = public.minha_empresa() limit 1;
  -- ainda não começou: o operador passa a ver a ordem corrigida. Depois de começar, a pintura não muda
  if p_editar and s.id is not null and s.status = 'programado' then
    delete from public.servicos where id = s.id;
    s := null;
  end if;
  if s.id is null then
    perform public.servico_programar(p_servico || jsonb_build_object('campo', p ->> 'campo', 'safra', p ->> 'safra', 'dia', p ->> 'data', 'ordem', p_id,
      'nome', case when p ->> 'tipo' = 'Outro serviço' then coalesce(nullif(btrim(p ->> 'observacao'), ''), 'Outro serviço') else p ->> 'tipo' end));
  end if;
  if p_servico ->> 'operador' is not null then
    update public.ordens_funcionarios set usuario = (p_servico ->> 'operador')::uuid where id = (p ->> 'funcionario')::uuid and empresa = public.minha_empresa() and usuario is distinct from (p_servico ->> 'operador')::uuid;
  end if;
  return v_numero;
end $function$;
CREATE OR REPLACE FUNCTION public.servico_enviar(p_id uuid, p_pintura text, p_feito integer, p_estado text, p_lng double precision DEFAULT NULL::double precision, p_lat double precision DEFAULT NULL::double precision)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos; u public.perfis; v_novo text;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  if p_estado is null or p_estado not in ('andando', 'parado', 'feito') then raise exception 'SERVICO_ESTADO'; end if;
  -- até a 1.30.3 o operador podia terminar: agora só para, e quem encerra é o ADM ou o Editor
  if p_estado = 'feito' then p_estado := 'parado'; end if;
  select * into s from public.servicos where id = p_id and empresa = u.empresa for update;
  if not found then return 'sumiu'; end if;
  if s.operador is not null and s.operador <> u.id and u.papel not in ('ADM', 'EDITOR') then raise exception 'SERVICO_OUTRO'; end if;
  insert into public.servicos_pintura (servico, por, empresa, pintura) values (p_id, u.id, u.empresa, coalesce(p_pintura, ''))
    on conflict (servico, por) do update set pintura = excluded.pintura, mudou_em = now() where servicos_pintura.pintura is distinct from excluded.pintura;
  if p_estado = 'andando' and p_lng is not null and p_lat is not null and s.status <> 'feito' then
    insert into public.servicos_posicao (por, servico, empresa, nome, lng, lat) values (u.id, p_id, u.empresa, u.nome, p_lng, p_lat)
      on conflict (por) do update set servico = excluded.servico, nome = excluded.nome, lng = excluded.lng, lat = excluded.lat, mudou_em = now();
  elsif p_estado <> 'andando' then
    delete from public.servicos_posicao where por = u.id;
  end if;
  if s.status = 'feito' then return 'feito'; end if;
  -- quem para não para o serviço do colega que continua no talhão
  v_novo := case when p_estado = 'parado' and exists (select 1 from public.servicos_posicao where servico = p_id and mudou_em > now() - interval '5 minutes') then 'andando' else p_estado end;
  update public.servicos set status = v_novo, feito = greatest(feito, least(100, greatest(0, coalesce(p_feito, 0)))), inicio_em = coalesce(inicio_em, now()), fim_em = case when v_novo = 'feito' then now() end, mudou_em = now() where id = p_id;
  if s.status is distinct from v_novo then
    perform public.solo_audita('acesso', format('%s %s, %s%s', case v_novo when 'andando' then case when s.inicio_em is null then 'Começou' else 'Continuou' end when 'parado' then 'Parou' else 'Terminou' end, coalesce(s.nome, public.servico_nome(s.tipo)), lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído')), case when v_novo = 'andando' then '' else format(', com %s%% feito', greatest(s.feito, coalesce(p_feito, 0))) end));
  end if;
  return 'ok';
end $function$;
CREATE OR REPLACE FUNCTION public.servico_encerrar(p_id uuid, p_feito boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos;
begin
  if not coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  update public.servicos set status = case when p_feito then 'feito' when inicio_em is null then 'programado' else 'parado' end, fim_em = case when p_feito then now() end, mudou_em = now()
    where id = p_id and empresa = public.minha_empresa() returning * into s;
  if not found then return; end if;
  if p_feito then delete from public.servicos_posicao where servico = p_id; end if;
  perform public.solo_audita('acesso', format('%s o serviço %s, %s', case when p_feito then 'Encerrou' else 'Reabriu' end, coalesce(s.nome, public.servico_nome(s.tipo)), lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído'))));
end $function$;
CREATE OR REPLACE FUNCTION public.servico_excluir(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos;
begin
  if not coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  delete from public.servicos where id = p_id and empresa = public.minha_empresa() returning * into s;
  if found then perform public.solo_audita('acesso', format('Excluiu o serviço %s, %s, com %s%% feito', coalesce(s.nome, public.servico_nome(s.tipo)), lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído')), s.feito)); end if;
end $function$;
CREATE OR REPLACE FUNCTION public.servico_avisar(p_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos;
begin
  update public.servicos set avisado_em = now() where id = p_id and status = 'programado' and avisado_em is null returning * into s;
  if not found then return null; end if;
  return json_build_object('talhao', public.solo_talhao(s.empresa, s.campo), 'servico', coalesce(s.nome, public.servico_nome(s.tipo)), 'dia', s.dia, 'hoje', s.dia <= (now() at time zone 'America/Sao_Paulo')::date,
    'aparelhos', (select coalesce(json_agg(json_build_object('endpoint', a.endereco, 'keys', json_build_object('p256dh', a.chave, 'auth', a.segredo))), '[]') from public.aparelhos_aviso a join public.perfis p on p.id = a.usuario
      where p.empresa = s.empresa and p.ativo and p.excluir_em is null and p.funcao in ('OPERADOR', 'TECNICO') and (s.operador is null or p.id = s.operador)));
end $function$;
CREATE OR REPLACE FUNCTION public.tv_servicos(p_segredo text, p_versao text DEFAULT ''::text, p_tem uuid[] DEFAULT '{}'::uuid[])
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tvs; v_versao text;
begin
  select x.* into t from public.tvs x join public.empresas e on e.codigo = x.empresa and e.ativa and not e.excluida where x.segredo = public.tv_resumo(coalesce(p_segredo, ''));
  if not found or coalesce(t.ajustes ->> 'servicos', 'true') = 'false'
    or (select count(*) from public.plugins where empresa = t.empresa and plugin in ('tv', 'servico') and status = 'ativo') < 2 then return json_build_object('estado', 'desligado'); end if;
  select md5(concat_ws('|', count(*), max(s.mudou_em), count(*) filter (where s.status = 'andando' and s.mudou_em > now() - interval '30 minutes'), (select max(p.mudou_em) from public.servicos_pintura p where p.empresa = t.empresa)))
    into v_versao from public.servicos s where s.empresa = t.empresa;
  if v_versao = p_versao then return json_build_object('estado', 'igual'); end if;
  return json_build_object('estado', 'ok', 'versao', v_versao, 'servicos', (
    select coalesce(json_agg(json_build_object('id', s.id, 'campo', s.campo, 'safra', s.safra, 'tipo', s.tipo, 'nome', s.nome, 'cultura', s.cultura, 'largura', s.largura, 'status', s.status, 'feito', s.feito,
      'agora', s.status = 'andando' and s.mudou_em > now() - interval '30 minutes',
      -- o contorno não muda: vai uma vez só
      'contorno', case when s.status <> 'feito' and not s.id = any(coalesce(p_tem, '{}')) then s.contorno end,
      'pintura', case when s.status <> 'feito' then (select coalesce(json_agg(p.pintura order by p.por), '[]') from public.servicos_pintura p where p.servico = s.id) end) order by s.criado_em desc), '[]')
    from (select * from public.servicos where empresa = t.empresa and (status in ('andando', 'parado') or (status = 'feito' and tipo in ('colheita', 'plantio'))) order by criado_em desc limit 1000) s));
end $function$;

grant insert (usuario), update (usuario) on public.ordens_funcionarios to authenticated;
create function public.funcionario_e_operador() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.usuario is not null and not exists (select 1 from public.perfis where id = new.usuario and empresa = new.empresa and funcao in ('OPERADOR', 'TECNICO')) then raise exception 'SERVICO_OPERADOR'; end if;
  return new;
end $$;
revoke execute on function public.funcionario_e_operador() from public, anon, authenticated;
-- o nome vem depois de ordens_cadastro, que preenche a empresa
create trigger ordens_operador before insert or update of usuario on public.ordens_funcionarios for each row execute function public.funcionario_e_operador();
commit;
