-- Diretoria e Coordenadoria, permissões novas do Escritório, uma pessoa com duas funções e fazenda principal protegida.

-- Diretoria tem o mesmo poder da Coordenadoria, que por dentro continua ADM: versão antiga do aplicativo segue entrando
alter table public.perfis drop constraint if exists perfis_funcao;
alter table public.perfis add constraint perfis_funcao check ((papel = 'SUPORTE' and funcao = 'SUPORTE') or (papel = 'ADM' and funcao in ('ADM', 'DIRETOR', 'TI')) or (papel = 'EDITOR' and funcao = 'EDITOR') or (papel = 'TECNICO' and funcao in ('TECNICO', 'OPERADOR', 'VISITANTE')));
-- quem manda e também opera: um login só, com o botão "Vou trabalhar agora"
alter table public.perfis add column if not exists opera boolean not null default false;
create or replace function public.trabalha(p_funcao text, p_opera boolean) returns boolean language sql immutable set search_path to '' as $$ select p_funcao in ('OPERADOR', 'TECNICO') or (coalesce(p_opera, false) and p_funcao <> 'VISITANTE' and p_funcao <> 'SUPORTE') $$;
revoke all on function public.trabalha(text, boolean) from public, anon;
grant execute on function public.trabalha(text, boolean) to authenticated;
create or replace function public.pessoa_opera(p_pessoa uuid, p_sim boolean) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis; x public.perfis;
begin
  select * into u from public.perfis where id = auth.uid(); select * into x from public.perfis where id = p_pessoa;
  if u.papel = 'SUPORTE' and public.meu_papel() = 'SUPORTE' then null;
  elsif public.minha_empresa() is null or x.empresa is distinct from u.empresa or not (u.papel = 'ADM' or (u.papel = 'EDITOR' and u.id = x.id)) then raise exception 'PESSOA_ACESSO'; end if;
  if x.id is null or x.papel not in ('ADM', 'EDITOR') then raise exception 'PESSOA_ACESSO'; end if;
  update public.perfis set opera = p_sim where id = p_pessoa and opera is distinct from p_sim;
  if found then insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) values (x.empresa, u.id, u.nome, u.funcao, 'acesso', format('%s %s', x.nome, case when p_sim then 'também trabalha no campo' else 'deixou de trabalhar no campo' end)); end if;
end $$;
revoke all on function public.pessoa_opera(uuid, boolean) from public, anon;
grant execute on function public.pessoa_opera(uuid, boolean) to authenticated;

-- quem mexe nas ordens: o Escritório. A chefia, só quando a empresa trabalha pela Lista. No Cronograma ela assiste, e o servidor concorda
create or replace function public.mexe_nas_ordens() returns boolean language sql stable security definer set search_path to '' as $$
  select public.plugin_ativo('ordens') and (coalesce(public.pode_editar(), false) or (coalesce(public.meu_papel() = 'ADM', false) and public.minha_lista()))
$$;
revoke all on function public.mexe_nas_ordens() from public, anon;
grant execute on function public.mexe_nas_ordens() to authenticated;

-- o Escritório passa a ver pessoas, auditoria, custos e salários da própria empresa
drop policy if exists "ver perfis" on public.perfis;
create policy "ver perfis" on public.perfis for select using ((select public.meu_papel()) = 'SUPORTE' or ((select public.meu_papel()) in ('ADM', 'EDITOR') and empresa = (select public.minha_empresa())));
drop policy if exists "ver auditoria" on public.auditoria;
create policy "ver auditoria" on public.auditoria for select using ((select public.meu_papel()) = 'SUPORTE' or ((select public.meu_papel()) in ('ADM', 'EDITOR') and empresa = (select public.minha_empresa())));
drop policy if exists "ver selos" on public.auditoria_selos;
create policy "ver selos" on public.auditoria_selos for select using ((select public.meu_papel()) = 'SUPORTE' or ((select public.meu_papel()) in ('ADM', 'EDITOR') and empresa = (select public.minha_empresa())));
drop policy if exists "adm vê" on public.ordens_custos; drop policy if exists "chefia e escritorio" on public.ordens_custos;
create policy "chefia e escritorio" on public.ordens_custos for select using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR') and (select public.plugin_ativo('ordens')));
drop policy if exists "adm cuida" on public.ordens_salarios; drop policy if exists "chefia e escritorio" on public.ordens_salarios;
create policy "chefia e escritorio" on public.ordens_salarios for all using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR') and (select public.plugin_ativo('ordens'))) with check (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR') and (select public.plugin_ativo('ordens')));
drop policy if exists "adm ve relatorios" on public.relatorios; drop policy if exists "chefia e escritorio" on public.relatorios;
create policy "chefia e escritorio" on public.relatorios for select using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR'));
drop policy if exists "escritorio e chefia" on public.contas;
create policy "escritorio e chefia" on public.contas for select using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR') and (select public.plugin_ativo('ordens')));
-- cadastros: ler, os dois. Mudar, quem mexe nas ordens
drop policy if exists "cuida" on public.estoque_itens; drop policy if exists "le" on public.estoque_itens; drop policy if exists "muda" on public.estoque_itens;
create policy "le" on public.estoque_itens for select using (empresa = (select public.minha_empresa()) and (select public.cuida_das_ordens()));
create policy "muda" on public.estoque_itens for all using (empresa = (select public.minha_empresa()) and (select public.mexe_nas_ordens())) with check (empresa = (select public.minha_empresa()) and (select public.mexe_nas_ordens()));
drop policy if exists "cuida" on public.ordens_equipamentos; drop policy if exists "le" on public.ordens_equipamentos; drop policy if exists "muda" on public.ordens_equipamentos;
create policy "le" on public.ordens_equipamentos for select using (empresa = (select public.minha_empresa()) and ((select public.cuida_das_ordens()) or (select public.pode_editar() and public.plugin_ativo('toneis'))));
create policy "muda" on public.ordens_equipamentos for all using (empresa = (select public.minha_empresa()) and ((select public.mexe_nas_ordens()) or (select public.pode_editar() and public.plugin_ativo('toneis')))) with check (empresa = (select public.minha_empresa()) and ((select public.mexe_nas_ordens()) or (select public.pode_editar() and public.plugin_ativo('toneis'))));
drop policy if exists "cuida" on public.ordens_funcionarios; drop policy if exists "le" on public.ordens_funcionarios; drop policy if exists "muda" on public.ordens_funcionarios;
create policy "le" on public.ordens_funcionarios for select using (empresa = (select public.minha_empresa()) and (select public.cuida_das_ordens()));
create policy "muda" on public.ordens_funcionarios for all using (empresa = (select public.minha_empresa()) and (select public.mexe_nas_ordens())) with check (empresa = (select public.minha_empresa()) and (select public.mexe_nas_ordens()));

-- desligar o celular de alguém: sai de todos os aparelhos. A pintura que ainda está nele continua chegando pela chave do aparelho
create or replace function public.pessoa_desligar(p_pessoa uuid) returns int language plpgsql security definer set search_path to '' as $$
declare u public.perfis; x public.perfis; n int;
begin
  select * into u from public.perfis where id = auth.uid(); select * into x from public.perfis where id = p_pessoa;
  if x.id is null or x.id = u.id then raise exception 'PESSOA_ACESSO'; end if;
  if coalesce(public.meu_papel(), '') <> 'SUPORTE' and (public.minha_empresa() is null or x.empresa <> u.empresa or not coalesce((u.papel = 'ADM' and x.papel in ('EDITOR', 'TECNICO')) or (u.papel = 'EDITOR' and x.papel = 'TECNICO'), false)) then raise exception 'PESSOA_ACESSO'; end if;
  delete from auth.sessions where user_id = p_pessoa;
  get diagnostics n = row_count;
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) values (x.empresa, u.id, u.nome, u.funcao, 'acesso', format('Desligou %s de %s', case n when 1 then 'o aparelho' else 'os aparelhos' end, x.nome));
  return n;
end $$;
revoke all on function public.pessoa_desligar(uuid) from public, anon;
grant execute on function public.pessoa_desligar(uuid) to authenticated;

-- a fazenda do contrato: o nome e a exclusão são só com o suporte
alter table public.empresas add column if not exists principal text;
update public.empresas e set principal = (select id from public.maps_items where empresa = e.codigo and kind = 'farms' and not deleted and coalesce(data ->> 'tipo', '') <> 'curral' order by (id = 'principal') desc, created_at, id limit 1) where principal is null;
create or replace function public.fazenda_principal() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_principal text;
begin
  if current_setting('app.principal', true) = '1' or current_setting('app.devolve', true) = '1' then return new; end if;
  select principal into v_principal from public.empresas where codigo = new.empresa;
  if v_principal is null and tg_op = 'INSERT' and not new.deleted and coalesce(new.data ->> 'tipo', '') <> 'curral' then
    update public.empresas set principal = new.id where codigo = new.empresa and principal is null; return new;
  end if;
  if tg_op = 'INSERT' or auth.uid() is null or public.meu_papel() = 'SUPORTE' then return new; end if;
  -- recusa sem parar o resto da sincronização: o nome volta ao que era, e a fazenda continua
  if new.id = v_principal and not old.deleted then
    if new.deleted then new.deleted := false; new.data := old.data; end if;
    if new.data ->> 'name' is distinct from old.data ->> 'name' then new.data := jsonb_set(new.data, '{name}', old.data -> 'name'); end if;
    new.data := new.data - 'arquivada';
  elsif not new.deleted and new.data ->> 'name' is distinct from old.data ->> 'name' and (btrim(coalesce(new.data ->> 'name', '')) = '' or exists (select 1 from public.maps_items x where x.empresa = new.empresa and x.kind = 'farms' and x.id <> new.id and not x.deleted and lower(btrim(x.data ->> 'name')) = lower(btrim(new.data ->> 'name')))) then
    new.data := jsonb_set(new.data, '{name}', old.data -> 'name');
  end if;
  return new;
