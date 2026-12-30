-- A pintura nunca some. Rodar depois de 059.
-- 1. Cada celular escreve na sua folha: um não troca a pintura do outro, nem uma maior por uma menor.
-- 2. O servidor aceita sempre: serviço excluído, fechado ou passado para outra pessoa.
-- 3. A chave do aparelho entrega mesmo com a pessoa fora da conta ou bloqueada.
begin;

-- `por` é a folha. A de versões antigas tem o próprio código da pessoa
alter table public.servicos_pintura add column if not exists pessoa uuid, add column if not exists nome text check (length(nome) <= 120);
update public.servicos_pintura p set pessoa = p.por, nome = (select nome from public.perfis where id = p.por) where pessoa is null;

-- quem pintou não é assunto do visitante: a pessoa e o nome só o servidor lê
revoke select on public.servicos_pintura from authenticated, anon;
grant select (servico, por, empresa, pintura, mudou_em) on public.servicos_pintura to authenticated;

create table public.servicos_apagados (
  id uuid primary key,
  empresa text not null references public.empresas (codigo) on delete cascade,
  dados jsonb not null,
  pinturas jsonb not null default '[]',
  em timestamptz not null default now()
);
create index servicos_apagados_empresa on public.servicos_apagados (empresa, em);
create table public.entregas (
  chave text primary key check (length(chave) = 64),
  pessoa uuid not null,
  empresa text not null references public.empresas (codigo) on delete cascade,
  nome text not null,
  criada_em timestamptz not null default now(),
  usada_em timestamptz not null default now()
);
create index entregas_pessoa on public.entregas (pessoa, usada_em);
alter table public.servicos_apagados enable row level security;
alter table public.entregas enable row level security;
revoke all on public.servicos_apagados, public.entregas from anon, authenticated;
grant select, insert, update, delete on public.servicos_apagados, public.entregas to service_role;

create function public.servico_vai_para_apagados() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- a empresa inteira sendo excluída leva tudo
  if exists (select 1 from public.empresas where codigo = old.empresa) then
    insert into public.servicos_apagados (id, empresa, dados, pinturas) values (old.id, old.empresa, to_jsonb(old),
      (select coalesce(jsonb_agg(jsonb_build_object('por', p.por, 'pessoa', p.pessoa, 'pintura', p.pintura)), '[]') from public.servicos_pintura p where p.servico = old.id))
      on conflict (id) do update set dados = excluded.dados, pinturas = excluded.pinturas, em = now();
  end if;
  return old;
end $$;
create trigger servico_vai_para_apagados before delete on public.servicos for each row when (old.bracal is not true) execute function public.servico_vai_para_apagados();

