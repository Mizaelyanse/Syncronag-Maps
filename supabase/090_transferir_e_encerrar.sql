-- O Escritório encerra qualquer ocorrência, e um serviço passa para outro operador com a pintura e tudo.
begin;

CREATE OR REPLACE FUNCTION public.ocorrencia_fechar(p_id uuid, p_em timestamp with time zone DEFAULT NULL::timestamp with time zone, p_nota text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u public.perfis; x public.ocorrencias; v_em timestamptz; v_chefe boolean;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  select * into x from public.ocorrencias where id = p_id and empresa = u.empresa for update;
  if not found then return 'sumiu'; end if;
  v_chefe := u.papel in ('ADM', 'EDITOR');
  if x.pessoa is distinct from u.id and not v_chefe then raise exception 'SERVICO_OUTRO'; end if;
  -- acidente com pessoa: o Escritório também encerra, porque muitas vezes é quem está vendo. O operador não, e a chefia fica sabendo
  if x.gravidade = 'acidente' and not v_chefe then raise exception 'OCORRENCIA_CHEFIA'; end if;
  if x.fim_em is not null then return 'ok'; end if;
  v_em := greatest(x.inicio_em, least(now(), coalesce(p_em, now())));
  update public.ocorrencias set fim_em = v_em, fim_por = u.nome, mudou_em = now(), notas = case when nullif(btrim(coalesce(p_nota, '')), '') is null then notas else notas || jsonb_build_array(jsonb_build_object('em', now(), 'por', u.nome, 'texto', left(btrim(p_nota), 300))) end,
    -- só a séria espera conferência. Na Lista, vai direto para o histórico
    conferida_em = case when gravidade <> 'seria' or v_chefe or public.minha_lista() then v_em end, conferida_por = case when v_chefe then u.nome end where id = p_id;
  perform public.solo_audita('acesso', format('Resolveu a ocorrência: %s, %s', lower(public.ocorrencia_nome(x.motivo)), coalesce(nullif(x.maquina_nome, ''), 'sem máquina')));
  if x.gravidade = 'acidente' and u.papel = 'EDITOR' then perform public.avisar_adm(x.empresa, 'Acidente encerrado', format('%s encerrou a ocorrência de %s.%s', u.nome, x.pessoa_nome, coalesce(' ' || nullif(left(btrim(coalesce(p_nota, '')), 200), ''), '')), 'geral', u.nome); end if;
  return 'ok';
end $function$;

-- quem já fez parte desta ordem: { de, para, por, em, motivo, feito }
alter table public.ordens add column transferencias jsonb;

create function public.ordem_transferir(p_id uuid, p_para uuid, p_motivo text default '') returns uuid language plpgsql security definer set search_path to '' as $$
declare v_empresa text := public.minha_empresa(); o public.ordens; s public.servicos; n public.perfis; v_func uuid; v_eu text; v_motivo text := nullif(left(btrim(coalesce(p_motivo, '')), 200), ''); v_de text;
begin
  if v_empresa is null or not public.mexe_nas_ordens() then raise exception 'OS_ACESSO'; end if;
  perform pg_advisory_xact_lock(hashtext('os:' || v_empresa));
  select * into o from public.ordens where id = p_id and empresa = v_empresa for update;
  if not found then raise exception 'OS_SUMIU'; end if;
  if not o.aberta then raise exception 'OS_FECHADA'; end if;
  select * into n from public.perfis where id = p_para and empresa = v_empresa and ativo and excluir_em is null and public.trabalha(funcao, opera) and setor is distinct from 'pecuaria';
  if not found then raise exception 'SERVICO_OPERADOR'; end if;
  select * into s from public.servicos where ordem = p_id and empresa = v_empresa and status <> 'feito' for update;
  if s.operador = p_para or s.id is null and o.missao ->> 'operador' = p_para::text then raise exception 'OS_MESMO'; end if;
  select nome into v_eu from public.perfis where id = auth.uid();
  -- o cadastro dele: pelo acesso, pelo nome, ou um novo
  select id into v_func from public.ordens_funcionarios where empresa = v_empresa and usuario = p_para order by ativo desc limit 1;
  if v_func is null then select id into v_func from public.ordens_funcionarios where empresa = v_empresa and lower(btrim(nome)) = lower(btrim(n.nome)) and usuario is null limit 1; end if;
  if v_func is null then insert into public.ordens_funcionarios (empresa, nome, cargo, usuario) values (v_empresa, n.nome, 'Operador', p_para) returning id into v_func;
  else update public.ordens_funcionarios set usuario = p_para, ativo = true where id = v_func and (usuario is distinct from p_para or not ativo); end if;
  v_de := coalesce(nullif(o.funcionario_nome, ''), 'quem puder');
  update public.ordens set funcionario = v_func, funcionario_nome = (select nome from public.ordens_funcionarios where id = v_func),
      equipe = (select nullif(coalesce(jsonb_agg(e), '[]'), '[]') from jsonb_array_elements(coalesce(o.equipe, '[]')) e where e ->> 'id' <> v_func::text),
      missao = case when missao is not null then missao || jsonb_build_object('operador', p_para) end,
      transferencias = coalesce(transferencias, '[]') || jsonb_build_array(jsonb_build_object('de', v_de, 'para', n.nome, 'por', v_eu, 'em', now(), 'motivo', v_motivo, 'feito', s.feito))
    where id = p_id;
  if s.id is not null then
    -- a pintura de quem saiu continua no serviço. O celular antigo que estiver sem sinal ainda entrega o que gravou, e não mexe em mais nada
    -- braçal não tem pintura: volta para a fila de quem recebeu, a não ser que outro da equipe continue nele
    update public.servicos set operador = p_para, feito = case when bracal then 0 else feito end, inicio_em = case when bracal then null else inicio_em end,
        status = case when status = 'programado' then 'programado' when not coalesce(bracal, false) then 'parado' when status = 'andando' and exists (select 1 from jsonb_array_elements(coalesce(s.fazendo, '[]')) e where e ->> 'id' <> coalesce(s.operador::text, '')) then 'andando' else 'programado' end, terminou_em = null, terminou_por = null, pediu = null, avisado_em = null, mudou_em = now(),
        equipe = (select nullif(coalesce(jsonb_agg(e), '[]'), '[]') from jsonb_array_elements(coalesce(s.equipe, '[]')) e where e ->> 'id' not in (p_para::text, coalesce(s.operador::text, ''))),
        fazendo = (select nullif(coalesce(jsonb_agg(e), '[]'), '[]') from jsonb_array_elements(coalesce(s.fazendo, '[]')) e where e ->> 'id' <> coalesce(s.operador::text, ''))
      where id = s.id;
    delete from public.servicos_posicao where servico = s.id and por is not distinct from s.operador;
  end if;
  perform public.audita_ordem('alterou', format('OS %s: transferida de %s para %s%s%s', o.numero, v_de, n.nome, case when s.feito > 0 then format(', com %s%% feito', s.feito) else '' end, coalesce('. Motivo: ' || v_motivo, '')));
  return s.id;
end $$;
revoke all on function public.ordem_transferir(uuid, uuid, text) from public, anon;
grant execute on function public.ordem_transferir(uuid, uuid, text) to authenticated;
-- corrigir as ruas depois de finalizar também muda a porcentagem: a tela dizia uma conta e o relatório, outra
CREATE OR REPLACE FUNCTION public.ruas_corrigir(p_servico uuid, p_marcas jsonb DEFAULT '{}'::jsonb, p_desvios jsonb DEFAULT '{}'::jsonb, p_feito integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u public.perfis; s public.servicos; v_chefe boolean := coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false); v_ruas text;
begin
  select * into u from public.perfis where id = auth.uid(); select * into s from public.servicos where id = p_servico and empresa = public.minha_empresa();
  if s.id is null or u.funcao = 'VISITANTE' or (not v_chefe and s.operador is not null and s.operador <> u.id and not coalesce(s.equipe @> jsonb_build_array(jsonb_build_object('id', u.id)), false)) then raise exception 'SERVICO_ACESSO'; end if;
  if not v_chefe then p_marcas := '{}'; p_feito := null; end if;
  if length(p_marcas::text) > 20000 or length(p_desvios::text) > 4000 then raise exception 'SERVICO_LIMITE'; end if;
  -- nulo desfaz a marca
  insert into public.servicos_ruas as r (servico, empresa, marcas, desvios, por_nome) values (s.id, s.empresa, jsonb_strip_nulls(p_marcas), jsonb_strip_nulls(p_desvios), u.nome) on conflict (servico) do update set marcas = jsonb_strip_nulls(r.marcas || p_marcas), desvios = jsonb_strip_nulls(r.desvios || p_desvios), por_nome = u.nome, mudou_em = now();
  if p_feito between 0 and 100 then update public.servicos set feito = p_feito where id = s.id and not coalesce(bracal, false); end if;
  if v_chefe and p_marcas <> '{}' then select string_agg(k, ', ' order by k::int) into v_ruas from jsonb_object_keys(p_marcas) k; perform public.solo_audita('acesso', left(format('Corrigiu a pintura de %s, %s: ruas %s', coalesce(s.nome, public.servico_nome(s.tipo)), public.onde(s.empresa, s.campo, s.local), v_ruas), 190)); end if;
end $function$;
commit;
