-- O operador pode começar antes do dia programado: a ordem fecha com o dia em que começou de verdade. Rodar depois de 037.
begin;
create or replace function public.ordem_fechar(p_id uuid, p jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare v_empresa text := public.minha_empresa(); o public.ordens; s record;
begin
  if v_empresa is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('os:' || v_empresa));
  select * into o from public.ordens where id = p_id and empresa = v_empresa;
  if not found then raise exception 'OS_SUMIU'; end if;
  -- outra pessoa já fechou, ou a resposta se perdeu no caminho
  if not o.aberta then return o.numero; end if;
  perform public.ordem_salvar(p_id, jsonb_build_object('etapa', 'fechada', 'campo', o.campo, 'tipo', o.tipo, 'data', least(o.data, (select min((x.inicio_em at time zone 'America/Sao_Paulo')::date) from public.servicos x where x.ordem = p_id)), 'area', o.area, 'funcionario', o.funcionario, 'maquina', o.maquina, 'implemento', o.implemento, 'observacao', o.observacao,
    'hor_inicial', o.hor_inicial, 'hor_final', case when o.hor_inicial is not null then coalesce(p -> 'hor_final', 'null') end, 'data_final', p -> 'data_final', 'horas', p -> 'horas', 'diesel_gasto', p -> 'diesel_gasto', 'abastecido', p -> 'abastecido', 'tanque', p -> 'tanque', 'diesel_preco', p -> 'diesel_preco',
    'produtos', (select coalesce(jsonb_agg(jsonb_build_object('item', x.item, 'quantidade', x.quantidade)), '[]') from public.ordens_produtos x where x.ordem = p_id)), true);
  -- nunca começou: sai da lista do operador
  delete from public.servicos where ordem = p_id and empresa = v_empresa and status <> 'feito' and inicio_em is null;
  for s in update public.servicos set status = 'feito', fim_em = now(), mudou_em = now() where ordem = p_id and empresa = v_empresa and status <> 'feito' returning id loop
    delete from public.servicos_posicao where servico = s.id;
  end loop;
  return o.numero;
end $$;
commit;