end $$;
drop trigger if exists maps_items_a_principal on public.maps_items;
create trigger maps_items_a_principal before insert or update on public.maps_items for each row when (new.kind = 'farms') execute function public.fazenda_principal();
create or replace function public.principal_mudar(p_empresa text, p_fazenda text, p_nome text) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis; v_antes text; v_nome text := btrim(coalesce(p_nome, ''));
begin
  if coalesce(public.meu_papel(), '') <> 'SUPORTE' then raise exception 'PESSOA_ACESSO'; end if;
  select * into u from public.perfis where id = auth.uid();
  select data ->> 'name' into v_antes from public.maps_items where empresa = p_empresa and kind = 'farms' and id = p_fazenda and not deleted;
  if not found then raise exception 'FAZENDA_SUMIU'; end if;
  if v_nome = '' or exists (select 1 from public.maps_items where empresa = p_empresa and kind = 'farms' and id <> p_fazenda and not deleted and lower(btrim(data ->> 'name')) = lower(v_nome)) then raise exception 'FAZENDA_NOME'; end if;
  update public.empresas set principal = p_fazenda where codigo = p_empresa;
  perform set_config('app.principal', '1', true);
  update public.maps_items set data = jsonb_set(data, '{name}', to_jsonb(left(v_nome, 80))) where empresa = p_empresa and kind = 'farms' and id = p_fazenda and data ->> 'name' <> v_nome;
  perform set_config('app.principal', '0', true);
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) values (p_empresa, u.id, u.nome, u.funcao, 'alterou', left(format('Fazenda principal: %s%s', v_nome, case when v_antes <> v_nome then ', antes ' || v_antes else '' end), 200));
end $$;
create or replace function public.fazendas_da_empresa(p_empresa text) returns table (id text, nome text, principal boolean) language sql stable security definer set search_path to '' as $$
  select m.id, m.data ->> 'name', m.id = e.principal from public.maps_items m join public.empresas e on e.codigo = m.empresa where m.empresa = p_empresa and m.kind = 'farms' and not m.deleted and coalesce(m.data ->> 'tipo', '') <> 'curral' and public.meu_papel() = 'SUPORTE' order by m.id = e.principal desc, m.created_at
$$;
revoke all on function public.fazendas_da_empresa(text) from public, anon;
grant execute on function public.fazendas_da_empresa(text) to authenticated;
revoke all on function public.principal_mudar(text, text, text), public.fazenda_principal() from public, anon;
grant execute on function public.principal_mudar(text, text, text) to authenticated;
revoke all on function public.fazenda_principal() from authenticated;

CREATE OR REPLACE FUNCTION public.conta_excluir(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.contas;
begin
  if public.minha_empresa() is null or not coalesce(public.meu_papel() in ('ADM', 'EDITOR') and public.plugin_ativo('ordens'), false) then raise exception 'CONTA_ACESSO'; end if;
  delete from public.contas where id = p_id and empresa = public.minha_empresa() returning * into c;
  if found then perform public.solo_audita('excluiu', left(format('Conta %s, %s, de %s', c.descricao, public.reais(c.valor), to_char(c.data, 'DD/MM/YYYY')), 300)); end if;
end $function$;

CREATE OR REPLACE FUNCTION public.contas_salvar(p jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); u public.perfis; x jsonb; n int := 0; v_soma numeric := 0; v_onde text; v_antes public.contas; v_nova public.contas;
begin
  select * into u from public.perfis where id = auth.uid();
  if v_empresa is null or not coalesce(public.meu_papel() in ('ADM', 'EDITOR') and public.plugin_ativo('ordens'), false) then raise exception 'CONTA_ACESSO'; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) not between 1 and 500 then raise exception 'CONTA_LIMITE'; end if;
  if (select count(*) from public.contas where empresa = v_empresa) + jsonb_array_length(p) > 20000 then raise exception 'CONTA_LIMITE'; end if;
  for x in select * from jsonb_array_elements(p) loop
    if x ->> 'campo' is not null and not exists (select 1 from public.maps_items where empresa = v_empresa and kind = 'fields' and id = x ->> 'campo') then raise exception 'CONTA_LUGAR'; end if;
    if x ->> 'fazenda' is not null and not exists (select 1 from public.maps_items where empresa = v_empresa and kind = 'farms' and id = x ->> 'fazenda') then raise exception 'CONTA_LUGAR'; end if;
    if (x ->> 'data')::date not between date '2000-01-01' and current_date + 400 then raise exception 'CONTA_DATA'; end if;
    if (x ->> 'valor')::numeric <= 0 then raise exception 'CONTA_VALOR'; end if;
    select * into v_antes from public.contas where id = (x ->> 'id')::uuid;
    if found and v_antes.empresa <> v_empresa then raise exception 'CONTA_ACESSO'; end if;
    insert into public.contas as c (id, empresa, campo, fazenda, data, descricao, quem, nota, valor, por, por_nome) values ((x ->> 'id')::uuid, v_empresa, x ->> 'campo', x ->> 'fazenda', (x ->> 'data')::date, btrim(x ->> 'descricao'), btrim(coalesce(x ->> 'quem', '')), btrim(coalesce(x ->> 'nota', '')), round((x ->> 'valor')::numeric, 2), u.id, u.nome)
      on conflict (id) do update set campo = excluded.campo, fazenda = excluded.fazenda, data = excluded.data, descricao = excluded.descricao, quem = excluded.quem, nota = excluded.nota, valor = excluded.valor, mudou_em = now() returning * into v_nova;
    if v_antes.id is not null then perform public.solo_audita('alterou', left(format('Conta %s, de %s para %s, %s', v_antes.descricao, public.reais(v_antes.valor), public.reais(v_nova.valor), to_char(v_nova.data, 'DD/MM/YYYY')), 300)); end if;
    n := n + 1; v_soma := v_soma + v_nova.valor;
  end loop;
  if n = 1 and v_antes.id is null then
    v_onde := coalesce(lower(public.solo_talhao(v_empresa, v_nova.campo)), 'fazenda');
    perform public.solo_audita('criou', left(format('Conta %s, %s, %s', v_nova.descricao, public.reais(v_nova.valor), v_onde), 300));
  elsif n > 1 then perform public.solo_audita('criou', format('%s contas coladas da planilha, somando %s', n, public.reais(v_soma))); end if;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.cuida_dos_tratos()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.minha_empresa() is not null and exists (select 1 from public.perfis where id = auth.uid() and (papel = 'ADM' or public.trabalha(funcao, opera)))
$function$;

CREATE OR REPLACE FUNCTION public.estoque_descartar(p_id uuid, p_item uuid, p_quantidade numeric, p_data date, p_motivo text, p_observacao text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); i public.estoque_itens; v_nome text; v_q numeric := round(p_quantidade, 3); v_motivo text := left(btrim(coalesce(p_motivo, '')), 60); v_obs text := left(btrim(coalesce(p_observacao, '')), 200);
begin
  if v_empresa is null or not public.mexe_nas_ordens() then raise exception 'OS_ACESSO'; end if;
  if exists (select 1 from public.estoque_movimentos where id = p_id) then return; end if;
  select * into i from public.estoque_itens where id = p_item and empresa = v_empresa for update;
  if not found then raise exception 'OS_CADASTRO'; end if;
  if v_q is null or v_q <= 0 then raise exception 'ESTOQUE_VALOR'; end if;
  if v_q > i.saldo then raise exception 'ESTOQUE_FALTA|%|% %', i.nome, public.os_num(i.saldo), i.unidade; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'OS_DATA'; end if;
  if v_motivo = '' or (v_motivo = 'Outro' and v_obs = '') then raise exception 'ESTOQUE_MOTIVO'; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  update public.estoque_itens set saldo = saldo - v_q where id = p_item;
  insert into public.estoque_movimentos (id, empresa, item, tipo, quantidade, valor, data, observacao, motivo, por_nome) values (p_id, v_empresa, p_item, 'ajuste', -v_q, i.custo, p_data, v_obs, v_motivo, v_nome);
  perform public.solo_audita('alterou', format('Descarte de %s %s de %s: %s', public.os_num(v_q), i.unidade, i.nome, lower(v_motivo)));
end $function$;

CREATE OR REPLACE FUNCTION public.estoque_desfazer(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); m public.estoque_movimentos; i public.estoque_itens;
begin
  if v_empresa is null or not public.mexe_nas_ordens() then raise exception 'OS_ACESSO'; end if;
  select * into m from public.estoque_movimentos where id = p_id and empresa = v_empresa and tipo = 'entrada';
  if not found then raise exception 'OS_CADASTRO'; end if;
  select * into i from public.estoque_itens where id = m.item for update;
  delete from public.estoque_movimentos where id = p_id;
  if not found then return; end if;
  if i.saldo < m.quantidade then raise exception 'ESTOQUE_FALTA|%|%|%', i.nome, trim_scale(i.saldo), i.unidade; end if;
  update public.estoque_itens set saldo = saldo - m.quantidade, custo = case when saldo > m.quantidade then greatest(0, (saldo * custo - m.quantidade * m.valor) / (saldo - m.quantidade)) else custo end where id = i.id;
  perform public.solo_audita('excluiu', 'Entrada de ' || trim_scale(m.quantidade) || ' ' || i.unidade || ' de ' || i.nome);
  perform public.audita_ordem('sinalizado', format('Sinalizado: entrada de %s %s de %s, de %s, foi desfeita', public.os_num(m.quantidade), i.unidade, i.nome, to_char(m.data, 'DD/MM/YYYY')));
end $function$;

CREATE OR REPLACE FUNCTION public.estoque_mover(p_id uuid, p_item uuid, p_tipo text, p_quantidade numeric, p_valor numeric, p_data date, p_observacao text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); i public.estoque_itens; v_nome text; v_q numeric := round(p_quantidade, 3);
begin
  if v_empresa is null or not public.mexe_nas_ordens() then raise exception 'OS_ACESSO'; end if;
  select * into i from public.estoque_itens where id = p_item and empresa = v_empresa for update;
  if not found then raise exception 'OS_CADASTRO'; end if;
  if exists (select 1 from public.estoque_movimentos where id = p_id) then return; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'OS_DATA'; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  if p_tipo = 'entrada' then
    if v_q is null or v_q <= 0 or p_valor is null or p_valor < 0 then raise exception 'ESTOQUE_VALOR'; end if;
    perform public.estoque_soma(p_item, v_q, p_valor);
  elsif p_tipo = 'ajuste' then
    if v_q is null or v_q < 0 then raise exception 'ESTOQUE_VALOR'; end if;
    v_q := v_q - i.saldo;
    if v_q = 0 then return; end if;
    update public.estoque_itens set saldo = saldo + v_q where id = p_item;
  else raise exception 'ESTOQUE_VALOR'; end if;
  insert into public.estoque_movimentos (id, empresa, item, tipo, quantidade, valor, data, observacao, por_nome) values (p_id, v_empresa, p_item, p_tipo, v_q, case p_tipo when 'entrada' then p_valor else i.custo end, p_data, coalesce(p_observacao, ''), v_nome);
  perform public.solo_audita('alterou', 'Estoque de ' || i.nome || ': ' || case p_tipo when 'entrada' then 'entrada de ' else 'ajuste de ' end || trim_scale(v_q) || ' ' || i.unidade);
  if v_q < 0 then perform public.audita_ordem('sinalizado', format('Sinalizado: estoque de %s diminuído à mão, de %s para %s %s. Motivo: %s', i.nome, public.os_num(i.saldo), public.os_num(i.saldo + v_q), i.unidade, coalesce(nullif(p_observacao, ''), 'não informado'))); end if;
