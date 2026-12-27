-- TV: agenda da semana, resumo e tonéis. Sem nome de pessoa e sem custo, e só o que o Editor marcou para mostrar. Rodar depois de 056.
begin;
create or replace function public.tv_semana(p_segredo text, p_versao text default '') returns json language plpgsql stable security definer set search_path to '' as $$
declare t public.tvs; v_cenas jsonb; v_seg date := date_trunc('week', now() at time zone 'America/Sao_Paulo')::date; v_ordens json := '[]'; v_toneis json := '[]'; v_estoque json := '[]'; v_versao text;
begin
  select x.* into t from public.tvs x join public.empresas e on e.codigo = x.empresa and e.ativa and not e.excluida where x.segredo = public.tv_resumo(coalesce(p_segredo, ''));
  if not found or not exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'tv' and status = 'ativo') then return json_build_object('estado', 'desligado'); end if;
  v_cenas := coalesce(t.ajustes -> 'cenas', '[]');
  if (v_cenas ? 'agenda' or v_cenas ? 'resumo') then
    select coalesce(json_agg(x order by x.dia, x.prioridade nulls last, x.id), '[]') into v_ordens from (
      -- vai também a semana seguinte: no domingo, a agenda já mostra ela
      -- a que ainda está no rascunho do cronograma não aparece
      (select o.id, o.campo, o.local, case when o.aberta then o.data else coalesce(o.data_final, o.data) end dia, case when o.tipo = 'Outro serviço' then coalesce(nullif(left(btrim(o.observacao), 60), ''), o.tipo) else o.tipo end nome, o.prioridade, not o.aberta feita, coalesce(o.bracal, false) bracal, o.area,
          s.status = 'andando' and (s.bracal or s.mudou_em > now() - interval '30 minutes') andando, coalesce(s.feito, 0) >= 100 or (s.status = 'parado' and not coalesce(s.bracal, false)) conferir
        from public.ordens o left join lateral (select * from public.servicos s where s.ordem = o.id order by s.criado_em desc limit 1) s on true
        where o.empresa = t.empresa and exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'ordens' and status = 'ativo') and case when o.aberta then o.data <= v_seg + 13 and not (o.missao is not null and o.enviada_em is null) else coalesce(o.data_final, o.data) between v_seg and v_seg + 6 end order by o.aberta desc, o.data desc limit 400)
      union all
      (select s.id, s.campo, s.local, s.dia, coalesce(s.nome, public.servico_nome(s.tipo)), s.prioridade, s.status = 'feito', coalesce(s.bracal, false), null, s.status = 'andando' and (s.bracal or s.mudou_em > now() - interval '30 minutes'), s.status = 'parado'
        from public.servicos s where s.empresa = t.empresa and s.ordem is null and exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'servico' and status = 'ativo') and s.dia <= v_seg + 13 and (s.status <> 'feito' or s.dia >= v_seg) order by s.dia desc limit 200)) x;
  end if;
  if v_cenas ? 'toneis' and exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'toneis' and status = 'ativo') then
    select coalesce(json_agg(json_build_object('id', x.id, 'nome', x.nome, 'tipo', x.tipo, 'capacidade', x.capacidade, 'origem', x.origem, 'ref', x.ref, 'entrou', x.entrou, 'saiu', x.saiu, 'minimo', x.minimo, 'cultura', x.cultura, 'centro', x.centro) order by x.criado_em), '[]') into v_toneis from public.toneis x where x.empresa = t.empresa and not coalesce(x.oculto, false);
    select coalesce(json_agg(json_build_object('id', i.id, 'nome', i.nome, 'categoria', i.categoria, 'unidade', i.unidade, 'saldo', i.saldo)), '[]') into v_estoque from public.estoque_itens i where i.empresa = t.empresa and i.id::text in (select ref from public.toneis where empresa = t.empresa and origem = 'estoque');
  end if;
  v_versao := md5(concat_ws('|', v_seg, v_ordens, v_toneis, v_estoque));
  if v_versao = p_versao then return json_build_object('estado', 'igual'); end if;
  return json_build_object('estado', 'ok', 'versao', v_versao, 'segunda', v_seg, 'ordens', v_ordens, 'toneis', v_toneis, 'estoque', v_estoque);
end $$;
revoke all on function public.tv_semana(text, text) from public;
grant execute on function public.tv_semana(text, text) to anon, authenticated;
commit;
