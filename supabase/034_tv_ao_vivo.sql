-- A TV mostra a pintura dos serviços ao vivo. Rodar depois de 033.
begin;
-- Separado de tv_dados: muda a cada poucos segundos, e o mapa inteiro não precisa ir junto.
-- Nunca leva nome nem posição de quem trabalha: a TV fica à vista de todos.
create function public.tv_servicos(p_segredo text, p_versao text default '', p_tem uuid[] default '{}') returns json language plpgsql stable security definer set search_path = '' as $$
declare t public.tvs; v_versao text;
begin
  select x.* into t from public.tvs x join public.empresas e on e.codigo = x.empresa and e.ativa and not e.excluida where x.segredo = public.tv_resumo(coalesce(p_segredo, ''));
  if not found or coalesce(t.ajustes ->> 'servicos', 'true') = 'false'
    or (select count(*) from public.plugins where empresa = t.empresa and plugin in ('tv', 'servico') and status = 'ativo') < 2 then return json_build_object('estado', 'desligado'); end if;
  select md5(concat_ws('|', count(*), max(s.mudou_em), count(*) filter (where s.status = 'andando' and s.mudou_em > now() - interval '30 minutes'), (select max(p.mudou_em) from public.servicos_pintura p where p.empresa = t.empresa)))
    into v_versao from public.servicos s where s.empresa = t.empresa;
  if v_versao = p_versao then return json_build_object('estado', 'igual'); end if;
  return json_build_object('estado', 'ok', 'versao', v_versao, 'servicos', (
    select coalesce(json_agg(json_build_object('id', s.id, 'campo', s.campo, 'safra', s.safra, 'tipo', s.tipo, 'cultura', s.cultura, 'largura', s.largura, 'status', s.status, 'feito', s.feito,
      'agora', s.status = 'andando' and s.mudou_em > now() - interval '30 minutes',
      -- o contorno não muda: vai uma vez só
      'contorno', case when s.status <> 'feito' and not s.id = any(coalesce(p_tem, '{}')) then s.contorno end,
      'pintura', case when s.status <> 'feito' then (select coalesce(json_agg(p.pintura order by p.por), '[]') from public.servicos_pintura p where p.servico = s.id) end) order by s.criado_em desc), '[]')
    from (select * from public.servicos where empresa = t.empresa and (status in ('andando', 'parado') or (status = 'feito' and tipo in ('colheita', 'plantio'))) order by criado_em desc limit 1000) s));
end $$;
revoke execute on function public.tv_servicos(text, text, uuid[]) from public, anon, authenticated;
grant execute on function public.tv_servicos(text, text, uuid[]) to anon, authenticated;
commit;