end $function$;

CREATE OR REPLACE FUNCTION public.funcionario_de(p_pessoa uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid; u public.perfis;
begin
  select id into v from public.ordens_funcionarios where usuario = p_pessoa order by ativo desc, criado_em limit 1;
  if v is not null then return v; end if;
  select * into u from public.perfis where id = p_pessoa;
  if not found or not public.trabalha(u.funcao, u.opera) then return null; end if;
  insert into public.ordens_funcionarios (empresa, nome, cargo, usuario) values (u.empresa, left(rpad(btrim(u.nome), 3, '.'), 80), 'Operador', u.id)
    on conflict (empresa, lower(btrim(nome))) do update set usuario = coalesce(public.ordens_funcionarios.usuario, excluded.usuario) returning id into v;
  return v;
end $function$;

CREATE OR REPLACE FUNCTION public.funcionario_e_operador()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.usuario is not null and not exists (select 1 from public.perfis where id = new.usuario and empresa = new.empresa and public.trabalha(funcao, opera)) then raise exception 'SERVICO_OPERADOR'; end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.meu_perfil()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'funcao', p.funcao, 'trocarSenha', p.trocar_senha,
    'jeito', e.jeito, 'opera', p.opera, 'principal', e.principal, 'telefone', p.telefone, 'aceitarTermos', p.funcao in ('ADM', 'DIRETOR') and (p.aceitou_em is null or p.aceitou_em < '2026-12-30 20:00:00+00'), 'venceEm', p.vence_em,
    'editaMapa', p.papel = 'EDITOR' or (p.papel = 'ADM' and e.adm_edita),
    'logo', (select extract(epoch from l.alterado_em)::bigint from public.empresas_logo l where l.empresa = p.empresa),
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and (p.vence_em is null or p.vence_em > now()) and e.ativa and not e.excluida and public.sessao_ok()
$function$;

CREATE OR REPLACE FUNCTION public.novidades(p_chave text, p_desde timestamp with time zone)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare k public.entregas; u public.perfis; v_desde timestamptz := greatest(coalesce(p_desde, now()), now() - interval '2 days');
begin
  update public.entregas set usada_em = now() where chave = encode(sha256(convert_to(coalesce(p_chave, ''), 'UTF8')), 'hex') returning * into k;
  if not found then raise exception 'SERVICO_CHAVE'; end if;
  select p.* into u from public.perfis p join public.empresas e on e.codigo = p.empresa and e.ativa and not e.excluida where p.id = k.pessoa and p.ativo and p.excluir_em is null and public.trabalha(p.funcao, p.opera) and exists (select 1 from public.plugins where empresa = p.empresa and plugin = 'servico' and status = 'ativo');
  if not found then return json_build_object('agora', now(), 'novos', '[]'::json); end if;
  return json_build_object('agora', now(), 'novos', (select coalesce(json_agg(json_build_object('nome', coalesce(s.nome, public.servico_nome(s.tipo)), 'onde', coalesce(s.local, public.solo_talhao(s.empresa, s.campo)), 'urgente', s.prioridade = 1, 'devolvido', s.devolvido is not null) order by s.prioridade nulls last, s.dia), '[]') from (select * from public.servicos s where s.empresa = u.empresa and s.status in ('programado', 'parado') and s.terminou_em is null
      and (s.operador = u.id or s.equipe @> jsonb_build_array(jsonb_build_object('id', u.id)) or (s.operador is null and s.equipe is null)) and (s.criado_em > v_desde or (s.devolvido is not null and s.mudou_em > v_desde)) and not exists (select 1 from public.ordens o where o.id = s.ordem and o.por = u.id) order by s.prioridade nulls last limit 6) s));
end $function$;

CREATE OR REPLACE FUNCTION public.operador_vira_funcionario()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if public.trabalha(new.funcao, new.opera) and new.empresa <> 'syncronag' and length(btrim(new.nome)) between 3 and 80 and not exists (select 1 from public.ordens_funcionarios where usuario = new.id) then
    begin
      insert into public.ordens_funcionarios (empresa, nome, cargo, usuario) values (new.empresa, btrim(new.nome), 'Operador', new.id)
        on conflict (empresa, lower(btrim(nome))) do update set usuario = excluded.usuario where public.ordens_funcionarios.usuario is null;
    exception when others then raise warning 'funcionário de %: %', new.id, sqlerrm; end;
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.ordem_fechar(p_id uuid, p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); o public.ordens; s record;
begin
  if v_empresa is null or not public.mexe_nas_ordens() then raise exception 'OS_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('os:' || v_empresa));
  select * into o from public.ordens where id = p_id and empresa = v_empresa;
  if not found then raise exception 'OS_SUMIU'; end if;
  -- outra pessoa já fechou, ou a resposta se perdeu no caminho
  if not o.aberta then return o.numero; end if;
  if o.falta_produto and jsonb_typeof(p -> 'produtos') is distinct from 'array' then raise exception 'OS_PRODUTO'; end if;
  if o.por_dia then p := jsonb_build_object('data_final', coalesce(p ->> 'data_final', (select max((x.terminou_em at time zone 'America/Sao_Paulo')::date)::text from public.servicos x where x.ordem = p_id), (now() at time zone 'America/Sao_Paulo')::date::text)) || (p - 'data_final'); end if;
  perform public.ordem_salvar(p_id, jsonb_build_object('etapa', 'fechada', 'campo', o.campo, 'tipo', o.tipo, 'data', least(o.data, coalesce((select min((x.inicio_em at time zone 'America/Sao_Paulo')::date) from public.servicos x where x.ordem = p_id), (p ->> 'data_final')::date)), 'area', o.area, 'funcionario', o.funcionario, 'maquina', o.maquina, 'implemento', o.implemento, 'observacao', o.observacao,
    'hor_inicial', o.hor_inicial, 'hor_final', case when o.hor_inicial is not null then coalesce(p -> 'hor_final', case when o.por_dia then to_jsonb(o.hor_inicial) else 'null' end) end, 'data_final', p -> 'data_final', 'horas', p -> 'horas', 'diesel_gasto', p -> 'diesel_gasto', 'abastecido', p -> 'abastecido', 'tanque', p -> 'tanque', 'diesel_preco', p -> 'diesel_preco',
    'produtos', case when jsonb_typeof(p -> 'produtos') = 'array' then p -> 'produtos' else (select coalesce(jsonb_agg(jsonb_build_object('item', x.item, 'quantidade', x.quantidade)), '[]') from public.ordens_produtos x where x.ordem = p_id) end), true);
  -- nunca começou: sai da lista do operador
  delete from public.servicos where ordem = p_id and empresa = v_empresa and status <> 'feito' and inicio_em is null;
  for s in update public.servicos set status = 'feito', fim_em = now(), mudou_em = now() where ordem = p_id and empresa = v_empresa and status <> 'feito' returning id loop
    delete from public.servicos_posicao where servico = s.id;
  end loop;
  return o.numero;
end $function$;

CREATE OR REPLACE FUNCTION public.ordem_minha(p_id uuid, p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u public.perfis; f uuid; v_em timestamptz; v_dia date; v_oque text := nullif(left(btrim(coalesce(p ->> 'oque', '')), 60), ''); v_tipo text; v_numero text; v_feito boolean := coalesce((p ->> 'feito')::boolean, false); v_kind text := coalesce(p ->> 'kind', 'outro'); v_geo jsonb; v_serv uuid := coalesce((p ->> 'servico')::uuid, gen_random_uuid()); v_maq boolean := coalesce((p ->> 'maquina_no_talhao')::boolean, false); o public.ordens;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or not public.trabalha(u.funcao, u.opera) or not public.plugin_ativo('ordens') or not public.plugin_ativo('servico') or not public.minha_lista() then raise exception 'OS_ACESSO'; end if;
  select * into o from public.ordens where id = p_id;
  if found then if o.empresa <> u.empresa then raise exception 'OS_ACESSO'; end if; return o.numero; end if;
  if v_oque is null then raise exception 'LISTA_OQUE'; end if;
  v_em := least(now(), greatest(coalesce((p ->> 'em')::timestamptz, now()), now() - interval '10 days'));
  v_dia := coalesce((p ->> 'dia')::date, (v_em at time zone 'America/Sao_Paulo')::date);
  if v_dia > (v_em at time zone 'America/Sao_Paulo')::date or v_dia < (v_em at time zone 'America/Sao_Paulo')::date - 1 then raise exception 'OS_DATA'; end if;
  if (select count(*) from public.ordens where por = u.id and criado_em > now() - interval '1 day') >= 60 then raise exception 'SERVICO_LIMITE'; end if;
  f := public.funcionario_de(u.id);
  v_tipo := coalesce(nullif(left(btrim(coalesce(p ->> 'tipo', '')), 40), ''), 'Outro serviço');
  perform set_config('app.lista', '1', true); perform set_config('app.programa', '1', true);
  v_numero := public.ordem_salvar(p_id, jsonb_build_object('campo', case when p ->> 'local' is not null then 'local' else p ->> 'campo' end, 'local', p ->> 'local', 'safra', coalesce(p ->> 'safra', ''), 'tipo', v_tipo, 'data', v_dia, 'etapa', 'aberta', 'por_dia', true, 'funcionario', f, 'equipe', '[]'::jsonb, 'bracal', case when not v_maq then true end, 'prioridade', null, 'observacao', case when v_tipo = 'Outro serviço' then v_oque else '' end, 'produtos', '[]'::jsonb), false);
  perform set_config('app.lista', '', true); perform set_config('app.programa', '', true);
  update public.ordens set aberta_por_operador = true, enviada_em = now(), falta_produto = case when v_tipo in ('Pulverização', 'Dessecação', 'Aplicação com drone') then true end where id = p_id;
  if v_maq then
    select data -> 'geometry' into v_geo from public.maps_items where empresa = u.empresa and kind = 'fields' and id = p ->> 'campo' and not deleted;
    if v_geo is null then raise exception 'SERVICO_TALHAO'; end if;
  end if;
  insert into public.servicos (id, empresa, campo, safra, tipo, largura, contorno, dia, operador, ordem, nome, bracal, local, avisado_em)
    values (v_serv, u.empresa, case when p ->> 'local' is not null then 'local' else p ->> 'campo' end, coalesce(nullif(p ->> 'safra', ''), '-'), case when v_maq then v_kind else 'outro' end, least(60, greatest(0.5, coalesce((p ->> 'largura')::numeric, 3))), v_geo, v_dia, u.id, p_id, v_oque, case when not v_maq then true end, (select local from public.ordens where id = p_id), now());
  if v_feito then
    update public.servicos set status = 'parado', feito = 100, inicio_em = v_em, pediu = u.nome where id = v_serv;
    update public.servicos set terminou_em = least(now(), (v_dia + time '18:00') at time zone 'America/Sao_Paulo') where id = v_serv and v_dia < (now() at time zone 'America/Sao_Paulo')::date;
  end if;
  perform public.avisar_editor(u.empresa, case when v_feito then 'Serviço para conferir' else 'O operador abriu uma OS' end, format('%s abriu a OS %s: %s, %s%s.', u.nome, v_numero, v_oque, public.onde(u.empresa, coalesce(p ->> 'campo', 'local'), p ->> 'local'), case when v_feito then ', já feito' else '' end), u.nome);
  return v_numero;
end $function$;

CREATE OR REPLACE FUNCTION public.ordem_passar(p_id uuid, p_dia date, p_motivo text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); o public.ordens; v_motivo text := nullif(left(btrim(coalesce(p_motivo, '')), 120), ''); v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if v_empresa is null or not public.mexe_nas_ordens() then raise exception 'OS_ACESSO'; end if;
  select * into o from public.ordens where id = p_id and empresa = v_empresa for update;
  if not found then raise exception 'OS_SUMIU'; end if;
  if not o.aberta then raise exception 'OS_FECHADA'; end if;
  if p_dia is null or p_dia < v_hoje or p_dia > v_hoje + 60 then raise exception 'OS_DATA'; end if;
  if p_dia = o.data then return o.numero; end if;
  update public.ordens set data = p_dia, mudancas = coalesce(mudancas, '[]') || jsonb_build_array(jsonb_build_object('de', o.data, 'para', p_dia, 'motivo', v_motivo, 'por', (select nome from public.perfis where id = auth.uid()), 'em', now())) where id = p_id;
  update public.servicos set dia = p_dia, terminou_em = null, terminou_por = null, mudou_em = now() where ordem = p_id and empresa = v_empresa and status <> 'feito' and not coalesce(bracal, false);
  update public.servicos set dia = p_dia, status = case when feito >= 100 then 'programado' else status end, feito = 0, inicio_em = null, pediu = null, mudou_em = now() where ordem = p_id and empresa = v_empresa and status <> 'feito' and bracal;
  perform public.solo_audita('acesso', format('Passou a OS %s, %s, de %s para %s%s', o.numero, o.tipo, to_char(o.data, 'DD/MM'), to_char(p_dia, 'DD/MM'), coalesce(': ' || v_motivo, '')));
  return o.numero;
end $function$;

CREATE OR REPLACE FUNCTION public.ordem_produtos_usados(p_id uuid, p_produtos jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.ordens; u public.perfis;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or not public.minha_lista() or not public.ve_as_ordens() then raise exception 'OS_ACESSO'; end if;
  select * into o from public.ordens where id = p_id and empresa = u.empresa for update;
  if not found then raise exception 'OS_SUMIU'; end if;
  if not o.aberta or not coalesce(o.por_dia, false) then return; end if;
  if not public.mexe_nas_ordens() and not exists (select 1 from public.servicos where ordem = p_id and (operador = u.id or operador is null or equipe @> jsonb_build_array(jsonb_build_object('id', u.id)))) then raise exception 'OS_ACESSO'; end if;
  if jsonb_typeof(p_produtos) <> 'array' or jsonb_array_length(p_produtos) not between 1 and 20 then raise exception 'ESTOQUE_VALOR'; end if;
  perform set_config('app.lista', '1', true); perform set_config('app.programa', '1', true);
  perform public.ordem_salvar(p_id, jsonb_build_object('etapa', 'aberta', 'campo', o.campo, 'local', o.local, 'tipo', o.tipo, 'data', o.data, 'area', o.area, 'funcionario', o.funcionario, 'maquina', o.maquina, 'implemento', o.implemento, 'observacao', o.observacao, 'hor_inicial', o.hor_inicial, 'produtos', p_produtos), true);
  perform set_config('app.lista', '', true); perform set_config('app.programa', '', true);
  update public.ordens set falta_produto = null where id = p_id;
end $function$;

CREATE OR REPLACE FUNCTION public.ordem_programar(p_id uuid, p jsonb, p_editar boolean, p_servico jsonb, p_enviar boolean DEFAULT true)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_numero text; v_status text;
begin
  perform set_config('app.programa', '1', true);
  v_numero := public.ordem_salvar(p_id, p, p_editar);
  perform set_config('app.programa', '', true);
  select status into v_status from public.servicos where ordem = p_id and empresa = public.minha_empresa();
  -- depois de começar, o que está no celular não muda
  if v_status is null or (p_editar and v_status = 'programado') then
    update public.ordens set missao = p_servico - 'id', enviada_em = null where id = p_id and empresa = public.minha_empresa();
    delete from public.servicos where ordem = p_id and empresa = public.minha_empresa();
    if p_enviar then perform public.ordem_mandar(p_id, (p_servico ->> 'id')::uuid); end if;
  elsif p_editar and v_status in ('andando', 'parado') and p_servico ? 'operador' then
    -- já começou: troca de operador, largura, recado e dia. A pintura feita continua
    if p_servico ->> 'operador' is not null and not exists (select 1 from public.perfis where id = (p_servico ->> 'operador')::uuid and empresa = public.minha_empresa() and ativo and public.trabalha(funcao, opera)) then raise exception 'SERVICO_OPERADOR'; end if;
    update public.ordens set missao = coalesce(missao, '{}') || (p_servico - 'id' - 'feito') where id = p_id and empresa = public.minha_empresa();
    update public.servicos s set operador = (p_servico ->> 'operador')::uuid, largura = coalesce((p_servico ->> 'largura')::numeric, s.largura), recado = nullif(left(btrim(coalesce(p_servico ->> 'recado', '')), 300), ''),
        feito = coalesce(least(100, greatest(0, (p_servico ->> 'feito')::int)), s.feito), prioridade = (p ->> 'prioridade')::smallint, dia = (p ->> 'data')::date, mudou_em = now(), avisado_em = case when s.operador is distinct from (p_servico ->> 'operador')::uuid then null else s.avisado_em end
      where s.ordem = p_id and s.empresa = public.minha_empresa() and s.status in ('andando', 'parado') and not coalesce(s.bracal, false);
    delete from public.servicos_posicao x using public.servicos s where x.servico = s.id and s.ordem = p_id and x.por <> s.operador and s.operador is not null;
    update public.servicos s set status = 'parado' where s.ordem = p_id and s.empresa = public.minha_empresa() and s.status = 'andando' and not coalesce(s.bracal, false) and not exists (select 1 from public.servicos_posicao x where x.servico = s.id);
  end if;
  if p_servico ->> 'operador' is not null then
    update public.ordens_funcionarios set usuario = (p_servico ->> 'operador')::uuid where id = (p ->> 'funcionario')::uuid and empresa = public.minha_empresa() and usuario is distinct from (p_servico ->> 'operador')::uuid;
  end if;
  return v_numero;
end $function$;

CREATE OR REPLACE FUNCTION public.ordem_salvar(p_id uuid, p jsonb, p_editar boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa text := public.minha_empresa(); v_nome text; o public.ordens; f public.ordens_funcionarios; m public.ordens_equipamentos; i public.ordens_equipamentos;
  v_talhao text; v_existe boolean; v_horas numeric; v_valor numeric := 0; v_litros numeric; v_preco numeric; x jsonb; v_q numeric; a public.ordens; v_antes jsonb; v_esperado numeric; v_mudou boolean; v_etapa text; v_final date; v_local text; v_equipe jsonb; v_dia boolean;
begin
  -- na Lista de serviços o operador abre a própria ordem, por ordem_minha
  if v_empresa is null or not (public.mexe_nas_ordens() or coalesce(current_setting('app.lista', true), '') = '1') then raise exception 'OS_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('os:' || v_empresa));
  select * into o from public.ordens where id = p_id;
  v_existe := found;
  if v_existe and o.empresa <> v_empresa then raise exception 'OS_ACESSO'; end if;
  -- a mesma ordem de novo, porque a resposta se perdeu no caminho
  if v_existe and not p_editar then return o.numero; end if;
  if p_editar and not v_existe then raise exception 'OS_SUMIU'; end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  -- por dia: sem hora nenhuma, e dá para deixar para quem puder
  v_dia := coalesce((p ->> 'por_dia')::boolean, o.por_dia, false);
  -- aberta: só o começo. fechada: com data e horímetro finais. Sem etapa é a ordem com horários, das versões até a 1.34
  v_etapa := case when p ->> 'etapa' in ('aberta', 'fechada') then p ->> 'etapa' when v_existe and o.aberta then 'aberta' when v_existe and o.horas is not null then 'fechada' end;
  if v_etapa = 'aberta' then p := p || jsonb_build_object('hor_final', p -> 'hor_inicial', 'diesel_gasto', null, 'abastecido', null, 'tanque', null, 'diesel_preco', null); end if;
  if v_etapa is not null then p := p || '{"inicio": "00:00", "fim": "00:00"}'; end if;
  -- o serviço braçal também pode ser fora dos talhões: o silo, a sede, o curral
  v_local := case when p ->> 'campo' = 'local' then coalesce(nullif(left(btrim(coalesce(p ->> 'local', '')), 60), ''), o.local) end;
  v_talhao := coalesce(v_local, public.solo_talhao(v_empresa, p ->> 'campo'));
  if v_talhao is null then raise exception 'SOLO_TALHAO'; end if;
  -- com a pintura programada, a ordem pode ser de um dia que ainda vem
  if (p ->> 'data')::date > current_date + (case when v_etapa = 'aberta' or current_setting('app.programa', true) = '1' then 60 else 1 end) then raise exception 'OS_DATA'; end if;
  if v_etapa = 'fechada' then
    v_final := coalesce((p ->> 'data_final')::date, o.data_final);
    if v_final is null or v_final < (p ->> 'data')::date or v_final > current_date + 1 then raise exception 'OS_FINAL'; end if;
    v_horas := coalesce((p ->> 'hor_final')::numeric - (p ->> 'hor_inicial')::numeric, (p ->> 'horas')::numeric, o.horas);
    if v_dia and v_horas is null then v_horas := null; elsif v_horas is null or v_horas < 0 or v_horas > 5000 then raise exception 'OS_HORAS'; end if;
  end if;
  select * into f from public.ordens_funcionarios where id = (p ->> 'funcionario')::uuid and empresa = v_empresa;
  if not found and not (v_dia and p ->> 'funcionario' is null) then raise exception 'OS_CADASTRO'; end if;
  if p ? 'equipe' then
    if jsonb_typeof(p -> 'equipe') <> 'array' or jsonb_array_length(p -> 'equipe') > 20 then raise exception 'OS_CADASTRO'; end if;
    select nullif(coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'nome', w.nome) order by w.nome), '[]'), '[]') into v_equipe from public.ordens_funcionarios w where w.empresa = v_empresa and w.id is distinct from f.id and (p -> 'equipe') ? w.id::text;
    if coalesce(jsonb_array_length(v_equipe), 0) <> (select count(distinct e) from jsonb_array_elements_text(p -> 'equipe') e where e is distinct from f.id::text) then raise exception 'OS_CADASTRO'; end if;
  else v_equipe := o.equipe; end if;
  if p ->> 'maquina' is not null then
    select * into m from public.ordens_equipamentos where id = (p ->> 'maquina')::uuid and empresa = v_empresa and classe = 'maquina';
    if not found then raise exception 'OS_CADASTRO'; end if;
  end if;
  if p ->> 'implemento' is not null then
    select * into i from public.ordens_equipamentos where id = (p ->> 'implemento')::uuid and empresa = v_empresa and classe = 'implemento';
    if not found then raise exception 'OS_CADASTRO'; end if;
  end if;
  if jsonb_typeof(coalesce(p -> 'produtos', '[]')) <> 'array' or jsonb_array_length(coalesce(p -> 'produtos', '[]')) > 40 then raise exception 'ESTOQUE_VALOR'; end if;
  if not v_dia and p ->> 'tipo' in ('Pulverização', 'Dessecação', 'Aplicação com drone') and jsonb_array_length(coalesce(p -> 'produtos', '[]')) = 0 then raise exception 'OS_PRODUTO'; end if;
  if p ->> 'tanque' is not null and not exists (select 1 from public.estoque_itens where id = (p ->> 'tanque')::uuid and empresa = v_empresa and categoria = 'Combustível' and unidade = 'L') then raise exception 'OS_CADASTRO'; end if;

  if v_existe then
    a := o;
    v_antes := public.ordem_resumo(p_id);
    perform public.estoque_devolve(p_id);
    delete from public.ordens_produtos where ordem = p_id;
    delete from public.ordens_custos where ordem = p_id;
  else
    insert into public.ordens (id, empresa, numero, campo, safra, tipo, data, inicio, fim, funcionario, funcionario_nome, por, por_nome)
    values (p_id, v_empresa, public.ordem_numero(v_empresa), p ->> 'campo', p ->> 'safra', p ->> 'tipo', (p ->> 'data')::date, (p ->> 'inicio')::time, (p ->> 'fim')::time, f.id, coalesce(f.nome, ''), auth.uid(), v_nome);
  end if;
  update public.ordens set campo = p ->> 'campo', tipo = p ->> 'tipo', data = (p ->> 'data')::date, inicio = (p ->> 'inicio')::time, fim = (p ->> 'fim')::time, area = (p ->> 'area')::numeric,
    por_dia = nullif(v_dia, false), falta_produto = case when v_dia and v_etapa = 'aberta' and jsonb_array_length(coalesce(p -> 'produtos', '[]')) = 0 then falta_produto end, funcionario = f.id, funcionario_nome = coalesce(f.nome, ''), maquina = m.id, maquina_nome = coalesce(m.nome, ''), implemento = i.id, implemento_nome = coalesce(i.nome, ''),
    hor_inicial = (p ->> 'hor_inicial')::numeric, hor_final = (p ->> 'hor_final')::numeric, diesel_gasto = (p ->> 'diesel_gasto')::numeric, abastecido = (p ->> 'abastecido')::numeric,
    tanque = (p ->> 'tanque')::uuid, diesel_preco = (p ->> 'diesel_preco')::numeric, observacao = coalesce(p ->> 'observacao', ''), aberta = v_etapa is not distinct from 'aberta', local = v_local, equipe = v_equipe, bracal = case when p ? 'bracal' then (p ->> 'bracal')::boolean else bracal end, prioridade = case when p ? 'prioridade' then (p ->> 'prioridade')::smallint else prioridade end, data_final = v_final, horas = case when v_etapa = 'fechada' then v_horas end, alterado_em = case when v_existe then now() end
  where id = p_id returning * into o;

  for x in select * from jsonb_array_elements(coalesce(p -> 'produtos', '[]')) loop
    v_q := round((x ->> 'quantidade')::numeric, 3);
    if v_q is null or v_q <= 0 then raise exception 'ESTOQUE_VALOR'; end if;
    v_valor := v_valor + public.estoque_tira(v_empresa, (x ->> 'item')::uuid, v_q, p_id, o.data, v_nome);
    insert into public.ordens_produtos (ordem, item, nome, unidade, quantidade) select p_id, id, nome, unidade, v_q from public.estoque_itens where id = (x ->> 'item')::uuid;
  end loop;
  if o.tanque is not null and o.abastecido > 0 then perform public.estoque_tira(v_empresa, o.tanque, o.abastecido, p_id, o.data, v_nome); end if;
  if v_existe then perform public.ordem_horimetro(a.maquina, a.hor_inicial, a.hor_final); end if;
  if m.id is not null and o.hor_final > coalesce(m.horimetro, 0) then
    perform set_config('app.ordem', '1', true);
    update public.ordens_equipamentos set horimetro = o.hor_final where id = m.id;
    perform set_config('app.ordem', '', true);
  end if;

  -- fim antes do começo é virada de noite
  if v_etapa is null then
    v_horas := extract(epoch from o.fim - o.inicio) / 3600;
    if v_horas < 0 then v_horas := v_horas + 24; end if;
  end if;
  v_horas := coalesce(v_horas, 0);
  v_litros := coalesce(o.diesel_gasto, o.abastecido, 0);
  v_preco := coalesce((select nullif(custo, 0) from public.estoque_itens where id = o.tanque), o.diesel_preco);
  insert into public.ordens_custos (ordem, empresa, horas, mao_obra, diesel, produtos)
  values (p_id, v_empresa, v_horas, public.custo_da_equipe(v_horas, f.id, v_equipe), case when v_litros = 0 then 0 else round(v_litros * v_preco, 2) end, round(v_valor, 2));
  if v_dia then perform public.diaria_ordem(p_id); end if;
  perform public.audita_ordem(case when v_existe then 'alterou' else 'criou' end, 'OS ' || o.numero || ', ' || o.tipo || ' ' || public.onde(v_empresa, o.campo, o.local) || ', em ' || to_char(o.data, 'DD/MM/YYYY'), v_antes, public.ordem_resumo(p_id));

  -- litros abaixo do que o consumo da máquina dá, ou abaixo do que já constava
  v_esperado := case when m.id is not null and m.tipo <> 'Drone' then m.consumo * (o.hor_final - o.hor_inicial) end;
  v_mudou := not v_existe or (o.abastecido, o.diesel_gasto, o.hor_inicial, o.hor_final, o.maquina) is distinct from (a.abastecido, a.diesel_gasto, a.hor_inicial, a.hor_final, a.maquina);
  if v_mudou and o.abastecido < v_esperado - 0.5 then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, abastecido %s L, abaixo do calculado de %s L', o.numero, public.os_num(o.abastecido), public.os_num(v_esperado))); end if;
  if v_mudou and o.diesel_gasto < v_esperado - 0.5 then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, diesel gasto %s L, abaixo do calculado de %s L', o.numero, public.os_num(o.diesel_gasto), public.os_num(v_esperado))); end if;
  if coalesce(o.abastecido, 0) < coalesce(a.abastecido, 0) then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, litros abastecidos baixaram de %s para %s', o.numero, public.os_num(a.abastecido), public.os_num(coalesce(o.abastecido, 0)))); end if;
  if coalesce(o.diesel_gasto, 0) < coalesce(a.diesel_gasto, 0) then perform public.audita_ordem('sinalizado', format('Sinalizado: OS %s, diesel gasto baixou de %s para %s L', o.numero, public.os_num(a.diesel_gasto), public.os_num(coalesce(o.diesel_gasto, 0)))); end if;
  return o.numero;
end $function$;

CREATE OR REPLACE FUNCTION public.ordens_enviar(p_ids uuid[])
 RETURNS uuid[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if public.minha_empresa() is null or not public.mexe_nas_ordens() then raise exception 'OS_ACESSO'; end if;
  if coalesce(array_length(p_ids, 1), 0) not between 1 and 200 then raise exception 'OS_SUMIU'; end if;
  perform public.ordem_mandar(o.id, gen_random_uuid()) from (select id from public.ordens where id = any(p_ids) and empresa = public.minha_empresa() order by data, prioridade nulls last, criado_em) o;
  return (select coalesce(array_agg(id), '{}') from public.servicos where ordem = any(p_ids) and empresa = public.minha_empresa() and avisado_em is null and status = 'programado');
end $function$;

CREATE OR REPLACE FUNCTION public.pecuaria_equipe_registro()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_nome text;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select nome into v_nome from public.perfis where id = coalesce(new.usuario, old.usuario) and empresa = public.minha_empresa() and (tg_op = 'DELETE' or public.trabalha(funcao, opera));
  if v_nome is null and tg_op = 'INSERT' then raise exception 'PEC_ACESSO'; end if;
  if v_nome is not null then perform public.solo_audita('acesso', format('Pecuária %s para %s', case tg_op when 'INSERT' then 'liberada' else 'fechada' end, v_nome)); end if;
  return coalesce(new, old);
end $function$;

CREATE OR REPLACE FUNCTION public.pecuaria_lanca()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.plugin_ativo('pecuaria') and (public.pode_editar() or (public.meu_papel() is not null and exists (select 1 from public.pecuaria_equipe e join public.perfis p on p.id = e.usuario where e.usuario = (select auth.uid()) and e.empresa = public.minha_empresa() and public.trabalha(p.funcao, p.opera))))
$function$;

CREATE OR REPLACE FUNCTION public.perfis_limite()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_grupo text[] := case when new.funcao in ('OPERADOR', 'TECNICO') then array['OPERADOR', 'TECNICO'] else array[new.funcao] end;
  v_max int := case when new.funcao in ('ADM', 'DIRETOR') then 2 when new.funcao in ('EDITOR', 'VISITANTE') then 4 when new.funcao in ('OPERADOR', 'TECNICO') then 80 end;
begin
  if v_max is not null and new.excluir_em is null and new.empresa <> 'syncronag' and (new.vence_em is null or new.vence_em > now())
    and (tg_op = 'INSERT' or not old.funcao = any (v_grupo) or old.excluir_em is not null) then
    perform pg_advisory_xact_lock(hashtext('limite:' || new.empresa));
    if (select count(*) from public.perfis p where p.empresa = new.empresa and p.funcao = any (v_grupo) and p.excluir_em is null and (p.vence_em is null or p.vence_em > now()) and p.id <> new.id) >= v_max then
      raise exception 'LIMITE_%', v_grupo[1];
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.pintura_corrigir(p_servico uuid, p_folhas jsonb, p_feito integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos; u public.perfis; x jsonb;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or not (coalesce(public.pode_editar(), false) or public.mexe_nas_ordens()) then raise exception 'SERVICO_ACESSO'; end if;
  select * into s from public.servicos where id = p_servico and empresa = u.empresa for update;
  if not found then raise exception 'SERVICO_ACESSO'; end if;
  if s.status = 'andando' then raise exception 'SERVICO_ANDANDO'; end if;
  for x in select * from jsonb_array_elements(p_folhas) loop
    if coalesce(x ->> 'pintura', '') !~ '^L[|]' then raise exception 'SERVICO_ESTADO'; end if;
    insert into public.pinturas_originais (servico, por, empresa, pintura, feito, quem) select servico, por, empresa, pintura, s.feito, u.nome from public.servicos_pintura where servico = p_servico and por = (x ->> 'por')::uuid on conflict do nothing;
    update public.pinturas_originais set fora = coalesce(x -> 'fora', '[]') where servico = p_servico and por = (x ->> 'por')::uuid;
    update public.servicos_pintura set pintura = x ->> 'pintura', mudou_em = now() where servico = p_servico and por = (x ->> 'por')::uuid;
  end loop;
  update public.servicos set feito = least(100, greatest(0, p_feito)), mudou_em = now() where id = p_servico;
  perform public.solo_audita('acesso', format('Apagou um risco da pintura de %s, %s: de %s%% para %s%%', coalesce(s.nome, public.servico_nome(s.tipo)), lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído')), s.feito, p_feito));
end $function$;

CREATE OR REPLACE FUNCTION public.pintura_original(p_servico uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u public.perfis; v int;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or not (coalesce(public.pode_editar(), false) or public.mexe_nas_ordens()) then raise exception 'SERVICO_ACESSO'; end if;
  update public.servicos_pintura p set pintura = o.pintura, mudou_em = now() from public.pinturas_originais o where o.servico = p_servico and o.empresa = u.empresa and p.servico = o.servico and p.por = o.por;
  if not found then return; end if;
  select max(feito) into v from public.pinturas_originais where servico = p_servico;
  update public.servicos set feito = coalesce(v, feito), mudou_em = now() where id = p_servico and empresa = u.empresa;
  delete from public.pinturas_originais where servico = p_servico and empresa = u.empresa;
  perform public.solo_audita('acesso', 'Voltou a pintura original de um serviço');
end $function$;

CREATE OR REPLACE FUNCTION public.relatorio_emitir(p_ids uuid[], p_filtros text, p_custos boolean)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); v_letras text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; v_codigo text; c record; r public.relatorios; v_nome text; b bytea;
begin
  if v_empresa is null or not public.cuida_das_ordens() then raise exception 'OS_ACESSO'; end if;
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

CREATE OR REPLACE FUNCTION public.rotina_salvar(p_id uuid, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_nome text := nullif(left(btrim(coalesce(p ->> 'nome', '')), 60), ''); v_pessoas jsonb; v_dias int[];
begin
  if public.minha_empresa() is null or not public.mexe_nas_ordens() then raise exception 'OS_ACESSO'; end if;
  if v_nome is null then raise exception 'LISTA_OQUE'; end if;
  select array_agg(distinct d::int) into v_dias from jsonb_array_elements_text(coalesce(p -> 'dias', '[0,1,2,3,4,5,6]')) d where d::int between 0 and 6;
  if v_dias is null then raise exception 'LISTA_DIAS'; end if;
  select jsonb_agg(jsonb_build_object('id', u.id, 'nome', u.nome) order by u.nome) into v_pessoas from public.perfis u where u.empresa = public.minha_empresa() and (p -> 'pessoas') ? u.id::text;
  insert into public.rotinas (id, empresa, nome, campo, local, dias, pessoas, prioridade, por_nome) values (p_id, public.minha_empresa(), v_nome, p ->> 'campo', nullif(left(btrim(coalesce(p ->> 'local', '')), 60), ''), v_dias, v_pessoas, (p ->> 'prioridade')::smallint, (select nome from public.perfis where id = auth.uid()))
    on conflict (id) do update set nome = excluded.nome, campo = excluded.campo, local = excluded.local, dias = excluded.dias, pessoas = excluded.pessoas, prioridade = excluded.prioridade, ativa = coalesce((p ->> 'ativa')::boolean, true), ate = case when (p ->> 'ativa')::boolean is false then (now() at time zone 'America/Sao_Paulo')::date end where public.rotinas.empresa = public.minha_empresa();
  perform public.audita_ordem('alterou', format('Rotina %s%s', v_nome, case when (p ->> 'ativa')::boolean is false then ', encerrada' else '' end));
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
      where p.empresa = s.empresa and p.ativo and p.excluir_em is null and public.trabalha(p.funcao, p.opera) and (s.operador is null or p.id = s.operador)));
end $function$;

CREATE OR REPLACE FUNCTION public.servico_encerrar(p_id uuid, p_feito boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos;
begin
  if not (coalesce(public.pode_editar(), false) or (coalesce(public.meu_papel() = 'ADM', false) and public.minha_lista())) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  update public.servicos set status = case when p_feito then 'feito' when inicio_em is null then 'programado' else 'parado' end, fim_em = case when p_feito then now() end, mudou_em = now()
    where id = p_id and empresa = public.minha_empresa() returning * into s;
  if not found then return; end if;
  if p_feito then delete from public.servicos_posicao where servico = p_id; end if;
  perform public.solo_audita('acesso', format('%s o serviço %s, %s', case when p_feito then 'Encerrou' else 'Reabriu' end, coalesce(s.nome, public.servico_nome(s.tipo)), coalesce(s.local, lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído')))));
end $function$;

CREATE OR REPLACE FUNCTION public.servico_excluir(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos;
begin
  if not (coalesce(public.pode_editar(), false) or (coalesce(public.meu_papel() = 'ADM', false) and public.minha_lista())) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  delete from public.servicos where id = p_id and empresa = public.minha_empresa() returning * into s;
  if found then perform public.solo_audita('acesso', format('Excluiu o serviço %s, %s, com %s%% feito', coalesce(s.nome, public.servico_nome(s.tipo)), coalesce(s.local, lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído'))), s.feito)); end if;
end $function$;

CREATE OR REPLACE FUNCTION public.servico_operadores()
 RETURNS TABLE(id uuid, nome text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id, p.nome from public.perfis p where p.empresa = public.minha_empresa() and p.ativo and p.excluir_em is null and public.trabalha(p.funcao, p.opera)
    and public.meu_papel() in ('ADM', 'EDITOR') and (public.plugin_ativo('servico') or public.plugin_ativo('toneis') or public.plugin_ativo('pecuaria')) order by p.nome
$function$;

CREATE OR REPLACE FUNCTION public.servico_programar(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); v_numero text; v_campo text := p ->> 'campo'; v_geo jsonb; v_bracal boolean := coalesce((p ->> 'bracal')::boolean, false); v_local text; v_equipe jsonb; v_nome text := nullif(left(btrim(coalesce(p ->> 'nome', '')), 60), '');
begin
  if v_empresa is null or not (coalesce(public.pode_editar(), false) or (coalesce(public.meu_papel() = 'ADM', false) and public.minha_lista())) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  if v_bracal and v_campo = 'local' then v_local := nullif(left(btrim(coalesce(p ->> 'local', '')), 60), ''); end if;
  select data -> 'geometry', data ->> 'number' into v_geo, v_numero from public.maps_items where empresa = v_empresa and kind = 'fields' and id = v_campo and not deleted;
  if v_geo is null and v_local is null then raise exception 'SERVICO_TALHAO'; end if;
  if (select count(*) from public.servicos where empresa = v_empresa and status <> 'feito') >= 300 then raise exception 'SERVICO_LIMITE'; end if;
  if exists (select 1 from public.servicos where empresa = v_empresa and campo = v_campo and tipo = p ->> 'tipo' and p ->> 'ordem' is null and status <> 'feito' and id <> (p ->> 'id')::uuid) then raise exception 'SERVICO_REPETIDO|%', v_numero; end if;
  if p ->> 'operador' is not null and not exists (select 1 from public.perfis where id = (p ->> 'operador')::uuid and empresa = v_empresa and ativo and public.trabalha(funcao, opera)) then raise exception 'SERVICO_OPERADOR'; end if;
  if jsonb_typeof(p -> 'equipe') = 'array' and jsonb_array_length(p -> 'equipe') > 0 then
    select jsonb_agg(jsonb_build_object('id', u.id, 'nome', u.nome) order by u.nome) into v_equipe from public.perfis u where u.empresa = v_empresa and u.ativo and public.trabalha(u.funcao, u.opera) and (p -> 'equipe') ? u.id::text;
    if coalesce(jsonb_array_length(v_equipe), 0) <> (select count(distinct e) from jsonb_array_elements_text(p -> 'equipe') e) or jsonb_array_length(v_equipe) > 21 then raise exception 'SERVICO_OPERADOR'; end if;
  end if;
  if p ->> 'ordem' is not null and not exists (select 1 from public.ordens where id = (p ->> 'ordem')::uuid and empresa = v_empresa) then raise exception 'SERVICO_ACESSO'; end if;
  insert into public.servicos (id, empresa, campo, safra, tipo, cultura, largura, contorno, dia, operador, ordem, nome, recado, bracal, prioridade, equipe, local)
    values ((p ->> 'id')::uuid, v_empresa, v_campo, p ->> 'safra', p ->> 'tipo', case when p ->> 'tipo' = 'plantio' then p ->> 'cultura' end, (p ->> 'largura')::numeric, v_geo, coalesce((p ->> 'dia')::date, current_date), (p ->> 'operador')::uuid, (p ->> 'ordem')::uuid, v_nome, nullif(left(btrim(coalesce(p ->> 'recado', '')), 300), ''), nullif(v_bracal, false), (p ->> 'prioridade')::smallint, v_equipe, v_local)
    on conflict (id) do nothing;
  if found then perform public.solo_audita('acesso', format('Programou %s %s', coalesce(v_nome, public.servico_nome(p ->> 'tipo')), public.onde(v_empresa, v_campo, v_local))); end if;
end $function$;

CREATE OR REPLACE FUNCTION public.servicos_avisar(p_ids uuid[])
 RETURNS json
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with s as (update public.servicos set avisado_em = now() where id = any(p_ids) and status = 'programado' and avisado_em is null returning *),
  quem as (select p.id, count(*) n, min(s.dia) de, max(s.dia) ate, min(s.prioridade) p1, (array_agg(s.id order by s.dia))[1] sid,
      min(coalesce(s.local, public.solo_talhao(s.empresa, s.campo)) || ': ' || coalesce(s.nome, public.servico_nome(s.tipo))) texto
    from s join public.perfis p on p.empresa = s.empresa and p.ativo and p.excluir_em is null and public.trabalha(p.funcao, p.opera) and (s.operador is null or p.id = s.operador or s.equipe @> jsonb_build_array(jsonb_build_object('id', p.id))) group by p.id)
  select coalesce(json_agg(json_build_object('id', q.sid, 'titulo', case when q.n > 1 then 'Seu cronograma chegou' when q.p1 = 1 then 'Serviço urgente' else 'Novo serviço' end,
    'texto', case when q.n > 1 then format('%s serviços, de %s a %s', q.n, to_char(q.de, 'DD/MM'), to_char(q.ate, 'DD/MM')) when q.de <= (now() at time zone 'America/Sao_Paulo')::date then q.texto else q.texto || ', para ' || to_char(q.de, 'DD/MM/YYYY') end,
    'aparelhos', (select json_agg(json_build_object('endpoint', a.endereco, 'keys', json_build_object('p256dh', a.chave, 'auth', a.segredo))) from public.aparelhos_aviso a where a.usuario = q.id))), '[]') from quem q where exists (select 1 from public.aparelhos_aviso a where a.usuario = q.id)
$function$;

CREATE OR REPLACE FUNCTION public.servicos_repassar(p_de uuid, p_para uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare de public.perfis; para public.perfis; f uuid; s record; n int := 0;
begin
  select * into de from public.perfis where id = p_de;
  if not found or not (public.meu_papel() = 'SUPORTE' or (public.meu_papel() in ('ADM', 'EDITOR') and de.empresa = public.minha_empresa())) then raise exception 'OS_ACESSO'; end if;
  if p_para is not null then
    select * into para from public.perfis where id = p_para and empresa = de.empresa and ativo and public.trabalha(funcao, opera) and id <> p_de;
    if not found then raise exception 'SERVICO_OPERADOR'; end if;
    f := public.funcionario_de(p_para);
  end if;
  for s in select x.id, x.ordem from public.servicos x where x.operador = p_de and x.empresa = de.empresa and x.status <> 'feito' and x.terminou_em is null loop
    -- na Lista, sem escolher ninguém, fica para quem puder. No cronograma, a ordem precisa de um nome
    if p_para is null and not exists (select 1 from public.ordens where id = s.ordem and por_dia) then continue; end if;
    delete from public.servicos_posicao where servico = s.id and por = p_de;
    update public.servicos set operador = p_para, status = case when status = 'andando' then 'parado' else status end, equipe = (select nullif(coalesce(jsonb_agg(e), '[]'), '[]') from jsonb_array_elements(coalesce(equipe, '[]')) e where e ->> 'id' <> p_de::text), avisado_em = null, mudou_em = now() where id = s.id;
    if p_para is not null then update public.ordens set funcionario = f, funcionario_nome = (select nome from public.ordens_funcionarios where id = f), missao = case when missao is not null then missao || jsonb_build_object('operador', p_para) end where id = s.ordem and aberta;
    else update public.ordens set funcionario = null, funcionario_nome = '' where id = s.ordem and aberta and por_dia; end if;
    n := n + 1;
  end loop;
  if n > 0 then insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) select de.empresa, id, nome, funcao, 'alterou', format('%s serviços de %s passados para %s', n, de.nome, coalesce(para.nome, 'quem puder')) from public.perfis where id = auth.uid(); end if;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.toneis_registro()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if not old.oculto then perform public.solo_audita('excluiu', 'Silo ou tonel ' || old.nome); end if;
    return old;
  end if;
  new.nome := btrim(new.nome); new.mudou_em := now();
  if new.tipo not in ('combustivel', 'beneficiamento') then new.minimo := null; end if;
  if new.origem <> 'manual' then new.liberados := null; end if;
  if new.origem <> 'manual' or new.tipo not in ('leite', 'beneficiamento') then new.entram := null; end if;
  -- só operador desta empresa
  if tg_op = 'INSERT' or new.liberados is distinct from old.liberados then select array_agg(p.id order by p.nome) into new.liberados from public.perfis p where p.id = any(new.liberados) and p.empresa = public.minha_empresa() and public.trabalha(p.funcao, p.opera); end if;
  if tg_op = 'INSERT' or new.entram is distinct from old.entram then select array_agg(p.id order by p.nome) into new.entram from public.perfis p where p.id = any(new.entram) and p.empresa = public.minha_empresa() and public.trabalha(p.funcao, p.opera); end if;
  if tg_op = 'INSERT' then
    new.empresa := public.minha_empresa();
    if (select count(*) from public.toneis where empresa = new.empresa and not oculto) >= 24 and not new.oculto then raise exception 'TONEL_LIMITE'; end if;
    perform public.solo_audita(case when new.oculto then 'excluiu' else 'criou' end, 'Silo ou tonel ' || new.nome);
  elsif new.nome <> old.nome then perform public.solo_audita('alterou', format('Silo ou tonel %s, agora %s', old.nome, new.nome));
  elsif (new.quantidade, new.capacidade, new.tipo, new.origem, new.ref, new.minimo, new.centro) is distinct from (old.quantidade, old.capacidade, old.tipo, old.origem, old.ref, old.minimo, old.centro) then perform public.solo_audita('alterou', 'Silo ou tonel ' || new.nome);
  end if;
  if new.liberados is distinct from (case when tg_op = 'UPDATE' then old.liberados end) then perform public.solo_audita('acesso', format('Saída de %s liberada para %s', new.nome, coalesce((select string_agg(p.nome, ', ' order by p.nome) from public.perfis p where p.id = any(new.liberados)), 'ninguém'))); end if;
  if new.entram is distinct from (case when tg_op = 'UPDATE' then old.entram end) then perform public.solo_audita('acesso', format('Entrada de %s liberada para %s', new.nome, coalesce((select string_agg(p.nome, ', ' order by p.nome) from public.perfis p where p.id = any(new.entram)), 'ninguém'))); end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.tonel_descartar(p_id uuid, p_tonel uuid, p_quilos numeric, p_data date, p_motivo text, p_observacao text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); t public.toneis; u public.perfis; v_office boolean := coalesce(public.pode_editar(), false); v_texto text; v_obs text := left(btrim(coalesce(p_observacao, '')), 120); v_motivo text := left(btrim(coalesce(p_motivo, '')), 60);
begin
  if v_empresa is null or not public.plugin_ativo('toneis') then raise exception 'TONEL_ACESSO'; end if;
  if exists (select 1 from public.tonel_movimentos where id = p_id) then return; end if;
  select * into u from public.perfis where id = auth.uid();
  select * into t from public.toneis where id = p_tonel and empresa = v_empresa for update;
  if not found then raise exception 'TONEL_SUMIU'; end if;
  if not v_office then
    if not coalesce(u.id = any(t.liberados), false) or not public.trabalha(u.funcao, u.opera) then raise exception 'TONEL_ACESSO'; end if;
    p_data := (now() at time zone 'America/Sao_Paulo')::date;
  end if;
  if t.origem <> 'manual' then raise exception 'TONEL_SUMIU'; end if;
  if p_quilos is null or not (p_quilos > 0) then raise exception 'TONEL_VALOR'; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'TONEL_DATA'; end if;
  if v_motivo = '' or (v_motivo = 'Outro' and v_obs = '') then raise exception 'TONEL_MOTIVO'; end if;
  insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, observacao, motivo, por, por_nome) values (p_id, p_tonel, v_empresa, 'saida', round(p_quilos, 1), p_data, v_obs, v_motivo, u.id, u.nome);
  perform public.tonel_custeia(p_tonel);
  v_texto := format('%s %s de %s: %s%s', case when t.tipo = 'leite' then public.os_num(round(p_quilos / 1.03)) else public.os_num(round(p_quilos, 1)) end, case when t.tipo = 'leite' then 'litros' else public.tonel_medida(t.tipo) end, t.nome, lower(v_motivo), case when v_obs <> '' then ', ' || v_obs else '' end);
  perform public.solo_audita('acesso', 'Descarte de ' || v_texto);
  if not v_office then
    perform public.avisar_editor(v_empresa, 'Descarte em ' || t.nome, format('%s descartou %s.', u.nome, v_texto), u.nome);
    perform public.avisar_adm(v_empresa, 'Descarte em ' || t.nome, format('%s descartou %s.', u.nome, v_texto), 'geral', u.nome);
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.tonel_mover(p_id uuid, p_tonel uuid, p_tipo text, p_quilos numeric, p_data date, p_observacao text DEFAULT ''::text, p_colheita uuid DEFAULT NULL::uuid, p_preco numeric DEFAULT NULL::numeric, p_maquina uuid DEFAULT NULL::uuid, p_fornecedor text DEFAULT ''::text, p_nota text DEFAULT ''::text, p_armazem uuid DEFAULT NULL::uuid, p_destino text DEFAULT ''::text, p_curral text DEFAULT NULL::text, p_lote uuid DEFAULT NULL::uuid, p_campo text DEFAULT NULL::text, p_origem text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); t public.toneis; v_nome text; v_frota text := ''; v_destino text := ''; v_cabecas int; v_origem text := '';
begin
  if v_empresa is null or not public.plugin_ativo('toneis') then raise exception 'TONEL_ACESSO'; end if;
  if exists (select 1 from public.tonel_movimentos where id = p_id) then return; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'TONEL_DATA'; end if;
  if p_quilos is null or not (p_quilos > 0) then raise exception 'TONEL_VALOR'; end if;
  select * into t from public.toneis where id = p_tonel and empresa = v_empresa for update;
  -- o operador só mexe no que o Editor liberou, com a data de hoje. Entrada, só de leite e ração, e quem põe o preço é o Editor
  if not coalesce(public.pode_editar(), false) then
    if not found or p_tipo not in ('entrada', 'saida') or not (coalesce(auth.uid() = any(case p_tipo when 'saida' then t.liberados else t.entram end) and (p_tipo = 'saida' or t.tipo in ('leite', 'beneficiamento')), false) or (p_tipo = 'saida' and t.tipo = 'beneficiamento' and p_curral is not null and coalesce(public.pecuaria_lanca(), false))) or p_colheita is not null or not exists (select 1 from public.perfis where id = auth.uid() and public.trabalha(funcao, opera)) then raise exception 'TONEL_ACESSO'; end if;
    p_data := (now() at time zone 'America/Sao_Paulo')::date; p_preco := null; p_fornecedor := ''; p_nota := '';
  end if;
  if t.id is null or t.origem <> 'manual' then raise exception 'TONEL_SUMIU'; end if;
  if p_colheita is not null and not exists (select 1 from public.colheitas where id = p_colheita and empresa = v_empresa) then raise exception 'TONEL_ACESSO'; end if;
  if p_tipo = 'entrada' then
    p_maquina := null; p_curral := null; p_lote := null;
    -- de onde veio: colheita e ração de um talhão, e qualquer um de uma empresa cadastrada. O leite da fazenda entra pela ordenha
    if p_colheita is not null then p_armazem := null; select campo into p_campo from public.colheitas where id = p_colheita; end if;
    if p_campo is not null then
      p_armazem := null;
      if t.tipo not in ('colheita', 'beneficiamento') then raise exception 'TONEL_ORIGEM'; end if;
      select 'Talhão ' || (data ->> 'number') into v_origem from public.maps_items where empresa = v_empresa and kind = 'fields' and id = p_campo and (not deleted or p_colheita is not null);
      if v_origem is null then if p_colheita is null then raise exception 'TONEL_ORIGEM'; end if; v_origem := ''; end if;
    elsif p_armazem is not null then
      select a.nome into v_origem from public.armazens a where a.id = p_armazem and a.empresa = v_empresa and a.ativo;
      if not found then raise exception 'TONEL_ORIGEM'; end if;
      if p_fornecedor = '' then p_fornecedor := v_origem; end if;
    else
      v_origem := left(btrim(coalesce(p_origem, '')), 80);
      -- o aplicativo de antes desta versão não mandava a origem: ele grava, e a tela mostra que faltou
      if p_origem is not null and v_origem = '' then raise exception 'TONEL_ORIGEM'; end if;
    end if;
    if (p_preco is null and (t.tipo = 'combustivel' or (t.tipo = 'beneficiamento' and public.plugin_ativo('pecuaria') and public.pode_editar()))) or p_preco <= 0 then raise exception 'TONEL_PRECO'; end if;
  else
    p_preco := null; p_fornecedor := ''; p_nota := ''; p_campo := null;
    if p_maquina is not null then
      select e.nome || case when e.identificacao <> '' then ' (' || e.identificacao || ')' else '' end into v_frota from public.ordens_equipamentos e where e.id = p_maquina and e.empresa = v_empresa and e.classe = 'maquina' and e.ativo;
      if not found then raise exception 'TONEL_FROTA'; end if;
    -- diesel sempre sai para uma frota. Só o Editor lança perda ou acerto, e diz o que foi
    elsif t.tipo = 'combustivel' and (not coalesce(public.pode_editar(), false) or btrim(coalesce(p_observacao, '')) = '') then raise exception 'TONEL_FROTA'; end if;
    if t.tipo in ('leite', 'colheita') then
      if p_armazem is not null then
        select a.nome into v_destino from public.armazens a where a.id = p_armazem and a.empresa = v_empresa and a.ativo;
        if not found then raise exception 'TONEL_ARMAZEM'; end if;
      elsif not coalesce(public.pode_editar(), false) or btrim(coalesce(p_observacao, '')) = '' then raise exception 'TONEL_ARMAZEM'; end if;
    else p_armazem := null; end if;
    if t.tipo <> 'beneficiamento' or not public.plugin_ativo('pecuaria') then p_curral := null; p_lote := null; end if;
    if p_curral is not null then
      v_destino := public.curral_nome(v_empresa, p_curral);
      if v_destino is null then raise exception 'TONEL_DESTINO'; end if;
      if p_lote is not null then
        select left(l.nome || ', ' || v_destino, 80), l.cabecas into v_destino, v_cabecas from public.lotes l where l.id = p_lote and l.empresa = v_empresa and l.curral = p_curral and l.ativo;
        if not found then raise exception 'TONEL_DESTINO'; end if;
      else select coalesce(sum(l.cabecas), 0) into v_cabecas from public.lotes l where l.empresa = v_empresa and l.curral = p_curral and l.ativo; end if;
    elsif t.tipo = 'beneficiamento' then
      v_destino := left(btrim(regexp_replace(coalesce(nullif(p_destino, '(acerto)'), ''), '\s+', ' ', 'g')), 80);
      if v_destino = '' and (not coalesce(public.pode_editar(), false) or btrim(coalesce(p_observacao, '')) = '') then raise exception 'TONEL_DESTINO'; end if;
      -- "curral" e "Curral" são o mesmo lugar
      v_destino := coalesce((select l.nome from public.lugares_da_fazenda() l where lower(l.nome) = lower(v_destino) limit 1), upper(left(v_destino, 1)) || substr(v_destino, 2));
    end if;
  end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, observacao, acerto, colheita, maquina, maquina_nome, armazem, destino, curral, lote, cabecas, fornecedor, nota, campo, origem, por, por_nome) values (p_id, p_tonel, v_empresa, p_tipo, round(p_quilos, 1), p_data, left(btrim(coalesce(p_observacao, '')), 120), case when p_tipo = 'saida' and p_destino = '(acerto)' and coalesce(public.pode_editar(), false) then true end, p_colheita, p_maquina, left(v_frota, 140), p_armazem, left(v_destino, 80), p_curral, p_lote, v_cabecas, left(btrim(coalesce(p_fornecedor, '')), 80), left(btrim(coalesce(p_nota, '')), 40), p_campo, v_origem, auth.uid(), v_nome);
  if p_preco is not null then insert into public.tonel_custos (movimento, empresa, preco) values (p_id, v_empresa, p_preco); end if;
  perform public.tonel_custeia(p_tonel);
  perform public.solo_audita('acesso', format('%s de %s %s %s %s%s', case p_tipo when 'entrada' then 'Entrada' else 'Saída' end, public.os_num(round(p_quilos, 1)), public.tonel_medida(t.tipo), case p_tipo when 'entrada' then 'em' else 'de' end, t.nome || case when v_origem <> '' then ', vindo de ' || v_origem else '' end, case when p_preco is not null then ', a ' || public.reais(p_preco) when v_frota || v_destino <> '' then ', para ' || v_frota || v_destino else '' end));
end $function$;

CREATE OR REPLACE FUNCTION public.travados()
 RETURNS TABLE(usuario uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select t.usuario from public.tentativas t join public.perfis p on p.id = t.usuario
  where t.espera_ate > now() and ((select public.meu_papel()) = 'SUPORTE' or ((select public.meu_papel()) in ('ADM', 'EDITOR') and p.empresa = (select public.minha_empresa())))
$function$;

CREATE OR REPLACE FUNCTION public.tv_ajustar(p_id uuid, p_nome text, p_ajustes jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not coalesce(public.pode_editar() and public.plugin_ativo('tv'), false) then raise exception 'TV_ACESSO'; end if;
  update public.tvs set nome = coalesce(nullif(btrim(p_nome), ''), 'TV'), ajustes = p_ajustes, mudou_em = now() where id = p_id and empresa = public.minha_empresa();
end $function$;

CREATE OR REPLACE FUNCTION public.tv_desligar(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_nome text;
begin
  if not coalesce(public.pode_editar(), false) then raise exception 'TV_ACESSO'; end if;
  delete from public.tvs where id = p_id and empresa = public.minha_empresa() returning nome into v_nome;
  if found then perform public.solo_audita('acesso', 'TV desligada: ' || v_nome); end if;
end $function$;

CREATE OR REPLACE FUNCTION public.tv_ligar(p_codigo text, p_nome text, p_ajustes jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); v_id uuid;
begin
  if v_empresa is null or not coalesce(public.pode_editar() and public.plugin_ativo('tv'), false) then raise exception 'TV_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('tv:' || v_empresa));
  if (select count(*) from public.tvs where empresa = v_empresa) >= 5 then raise exception 'TV_LIMITE'; end if;
  update public.tvs set empresa = v_empresa, codigo = null, origem = null, nome = coalesce(nullif(btrim(p_nome), ''), 'TV'), ajustes = p_ajustes, mudou_em = now(), ligada_por = (select nome from public.perfis where id = auth.uid())
    where codigo = upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g')) and empresa is null and criada_em > now() - interval '30 minutes' returning id into v_id;
  if v_id is null then raise exception 'TV_CODIGO'; end if;
  perform public.solo_audita('acesso', 'TV ligada: ' || (select nome from public.tvs where id = v_id));
  return v_id;
end $function$;

drop trigger if exists operador_vira_funcionario on public.perfis;
create trigger operador_vira_funcionario after insert or update of funcao, opera on public.perfis for each row execute function public.operador_vira_funcionario();
