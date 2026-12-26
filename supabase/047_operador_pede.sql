-- Operador pede e o Editor decide: finalizar o serviço braçal e excluir uma saída errada do tonel. Rodar depois de 046.
begin;
alter table public.avisos drop constraint avisos_para_check, add constraint avisos_para_check check (para in ('TODOS', 'ADM', 'EDITOR'));
alter policy "ver avisos" on public.avisos using ((select public.meu_papel()) = 'SUPORTE' or (empresa = (select public.minha_empresa()) and (para = 'TODOS' or (select public.meu_papel()) = para)));
create function public.avisar_editor(p_empresa text, p_titulo text, p_texto text, p_nome text) returns void language sql security definer set search_path = '' as $$
  insert into public.avisos (empresa, titulo, texto, para, por_nome) values (p_empresa, left(p_titulo, 100), left(p_texto, 2000), 'EDITOR', p_nome)
$$;

-- quem pediu para finalizar, e o que o Editor respondeu ao devolver
alter table public.servicos add column pediu text, add column devolvido text check (length(devolvido) between 1 and 200);
-- o que tinha sido iniciado na versão anterior volta para a lista
update public.servicos set status = 'programado', feito = 0, inicio_em = null where bracal and status in ('andando', 'parado') and feito < 100;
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
  if s.operador is not null and s.operador <> u.id and not coalesce(s.equipe @> jsonb_build_array(jsonb_build_object('id', u.id)), false) and u.papel not in ('ADM', 'EDITOR') then raise exception 'SERVICO_OUTRO'; end if;
  -- braçal: sem GPS e sem acompanhamento. A pessoa só pede para finalizar, e quem fecha é o Editor
  if s.bracal then
    if s.status = 'feito' then return 'feito'; end if;
    if p_estado = 'parado' and p_feito >= 100 then
      if s.feito >= 100 then return 'ok'; end if;
      update public.servicos set status = 'parado', feito = 100, inicio_em = now(), pediu = u.nome, devolvido = null, mudou_em = now() where id = p_id;
      select numero into v_novo from public.ordens where id = s.ordem;
      perform public.solo_audita('acesso', format('Pediu para finalizar %s, %s', s.nome, coalesce(s.local, lower(public.solo_talhao(s.empresa, s.campo)))));
      perform public.avisar_editor(s.empresa, 'Serviço para conferir e fechar', format('%s terminou: %s, %s.%s Abra Registro de OS para conferir, fechar ou devolver.', u.nome, s.nome, public.onde(s.empresa, s.campo, s.local), coalesce(' OS ' || v_novo || '.', '')), u.nome);
    elsif s.feito >= 100 then
      update public.servicos set status = 'programado', feito = 0, inicio_em = null, pediu = null, mudou_em = now() where id = p_id;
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

create function public.servico_devolver(p_id uuid, p_motivo text) returns void language plpgsql security definer set search_path = '' as $$
declare s public.servicos;
begin
  if public.minha_empresa() is null or not coalesce(public.pode_editar(), false) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  update public.servicos set status = 'programado', feito = 0, inicio_em = null, pediu = null, devolvido = coalesce(nullif(left(btrim(coalesce(p_motivo, '')), 200), ''), 'Confira o serviço de novo.'), mudou_em = now()
    where id = p_id and empresa = public.minha_empresa() and bracal and status <> 'feito' and feito >= 100 returning * into s;
  if found then perform public.solo_audita('acesso', format('Devolveu %s, %s: %s', s.nome, coalesce(s.local, lower(public.solo_talhao(s.empresa, s.campo))), s.devolvido)); end if;
end $$;

alter table public.tonel_movimentos add column exclusao jsonb;
create function public.tonel_pedir_exclusao(p_id uuid, p_quer boolean default true) returns void language plpgsql security definer set search_path = '' as $$
declare m public.tonel_movimentos; t public.toneis; v_nome text;
begin
  if public.minha_empresa() is null or not public.plugin_ativo('toneis') then raise exception 'TONEL_ACESSO'; end if;
  -- só a própria saída
  select * into m from public.tonel_movimentos where id = p_id and empresa = public.minha_empresa() and por = auth.uid() and tipo = 'saida' for update;
  if not found then raise exception 'TONEL_ACESSO'; end if;
  if not p_quer then update public.tonel_movimentos set exclusao = null where id = p_id; return; end if;
  if m.exclusao is not null and not m.exclusao ? 'recusou' then return; end if;
  select * into t from public.toneis where id = m.tonel;
  select nome into v_nome from public.perfis where id = auth.uid();
  update public.tonel_movimentos set exclusao = jsonb_build_object('nome', v_nome, 'em', now()) where id = p_id;
  perform public.solo_audita('acesso', format('Pediu para excluir a saída de %s kg de %s', public.os_num(m.quantidade), t.nome));
  perform public.avisar_editor(m.empresa, 'Autorizar exclusão de saída', format('%s lançou errado e pediu para excluir a saída de %s kg%s de %s, do dia %s. Abra Silos e tonéis para autorizar ou recusar.', v_nome, public.os_num(m.quantidade), case when t.tipo = 'combustivel' then format(', cerca de %s litros,', public.os_num(round(m.quantidade / 0.84))) else '' end, t.nome, to_char(m.data, 'DD/MM/YYYY')), v_nome);
end $$;
create function public.tonel_decidir_exclusao(p_id uuid, p_sim boolean) returns void language plpgsql security definer set search_path = '' as $$
declare m public.tonel_movimentos; v_tonel text; v_nome text;
begin
  if public.minha_empresa() is null or not coalesce(public.pode_editar() and public.plugin_ativo('toneis'), false) then raise exception 'TONEL_ACESSO'; end if;
  select * into m from public.tonel_movimentos where id = p_id and empresa = public.minha_empresa() for update;
  if not found or m.exclusao is null or m.exclusao ? 'recusou' then return; end if;
  select nome into v_tonel from public.toneis where id = m.tonel;
  select nome into v_nome from public.perfis where id = auth.uid();
  perform public.solo_audita('acesso', format('%s a exclusão da saída de %s kg de %s, pedida por %s', case when p_sim then 'Autorizou' else 'Recusou' end, public.os_num(m.quantidade), v_tonel, m.exclusao ->> 'nome'));
  -- apagar devolve a quantidade ao tonel
  if p_sim then delete from public.tonel_movimentos where id = p_id; else update public.tonel_movimentos set exclusao = exclusao || jsonb_build_object('recusou', v_nome) where id = p_id; end if;
end $$;
revoke execute on function public.avisar_editor(text, text, text, text), public.servico_devolver(uuid, text), public.tonel_pedir_exclusao(uuid, boolean), public.tonel_decidir_exclusao(uuid, boolean) from public, anon, authenticated;
grant execute on function public.servico_devolver(uuid, text), public.tonel_pedir_exclusao(uuid, boolean), public.tonel_decidir_exclusao(uuid, boolean) to authenticated;
commit;
