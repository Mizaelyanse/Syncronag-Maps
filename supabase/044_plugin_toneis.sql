-- Silos e tonéis viram plugin: sem ele ativo, ninguém vê nem mexe. O que já existe fica guardado. Rodar depois de 043.
begin;
alter policy "adm e editor veem toneis" on public.toneis using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR') and (select public.plugin_ativo('toneis')));
alter policy "editor cria toneis" on public.toneis with check (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and (select public.plugin_ativo('toneis')));
alter policy "editor muda toneis" on public.toneis using (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and (select public.plugin_ativo('toneis'))) with check (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and (select public.plugin_ativo('toneis')));
alter policy "editor exclui toneis" on public.toneis using (empresa = (select public.minha_empresa()) and (select public.pode_editar()) and (select public.plugin_ativo('toneis')));
alter policy "adm e editor veem movimentos" on public.tonel_movimentos using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR') and (select public.plugin_ativo('toneis')));
CREATE OR REPLACE FUNCTION public.tonel_mover(p_id uuid, p_tonel uuid, p_tipo text, p_quilos numeric, p_data date, p_observacao text DEFAULT ''::text, p_colheita uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); t public.toneis; v_nome text;
begin
  if v_empresa is null or not coalesce(public.pode_editar() and public.plugin_ativo('toneis'), false) then raise exception 'TONEL_ACESSO'; end if;
  if exists (select 1 from public.tonel_movimentos where id = p_id) then return; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'TONEL_DATA'; end if;
  if p_quilos is null or not (p_quilos > 0) then raise exception 'TONEL_VALOR'; end if;
  select * into t from public.toneis where id = p_tonel and empresa = v_empresa for update;
  if not found or t.origem <> 'manual' then raise exception 'TONEL_SUMIU'; end if;
  if p_colheita is not null and not exists (select 1 from public.colheitas where id = p_colheita and empresa = v_empresa) then raise exception 'TONEL_ACESSO'; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, observacao, colheita, por, por_nome) values (p_id, p_tonel, v_empresa, p_tipo, round(p_quilos, 1), p_data, left(btrim(coalesce(p_observacao, '')), 120), p_colheita, auth.uid(), v_nome);
  perform public.solo_audita('acesso', format('%s de %s kg %s %s', case p_tipo when 'entrada' then 'Entrada' else 'Saída' end, public.os_num(round(p_quilos, 1)), case p_tipo when 'entrada' then 'em' else 'de' end, t.nome));
end $function$;
CREATE OR REPLACE FUNCTION public.tonel_desfazer(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.tonel_movimentos;
begin
  if not coalesce(public.pode_editar() and public.plugin_ativo('toneis'), false) then raise exception 'TONEL_ACESSO'; end if;
  -- o que veio da colheita se desfaz na entrada da colheita
  delete from public.tonel_movimentos where id = p_id and empresa = public.minha_empresa() and colheita is null returning * into m;
  if found then perform public.solo_audita('excluiu', format('%s de %s kg, %s', case m.tipo when 'entrada' then 'Entrada' else 'Saída' end, public.os_num(m.quantidade), coalesce((select nome from public.toneis where id = m.tonel), ''))); end if;
end $function$;
CREATE OR REPLACE FUNCTION public.limpar_exclusoes()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p record; e record; v_validos text[]; v_marca text;
begin
  for e in select codigo from public.empresas where excluida and excluir_em <= now() and codigo <> 'syncronag' loop
    begin
      delete from public.pedidos where empresa = e.codigo;
      delete from public.auditoria_selos where empresa = e.codigo;
      delete from public.auditoria where empresa = e.codigo;
      delete from public.avisos where empresa = e.codigo;
      delete from public.maps_plugin_items where empresa = e.codigo;
      delete from public.maps_items where empresa = e.codigo;
      delete from public.plugins where empresa = e.codigo;
      delete from auth.users where id in (select id from public.perfis where empresa = e.codigo);
      delete from public.empresas where codigo = e.codigo;
    exception when others then raise warning 'exclusão de %: %', e.codigo, sqlerrm; end;
  end loop;

  for p in select * from public.perfis where excluir_em <= now() or vence_em <= now() loop
    begin
      -- o histórico da empresa continua, sem o nome da pessoa
      select coalesce(array_agg(s.codigo), '{}') into v_validos from public.auditoria_selos s, lateral public.auditoria_resumida(s.empresa, s.de, s.ate) c where s.empresa = p.empresa and c.hash = s.hash;
      v_marca := p.nome || ' (' || p.login || ')';
      update public.auditoria set alvo = replace(replace(alvo, 'Usuário ' || v_marca, 'Usuário excluído'), v_marca, 'usuário excluído') where empresa = p.empresa and position(v_marca in alvo) > 0;
      update public.auditoria set por = null, por_nome = 'Usuário excluído',
        antes = case when tipo = 'acesso' then null else antes end, depois = case when tipo = 'acesso' then null else depois end
        where empresa = p.empresa and por = p.id;
      update public.pedidos set perfil_nome = 'Usuário excluído', motivo = '' where perfil = p.id;
      update public.pedidos set por = null, por_nome = 'Usuário excluído' where por = p.id;
      update public.ordens set por = null, por_nome = 'Usuário excluído' where por = p.id;
      -- estes guardam só o nome: não mexe se outra pessoa da empresa se chama igual
      if not exists (select 1 from public.perfis x where x.empresa = p.empresa and x.nome = p.nome and x.id <> p.id) then
        update public.estoque_movimentos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.tonel_movimentos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.solo_laudos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.tvs set ligada_por = 'Usuário excluído' where empresa = p.empresa and ligada_por = p.nome;
      end if;
      update public.auditoria_selos s set hash = c.hash, nota = 'Selo refeito em ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || ': o nome de uma pessoa saiu por exclusão de dados. O restante não mudou.'
        from public.auditoria_selos b, lateral public.auditoria_resumida(b.empresa, b.de, b.ate) c
        where b.codigo = s.codigo and s.codigo = any (v_validos) and c.hash <> s.hash;
      delete from auth.users where id = p.id;
    exception when others then raise warning 'exclusão do perfil %: %', p.id, sqlerrm; end;
  end loop;
end $function$;
commit;