/* Guarda a folha. Se o serviço foi apagado, ele volta como encerrado, com o que já tinha e com o que chegou agora. */
create function public.pintura_guardar(p_empresa text, p_pessoa uuid, p_nome text, p_id uuid, p_folha uuid, p_pintura text, p_troca uuid[] default null) returns text language plpgsql security definer set search_path = '' as $$
declare a public.servicos_apagados; s public.servicos; v_volta boolean := false;
begin
  if not exists (select 1 from public.servicos where id = p_id and empresa = p_empresa) then
    select * into a from public.servicos_apagados where id = p_id and empresa = p_empresa for update;
    -- nunca existiu, ou nada foi pintado
    if not found or coalesce(length(p_pintura), 0) < 6 then return 'sumiu'; end if;
    s := jsonb_populate_record(null::public.servicos, a.dados);
    s.ordem := (select id from public.ordens where id = s.ordem);
    s.operador := (select id from public.perfis where id = s.operador);
    s.status := 'feito'; s.inicio_em := coalesce(s.inicio_em, now()); s.fim_em := coalesce(s.fim_em, now()); s.mudou_em := now();
    insert into public.servicos select s.*;
    insert into public.servicos_pintura (servico, por, empresa, pintura, pessoa, nome)
      select p_id, (x ->> 'por')::uuid, p_empresa, x ->> 'pintura', (x ->> 'pessoa')::uuid, (select nome from public.perfis where id = (x ->> 'pessoa')::uuid) from jsonb_array_elements(a.pinturas) x;
    delete from public.servicos_apagados where id = p_id;
    v_volta := true;
    insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo)
      values (p_empresa, (select id from public.perfis where id = p_pessoa), p_nome, coalesce((select funcao from public.perfis where id = p_pessoa), 'OPERADOR'), 'acesso',
        left(format('Chegou a pintura de %s, %s, de um serviço que já não estava na lista', coalesce(s.nome, public.servico_nome(s.tipo)), lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído'))), 200));
  end if;
  insert into public.servicos_pintura as t (servico, por, empresa, pintura, pessoa, nome) values (p_id, coalesce(p_folha, p_pessoa), p_empresa, coalesce(p_pintura, ''), p_pessoa, left(p_nome, 120))
    on conflict (servico, por) do update set pintura = excluded.pintura, mudou_em = now() where t.pessoa = excluded.pessoa and t.pintura is distinct from excluded.pintura;
  -- a folha que o celular escreveu sozinho, com a tela apagada, já está dentro desta
  if p_troca is not null then delete from public.servicos_pintura where servico = p_id and pessoa = p_pessoa and por = any (p_troca) and por is distinct from p_folha; end if;
  return case when v_volta then 'feito' else 'ok' end;
end $$;
revoke all on function public.pintura_guardar(text, uuid, text, uuid, uuid, text, uuid[]), public.servico_vai_para_apagados() from public, anon, authenticated;

drop function public.servico_enviar(uuid, text, integer, text, double precision, double precision);
CREATE OR REPLACE FUNCTION public.servico_enviar(p_id uuid, p_pintura text, p_feito integer, p_estado text, p_lng double precision DEFAULT NULL::double precision, p_lat double precision DEFAULT NULL::double precision, p_folha uuid DEFAULT NULL::uuid, p_troca uuid[] DEFAULT NULL::uuid[])
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.servicos; u public.perfis; v_novo text; v_quem jsonb; v_alheio boolean;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  if p_estado is null or p_estado not in ('andando', 'parado', 'feito') then raise exception 'SERVICO_ESTADO'; end if;
  -- até a 1.30.3 o operador podia terminar: agora só para, e quem encerra é o ADM ou o Editor
  if p_estado = 'feito' then p_estado := 'parado'; end if;
  select * into s from public.servicos where id = p_id and empresa = u.empresa for update;
  -- excluído, ou tirado da lista ao fechar a ordem, enquanto o celular estava sem sinal: a pintura não se perde
  if not found then return public.pintura_guardar(u.empresa, u.id, u.nome, p_id, p_folha, p_pintura, p_troca); end if;
  v_alheio := s.operador is not null and s.operador <> u.id and not coalesce(s.equipe @> jsonb_build_array(jsonb_build_object('id', u.id)), false) and u.papel not in ('ADM', 'EDITOR');
  if v_alheio and s.bracal then raise exception 'SERVICO_OUTRO'; end if;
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
  if p_pintura is not null then perform public.pintura_guardar(u.empresa, u.id, u.nome, p_id, p_folha, p_pintura, p_troca); end if;
  -- passou para outra pessoa com este celular sem sinal: o que foi pintado vale, e o resto do serviço é de quem ficou
  if v_alheio then return case when p_folha is null then 'sumiu' else 'outro' end; end if;
  if p_estado = 'andando' and p_lng is not null and p_lat is not null and s.status <> 'feito' then
    insert into public.servicos_posicao (por, servico, empresa, nome, lng, lat) values (u.id, p_id, u.empresa, u.nome, p_lng, p_lat)
      on conflict (por) do update set servico = excluded.servico, nome = excluded.nome, lng = excluded.lng, lat = excluded.lat, mudou_em = now();
  elsif p_estado <> 'andando' then
    delete from public.servicos_posicao where por = u.id;
  end if;
  if s.status = 'feito' then
    -- fechado antes de a última pintura chegar: a porcentagem acompanha
    update public.servicos set feito = least(100, p_feito) where id = p_id and p_feito > feito;
    return 'feito';
  end if;
  -- quem para não para o serviço do colega que continua no talhão
  v_novo := case when p_estado = 'parado' and exists (select 1 from public.servicos_posicao where servico = p_id and mudou_em > now() - interval '5 minutes') then 'andando' else p_estado end;
  update public.servicos set status = v_novo, feito = case when bracal then least(100, greatest(0, coalesce(p_feito, 0))) else greatest(feito, least(100, greatest(0, coalesce(p_feito, 0)))) end, inicio_em = coalesce(inicio_em, now()), fim_em = case when v_novo = 'feito' then now() end, mudou_em = now() where id = p_id;
  if s.status is distinct from v_novo then
    perform public.solo_audita('acesso', format('%s %s, %s%s', case v_novo when 'andando' then case when s.inicio_em is null then 'Começou' else 'Continuou' end when 'parado' then case when s.bracal and p_feito >= 100 then 'Terminou' else 'Parou' end else 'Terminou' end, coalesce(s.nome, public.servico_nome(s.tipo)), coalesce(s.local, lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído'))), case when v_novo = 'andando' or s.tipo = 'outro' then '' else format(', com %s%% feito', greatest(s.feito, coalesce(p_feito, 0))) end));
  end if;
  return 'ok';
end $function$;
revoke all on function public.servico_enviar(uuid, text, integer, text, double precision, double precision, uuid, uuid[]) from public, anon;
grant execute on function public.servico_enviar(uuid, text, integer, text, double precision, double precision, uuid, uuid[]) to authenticated, service_role;

/* O celular cria a chave, e o servidor guarda só o resumo. Ela serve para uma coisa: entregar pintura. */
create function public.servico_chave(p_chave text) returns void language plpgsql security definer set search_path = '' as $$
declare u public.perfis;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' or length(coalesce(p_chave, '')) not between 40 and 100 then raise exception 'SERVICO_ACESSO'; end if;
  insert into public.entregas (chave, pessoa, empresa, nome) values (encode(sha256(convert_to(p_chave, 'UTF8')), 'hex'), u.id, u.empresa, u.nome)
    on conflict (chave) do update set usada_em = now(), nome = excluded.nome where entregas.pessoa = excluded.pessoa;
  delete from public.entregas where pessoa = u.id and chave not in (select chave from public.entregas where pessoa = u.id order by usada_em desc limit 8);
end $$;
create function public.servico_entregar(p_chave text, p_id uuid, p_folha uuid, p_pintura text, p_estado text, p_feito integer default null, p_lng double precision default null, p_lat double precision default null) returns text language plpgsql security definer set search_path = '' as $$
declare k public.entregas;
begin
  update public.entregas set usada_em = now() where chave = encode(sha256(convert_to(coalesce(p_chave, ''), 'UTF8')), 'hex') returning * into k;
  if not found or p_folha is null or not exists (select 1 from public.empresas where codigo = k.empresa and not excluida) then raise exception 'SERVICO_CHAVE'; end if;
  -- quem ainda tem acesso entrega como sempre, e aparece ao vivo
  perform set_config('request.jwt.claims', jsonb_build_object('sub', k.pessoa, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  if public.minha_empresa() = k.empresa and public.plugin_ativo('servico') and exists (select 1 from public.perfis where id = k.pessoa and funcao <> 'VISITANTE') then
    return public.servico_enviar(p_id, p_pintura, p_feito, p_estado, p_lng, p_lat, p_folha);
  end if;
  -- bloqueado: só o que já tinha pintado
  perform set_config('request.jwt.claims', '{}', true);
  if p_pintura is null then return 'ok'; end if;
  return public.pintura_guardar(k.empresa, k.pessoa, k.nome, p_id, p_folha, p_pintura);
end $$;
revoke all on function public.servico_chave(text), public.servico_entregar(text, uuid, uuid, text, text, integer, double precision, double precision) from public, anon, authenticated;
grant execute on function public.servico_chave(text) to authenticated;
grant execute on function public.servico_entregar(text, uuid, uuid, text, text, integer, double precision, double precision) to anon, authenticated;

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
      update public.servicos_pintura set nome = 'Usuário excluído' where pessoa = p.id;
      delete from public.entregas where pessoa = p.id;
      -- estes guardam só o nome: não mexe se outra pessoa da empresa se chama igual
      if not exists (select 1 from public.perfis x where x.empresa = p.empresa and x.nome = p.nome and x.id <> p.id) then
        update public.estoque_movimentos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.tonel_movimentos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.animais_eventos set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.pecuaria_giros set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
        update public.ordenhas set por_nome = 'Usuário excluído' where empresa = p.empresa and por_nome = p.nome;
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

CREATE OR REPLACE FUNCTION public.rotina_diaria()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e record;
begin
  for e in select codigo from public.empresas where codigo <> 'syncronag' loop
    -- o problema de uma empresa não pode deixar as outras sem cópia
    begin perform public.copiar_mapas(e.codigo, 'diaria'); exception when others then raise warning 'cópia de %: %', e.codigo, sqlerrm; end;
    begin perform public.copiar_gestao(e.codigo); exception when others then raise warning 'cópia da gestão de %: %', e.codigo, sqlerrm; end;
  end loop;
  delete from public.copias where ate < now() - interval '14 days';
  delete from public.copias_gestao where ate < now() - interval '14 days';
  delete from public.maps_lixeira where em < now() - interval '30 days';
  -- celular que descarregou ou sumiu no meio do serviço
  update public.servicos set status = 'parado', mudou_em = now() where status = 'andando' and mudou_em < now() - interval '6 hours';
  delete from public.servicos_posicao where mudou_em < now() - interval '1 hour';
  delete from public.visitas_erros where em < now() - interval '1 day';
  delete from public.erros where ultimo < now() - interval '30 days';
  begin perform public.pecuaria_avisar(); exception when others then raise warning 'avisos da pecuária: %', sqlerrm; end;
  -- telefone e e-mail de quem pediu só servem para devolver o acesso
  delete from public.recuperacoes where coalesce(respondido_em, em) < now() - interval '30 days';
  delete from public.servicos_apagados where em < now() - interval '90 days';
  delete from public.entregas where usada_em < now() - interval '60 days';
end $function$;
commit;
