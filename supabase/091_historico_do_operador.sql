-- O operador tem o próprio histórico: as ordens que ele abriu ou fez, já finalizadas, com relatório e sem custo.
begin;

create function public.minhas_ordens() returns uuid[] language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(o.id order by o.data desc), '{}') from public.ordens o
  where o.empresa = public.minha_empresa() and public.ve_as_ordens() and not o.aberta and (
    o.por = auth.uid()
    or exists (select 1 from public.servicos s where s.ordem = o.id and (s.operador = auth.uid() or coalesce(s.equipe @> jsonb_build_array(jsonb_build_object('id', auth.uid())), false)))
    or exists (select 1 from public.ordens_funcionarios f where f.empresa = o.empresa and f.usuario = auth.uid() and (f.id = o.funcionario or coalesce(o.equipe @> jsonb_build_array(jsonb_build_object('id', f.id)), false))))
$$;
revoke all on function public.minhas_ordens() from public, anon;
grant execute on function public.minhas_ordens() to authenticated;

CREATE OR REPLACE FUNCTION public.relatorio_emitir(p_ids uuid[], p_filtros text, p_custos boolean)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); v_letras text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; v_codigo text; c record; r public.relatorios; v_nome text; b bytea;
begin
  -- o operador emite só das ordens dele, e o custo nunca entra (só ADM e EDITOR, mais abaixo)
  if v_empresa is null or not (coalesce(public.cuida_das_ordens(), false) or (public.ve_as_ordens() and p_ids <@ public.minhas_ordens())) then raise exception 'OS_ACESSO'; end if;
  if coalesce(array_length(p_ids, 1), 0) not between 1 and 5000 then raise exception 'REL_MUDOU'; end if;
  if (select count(*) from public.relatorios where empresa = v_empresa and gerado_em > now() - interval '1 day') >= 300 then raise exception 'REL_LIMITE'; end if;
  select * into c from public.relatorio_conteudo(v_empresa, p_ids);
  -- alguém apagou ou reabriu uma ordem enquanto a tela estava aberta
  if c.qtd <> (select count(distinct x) from unnest(p_ids) x) then raise exception 'REL_MUDOU'; end if;
  -- dois sorteios juntos: sem poder adivinhar uma chave a partir de outra
  b := sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8'));
  select string_agg(substr(v_letras, 1 + get_byte(b, i) % 31, 1) || case when i in (3, 7, 11) then '-' else '' end, '' order by i) into v_codigo from generate_series(0, 15) i;
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.relatorios (codigo, empresa, empresa_nome, ordens, conteudo, qtd, horas, diesel, total, filtros, por, gerado_por)
  select v_codigo, v_empresa, (select nome from public.empresas where codigo = v_empresa), p_ids, c.hash, c.qtd, round(coalesce(sum(coalesce(k.horas, o.horas, 0)), 0), 2), round(coalesce(sum(coalesce(o.diesel_gasto, o.abastecido, 0)), 0), 2),
    case when p_custos and public.meu_papel() in ('ADM', 'EDITOR') then round(coalesce(sum(coalesce(k.mao_obra, 0) + coalesce(k.diesel, 0) + coalesce(k.produtos, 0)), 0), 2) end, left(coalesce(p_filtros, ''), 600), auth.uid(), v_nome
  from public.ordens o left join public.ordens_custos k on k.ordem = o.id where o.id = any(p_ids) and o.empresa = v_empresa returning * into r;
  perform public.audita_ordem('acesso', format('Emitiu relatório de %s ordens, chave %s', r.qtd, r.codigo));
  return json_build_object('codigo', r.codigo, 'conteudo', r.conteudo, 'gerado_em', r.gerado_em);
end $function$;

-- a hora de cada trecho: a pessoa lê a dela; as dos outros continuam só com o Escritório e a chefia
create policy "a propria" on public.servicos_tempos for select using (empresa = (select public.minha_empresa()) and pessoa = (select auth.uid()));
commit;
