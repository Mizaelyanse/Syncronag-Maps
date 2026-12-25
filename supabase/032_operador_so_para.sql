-- O operador inicia e para. A área fica em espera, com a pintura guardada, até o ADM ou o Editor encerrar. Rodar depois de 031.
begin;
create or replace function public.servico_enviar(p_id uuid, p_pintura text, p_feito integer, p_estado text, p_lng double precision default null, p_lat double precision default null) returns text language plpgsql security definer set search_path = '' as $$
declare s public.servicos; u public.perfis; v_novo text;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  if p_estado is null or p_estado not in ('andando', 'parado', 'feito') then raise exception 'SERVICO_ESTADO'; end if;
  -- até a 1.30.3 o operador podia terminar: agora só para, e quem encerra é o ADM ou o Editor
  if p_estado = 'feito' then p_estado := 'parado'; end if;
  select * into s from public.servicos where id = p_id and empresa = u.empresa for update;
  if not found then return 'sumiu'; end if;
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
    perform public.solo_audita('acesso', format('%s %s, %s%s', case v_novo when 'andando' then case when s.inicio_em is null then 'Começou' else 'Continuou' end when 'parado' then 'Parou' else 'Terminou' end, public.servico_nome(s.tipo), lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído')), case when v_novo = 'andando' then '' else format(', com %s%% feito', greatest(s.feito, coalesce(p_feito, 0))) end));
  end if;
  return 'ok';
end $$;
commit;
