-- Braçal: a pessoa diz que começou, sem GPS e sem acompanhamento. Rodar depois de 054.
begin;
-- quem está fazendo agora: [{id, nome, em}]. Só vale com o serviço em andamento
alter table public.servicos add column if not exists fazendo jsonb;
CREATE OR REPLACE FUNCTION public.servico_enviar(p_id uuid, p_pintura text, p_feito integer, p_estado text, p_lng double precision DEFAULT NULL::double precision, p_lat double precision DEFAULT NULL::double precision)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos; u public.perfis; v_novo text; v_quem jsonb;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  if p_estado is null or p_estado not in ('andando', 'parado', 'feito') then raise exception 'SERVICO_ESTADO'; end if;
  -- até a 1.30.3 o operador podia terminar: agora só para, e quem encerra é o ADM ou o Editor
  if p_estado = 'feito' then p_estado := 'parado'; end if;
  select * into s from public.servicos where id = p_id and empresa = u.empresa for update;
  if not found then return 'sumiu'; end if;
  if s.operador is not null and s.operador <> u.id and not coalesce(s.equipe @> jsonb_build_array(jsonb_build_object('id', u.id)), false) and u.papel not in ('ADM', 'EDITOR') then raise exception 'SERVICO_OUTRO'; end if;
  -- braçal: sem GPS e sem acompanhamento. A pessoa diz que começou e pede para finalizar, e quem fecha é o Editor
  if s.bracal then
    if s.status = 'feito' then return 'feito'; end if;
    -- quem está fazendo agora. 'inicio' e 'pausa' chegam no lugar da pintura, que o braçal não tem
    v_quem := case when s.status = 'andando' or s.feito >= 100 then coalesce(s.fazendo, '[]') else '[]' end;
    if p_pintura = 'inicio' then
      if s.status = 'andando' and v_quem @> jsonb_build_array(jsonb_build_object('id', u.id)) then return 'ok'; end if;
      select coalesce(jsonb_agg(e), '[]') into v_quem from jsonb_array_elements(v_quem) e where e ->> 'id' <> u.id::text;
      update public.servicos set status = 'andando', feito = 0, inicio_em = null, pediu = null, fazendo = v_quem || jsonb_build_array(jsonb_build_object('id', u.id, 'nome', u.nome, 'em', now())), mudou_em = now() where id = p_id;
      perform public.solo_audita('acesso', format('%s %s, %s', case when s.feito >= 100 then 'Desistiu de finalizar' else 'Começou' end, s.nome, coalesce(s.local, lower(public.solo_talhao(s.empresa, s.campo)))));
    elsif p_pintura = 'pausa' then
      if s.status <> 'andando' or not v_quem @> jsonb_build_array(jsonb_build_object('id', u.id)) then return 'ok'; end if;
      select jsonb_agg(e) into v_quem from jsonb_array_elements(v_quem) e where e ->> 'id' <> u.id::text;
      update public.servicos set status = case when v_quem is null then 'programado' else 'andando' end, fazendo = v_quem, mudou_em = now() where id = p_id;
      perform public.solo_audita('acesso', format('Parou %s, %s', s.nome, coalesce(s.local, lower(public.solo_talhao(s.empresa, s.campo)))));
    elsif p_estado = 'parado' and p_feito >= 100 then
      if s.feito >= 100 then return 'ok'; end if;
      update public.servicos set status = 'parado', feito = 100, inicio_em = now(), pediu = u.nome, fazendo = nullif(v_quem, '[]'), devolvido = null, mudou_em = now() where id = p_id;
      select numero into v_novo from public.ordens where id = s.ordem;
      perform public.solo_audita('acesso', format('Pediu para finalizar %s, %s', s.nome, coalesce(s.local, lower(public.solo_talhao(s.empresa, s.campo)))));
      perform public.avisar_editor(s.empresa, 'Serviço para conferir e fechar', format('%s terminou: %s, %s.%s Abra Registro de OS para conferir, fechar ou devolver.', u.nome, s.nome, public.onde(s.empresa, s.campo, s.local), coalesce(' OS ' || v_novo || '.', '')), u.nome);
    elsif s.feito >= 100 then
      update public.servicos set status = 'programado', feito = 0, inicio_em = null, pediu = null, fazendo = null, mudou_em = now() where id = p_id;
      perform public.solo_audita('acesso', format('Desistiu de finalizar %s, %s', s.nome, coalesce(s.local, lower(public.solo_talhao(s.empresa, s.campo)))));
    end if;
    return 'ok';
  end if;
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
  update public.servicos set status = v_novo, feito = case when bracal then least(100, greatest(0, coalesce(p_feito, 0))) else greatest(feito, least(100, greatest(0, coalesce(p_feito, 0)))) end, inicio_em = coalesce(inicio_em, now()), fim_em = case when v_novo = 'feito' then now() end, mudou_em = now() where id = p_id;
  if s.status is distinct from v_novo then
    perform public.solo_audita('acesso', format('%s %s, %s%s', case v_novo when 'andando' then case when s.inicio_em is null then 'Começou' else 'Continuou' end when 'parado' then case when s.bracal and p_feito >= 100 then 'Terminou' else 'Parou' end else 'Terminou' end, coalesce(s.nome, public.servico_nome(s.tipo)), coalesce(s.local, lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído'))), case when v_novo = 'andando' or s.tipo = 'outro' then '' else format(', com %s%% feito', greatest(s.feito, coalesce(p_feito, 0))) end));
  end if;
  return 'ok';
end $function$;
commit;
