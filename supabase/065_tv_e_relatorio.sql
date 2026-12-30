-- TV ao vivo com velocidade e foto autorizada, relatório com o caminho e a hora de cada trecho, risco errado apagado e TV pausada com saída.

-- velocidade medida no celular: agora, média andando, metros e minutos andando
alter table public.servicos_posicao add column if not exists velocidade numeric(5,1), add column if not exists media numeric(5,1), add column if not exists metros int, add column if not exists minutos int;
create or replace function public.servico_ritmo(p_id uuid, p_v numeric, p_media numeric, p_metros int, p_minutos int) returns void language sql security definer set search_path to '' as $$
  update public.servicos_posicao set velocidade = least(99, greatest(0, p_v)), media = least(99, greatest(0, p_media)), metros = greatest(0, p_metros), minutos = greatest(0, p_minutos) where por = auth.uid() and servico = p_id
$$;
revoke all on function public.servico_ritmo(uuid, numeric, numeric, int, int) from public, anon;
grant execute on function public.servico_ritmo(uuid, numeric, numeric, int, int) to authenticated;

-- a hora e a precisão de cada trecho ficam separadas da pintura, onde operador e visitante não leem
create table if not exists public.servicos_tempos (servico uuid not null references public.servicos (id) on delete cascade, folha uuid not null, empresa text not null references public.empresas (codigo) on delete cascade, pessoa uuid references public.perfis (id) on delete set null, trechos jsonb not null default '[]' check (jsonb_typeof(trechos) = 'array' and pg_column_size(trechos) < 200000), metros int, minutos int, mudou_em timestamptz not null default now(), primary key (servico, folha));
comment on table public.servicos_tempos is 'Por folha de pintura. trechos: [início, fim, pontos, precisão média, traço] em segundos e metros.';
alter table public.servicos_tempos enable row level security;
revoke all on public.servicos_tempos from anon, authenticated;
grant select on public.servicos_tempos to authenticated;
drop policy if exists "escritorio e chefia" on public.servicos_tempos;
create policy "escritorio e chefia" on public.servicos_tempos for select using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR'));
create or replace function public.servico_tempos_guardar(p_id uuid, p_folha uuid, p_trechos jsonb, p_metros int, p_minutos int) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.funcao = 'VISITANTE' or jsonb_typeof(p_trechos) <> 'array' or jsonb_array_length(p_trechos) > 3000 then return; end if;
  if not exists (select 1 from public.servicos_pintura where servico = p_id and por = p_folha and pessoa = u.id) then return; end if;
  insert into public.servicos_tempos as t (servico, folha, empresa, pessoa, trechos, metros, minutos) values (p_id, p_folha, u.empresa, u.id, p_trechos, p_metros, p_minutos)
    on conflict (servico, folha) do update set trechos = excluded.trechos, metros = excluded.metros, minutos = excluded.minutos, mudou_em = now() where t.pessoa = u.id;
end $$;
revoke all on function public.servico_tempos_guardar(uuid, uuid, jsonb, int, int) from public, anon;
grant execute on function public.servico_tempos_guardar(uuid, uuid, jsonb, int, int) to authenticated;

-- apagar um risco errado: o original fica guardado, e dá para voltar
create table if not exists public.pinturas_originais (servico uuid not null references public.servicos (id) on delete cascade, por uuid not null, empresa text not null references public.empresas (codigo) on delete cascade, pintura text not null, feito smallint, quem text, fora jsonb not null default '[]', em timestamptz not null default now(), primary key (servico, por));
alter table public.pinturas_originais enable row level security;
revoke all on public.pinturas_originais from anon, authenticated;
grant select (servico, por, em, quem, fora) on public.pinturas_originais to authenticated;
drop policy if exists "escritorio e chefia" on public.pinturas_originais;
create policy "escritorio e chefia" on public.pinturas_originais for select using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR'));
create or replace function public.pintura_corrigir(p_servico uuid, p_folhas jsonb, p_feito int) returns void language plpgsql security definer set search_path to '' as $$
declare s public.servicos; u public.perfis; x jsonb;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or not (coalesce(public.pode_editar(), false) or public.cuida_das_ordens()) then raise exception 'SERVICO_ACESSO'; end if;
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
end $$;
create or replace function public.pintura_original(p_servico uuid) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis; v int;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or not (coalesce(public.pode_editar(), false) or public.cuida_das_ordens()) then raise exception 'SERVICO_ACESSO'; end if;
  update public.servicos_pintura p set pintura = o.pintura, mudou_em = now() from public.pinturas_originais o where o.servico = p_servico and o.empresa = u.empresa and p.servico = o.servico and p.por = o.por;
  if not found then return; end if;
  select max(feito) into v from public.pinturas_originais where servico = p_servico;
  update public.servicos set feito = coalesce(v, feito), mudou_em = now() where id = p_servico and empresa = u.empresa;
  delete from public.pinturas_originais where servico = p_servico and empresa = u.empresa;
  perform public.solo_audita('acesso', 'Voltou a pintura original de um serviço');
end $$;
revoke all on function public.pintura_corrigir(uuid, jsonb, int), public.pintura_original(uuid) from public, anon;
grant execute on function public.pintura_corrigir(uuid, jsonb, int), public.pintura_original(uuid) to authenticated;

-- foto da pessoa, para a TV. Só com a autorização assinada; tirou a autorização, some
create table if not exists public.pessoas_fotos (perfil uuid primary key references public.perfis (id) on delete cascade, empresa text not null references public.empresas (codigo) on delete cascade, foto text not null check (foto ~ '^data:image/(jpeg|webp|png);base64,' and length(foto) < 90000), autorizada boolean not null default false, quem text, em timestamptz not null default now());
alter table public.pessoas_fotos enable row level security;
revoke all on public.pessoas_fotos from anon, authenticated;
grant select on public.pessoas_fotos to authenticated;
drop policy if exists "escritorio e chefia" on public.pessoas_fotos;
create policy "escritorio e chefia" on public.pessoas_fotos for select using (empresa = (select public.minha_empresa()) and ((select public.meu_papel()) in ('ADM', 'EDITOR') or perfil = (select auth.uid())));
create or replace function public.foto_salvar(p_pessoa uuid, p_foto text, p_autorizada boolean) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis; x public.perfis;
begin
  select * into u from public.perfis where id = auth.uid(); select * into x from public.perfis where id = p_pessoa;
  if public.minha_empresa() is null or u.papel not in ('ADM', 'EDITOR') or x.empresa is distinct from u.empresa then raise exception 'SERVICO_ACESSO'; end if;
  if p_foto is null then
    delete from public.pessoas_fotos where perfil = p_pessoa;
  else
    insert into public.pessoas_fotos as f (perfil, empresa, foto, autorizada, quem) values (p_pessoa, u.empresa, p_foto, coalesce(p_autorizada, false), u.nome)
      on conflict (perfil) do update set foto = excluded.foto, autorizada = excluded.autorizada, quem = excluded.quem, em = now();
  end if;
  update public.tvs set mudou_em = now() where empresa = u.empresa;
  perform public.solo_audita('alterou', format('Foto de %s: %s', x.nome, case when p_foto is null then 'retirada' when p_autorizada then 'com autorização para a TV' else 'sem autorização para a TV' end));
end $$;
revoke all on function public.foto_salvar(uuid, text, boolean) from public, anon;
grant execute on function public.foto_salvar(uuid, text, boolean) to authenticated;
create or replace function public.tv_foto(p_segredo text, p_servico uuid) returns text language sql stable security definer set search_path to '' as $$
  select f.foto from public.tvs t join public.empresas e on e.codigo = t.empresa and e.ativa and not e.excluida join public.servicos s on s.id = p_servico and s.empresa = t.empresa and s.status = 'andando'
    join public.pessoas_fotos f on f.autorizada and f.perfil = coalesce((select por from public.servicos_posicao where servico = s.id order by mudou_em desc limit 1), s.operador)
  where t.segredo = public.tv_resumo(coalesce(p_segredo, '')) and coalesce((t.ajustes ->> 'fotos')::boolean, false)
$$;
revoke all on function public.tv_foto(text, uuid) from public;
grant execute on function public.tv_foto(text, uuid) to anon, authenticated;

-- a TV pausada não fica presa: apaga a ligação antiga e pede um código novo
create or replace function public.tv_soltar(p_segredo text) returns void language sql security definer set search_path to '' as $$
  delete from public.tvs t where t.segredo = public.tv_resumo(coalesce(p_segredo, '')) and t.empresa is not null
    and (exists (select 1 from public.empresas e where e.codigo = t.empresa and (not e.ativa or e.excluida)) or not exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'tv' and status = 'ativo'))
$$;
revoke all on function public.tv_soltar(text) from public;
grant execute on function public.tv_soltar(text) to anon, authenticated;
create or replace function public.tvs_da_empresa(p_empresa text) returns int language sql stable security definer set search_path to '' as $$
  select count(*)::int from public.tvs where empresa = p_empresa and public.meu_papel() = 'SUPORTE'
$$;
revoke all on function public.tvs_da_empresa(text) from public, anon;
grant execute on function public.tvs_da_empresa(text) to authenticated;

-- "Mandar para o suporte": o relatório de um serviço, com o que a pessoa quer dizer. Na 2D vira atendimento
create table if not exists public.suporte_relatos (id uuid primary key default gen_random_uuid(), empresa text not null references public.empresas (codigo) on delete cascade, servico uuid, ordem uuid, titulo text not null check (length(titulo) <= 160), texto text check (length(texto) <= 600), resumo jsonb check (pg_column_size(resumo) < 300000), por uuid references public.perfis (id) on delete set null, por_nome text, em timestamptz not null default now(), visto_em timestamptz);
alter table public.suporte_relatos enable row level security;
revoke all on public.suporte_relatos from anon, authenticated;
grant select on public.suporte_relatos to authenticated;
drop policy if exists "suporte" on public.suporte_relatos;
create policy "suporte" on public.suporte_relatos for select using ((select public.meu_papel()) = 'SUPORTE');
create or replace function public.relato_mandar(p_servico uuid, p_texto text) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis; s public.servicos; o public.ordens;
begin
  select * into u from public.perfis where id = auth.uid();
  if public.minha_empresa() is null or u.papel not in ('ADM', 'EDITOR') then raise exception 'SERVICO_ACESSO'; end if;
  select * into s from public.servicos where id = p_servico and empresa = u.empresa;
  if not found then raise exception 'SERVICO_ACESSO'; end if;
  if (select count(*) from public.suporte_relatos where empresa = u.empresa and em > now() - interval '1 day') >= 20 then raise exception 'SERVICO_LIMITE'; end if;
  select * into o from public.ordens where id = s.ordem;
  insert into public.suporte_relatos (empresa, servico, ordem, titulo, texto, resumo, por, por_nome) values (u.empresa, s.id, o.id, left(format('%s, %s%s', coalesce(s.nome, public.servico_nome(s.tipo)), coalesce(s.local, lower(coalesce(public.solo_talhao(s.empresa, s.campo), 'talhão excluído'))), coalesce(', OS ' || o.numero, '')), 160), nullif(left(btrim(coalesce(p_texto, '')), 600), ''),
    jsonb_build_object('servico', to_jsonb(s) - 'operador' - 'equipe', 'pinturas', (select jsonb_agg(pintura) from public.servicos_pintura where servico = s.id), 'tempos', (select jsonb_agg(trechos) from public.servicos_tempos where servico = s.id)), u.id, u.nome);
  perform public.solo_audita('acesso', 'Mandou o relatório de um serviço para o suporte');
end $$;
create or replace function public.relato_visto(p_id uuid) returns void language sql security definer set search_path to '' as $$ update public.suporte_relatos set visto_em = now() where id = p_id and public.meu_papel() = 'SUPORTE' $$;
revoke all on function public.relato_mandar(uuid, text), public.relato_visto(uuid) from public, anon;
grant execute on function public.relato_mandar(uuid, text), public.relato_visto(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.tv_servicos(p_segredo text, p_versao text DEFAULT ''::text, p_tem uuid[] DEFAULT '{}'::uuid[])
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tvs; v_versao text; v_ritmo json; v_fotos boolean;
begin
  select x.* into t from public.tvs x join public.empresas e on e.codigo = x.empresa and e.ativa and not e.excluida where x.segredo = public.tv_resumo(coalesce(p_segredo, ''));
  if not found or coalesce(t.ajustes ->> 'servicos', 'true') = 'false'
    or (select count(*) from public.plugins where empresa = t.empresa and plugin in ('tv', 'servico') and status = 'ativo') < 2 then return json_build_object('estado', 'desligado'); end if;
  select md5(concat_ws('|', count(*), max(s.mudou_em), count(*) filter (where s.status = 'andando' and s.mudou_em > now() - interval '30 minutes'), (select max(p.mudou_em) from public.servicos_pintura p where p.empresa = t.empresa), t.mudou_em, (select max(f.em) from public.pessoas_fotos f where f.empresa = t.empresa)))
    into v_versao from public.servicos s where s.empresa = t.empresa;
  -- a velocidade muda o tempo todo: vai sempre, e o resto só quando muda
  select coalesce(json_object_agg(x.servico, json_build_object('v', x.velocidade, 'media', x.media, 'm', x.metros, 'min', x.minutos, 'ha', round(extract(epoch from now() - x.mudou_em)))), '{}') into v_ritmo
    from (select distinct on (servico) * from public.servicos_posicao where empresa = t.empresa and mudou_em > now() - interval '30 minutes' order by servico, mudou_em desc) x;
  if v_versao = p_versao then return json_build_object('estado', 'igual', 'ritmo', v_ritmo); end if;
  v_fotos := coalesce((t.ajustes ->> 'fotos')::boolean, false);
  return json_build_object('estado', 'ok', 'versao', v_versao, 'ritmo', v_ritmo, 'servicos', (
    select coalesce(json_agg(json_build_object('id', s.id, 'campo', s.campo, 'safra', s.safra, 'tipo', s.tipo, 'nome', s.nome, 'cultura', s.cultura, 'largura', s.largura, 'status', s.status, 'feito', s.feito,
      'mudou_em', s.mudou_em,
      -- a foto só com a autorização da pessoa e com a opção ligada nesta TV. Nunca o nome
      'foto', case when v_fotos and s.status = 'andando' then (select md5(f.foto) from public.pessoas_fotos f join public.perfis pf on pf.id = f.perfil and pf.ativo where f.perfil = coalesce((select por from public.servicos_posicao where servico = s.id order by mudou_em desc limit 1), s.operador) and f.autorizada) end,
      'agora', s.status = 'andando' and s.mudou_em > now() - interval '30 minutes',
      -- o contorno não muda: vai uma vez só
      'contorno', case when s.status <> 'feito' and not s.id = any(coalesce(p_tem, '{}')) then s.contorno end,
      'pintura', case when s.status <> 'feito' then (select coalesce(json_agg(p.pintura order by p.por), '[]') from public.servicos_pintura p where p.servico = s.id) end) order by s.criado_em desc), '[]')
    from (select * from public.servicos where empresa = t.empresa and bracal is null and (status in ('andando', 'parado') or (status = 'feito' and tipo in ('colheita', 'plantio'))) order by criado_em desc limit 1000) s));
end $function$;

CREATE OR REPLACE FUNCTION public.tv_dados(p_segredo text, p_versao text DEFAULT ''::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t record; v_versao text; v_solo boolean; v_locais boolean;
begin
  select x.*, e.nome as empresa_nome, e.excluida, e.ativa, e.excluir_em, e.ativa and not e.excluida as vale into t from public.tvs x left join public.empresas e on e.codigo = x.empresa where x.segredo = public.tv_resumo(coalesce(p_segredo, ''));
  if not found then return json_build_object('estado', 'fim'); end if;
  if t.empresa is null then return json_build_object('estado', case when t.criada_em > now() - interval '30 minutes' then 'espera' else 'fim' end); end if;
  if not t.vale or not exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'tv' and status = 'ativo') then return json_build_object('estado', 'parada', 'empresa', t.empresa_nome, 'motivo', case when t.excluida then 'encerrada' when not t.ativa then 'bloqueada' else 'sem_tv' end, 'dia', case when t.excluida then to_char(t.excluir_em - interval '30 days', 'DD/MM/YYYY') end); end if;
  if t.vista_em is null or t.vista_em < now() - interval '1 minute' then update public.tvs set vista_em = now() where id = t.id; end if;
  v_solo := exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'solo' and status = 'ativo');
  v_locais := exists (select 1 from public.plugins where empresa = t.empresa and plugin = 'locais' and status = 'ativo');
  v_versao := md5(concat_ws('|', t.mudou_em, t.empresa_nome, v_solo, v_locais,
    (select max(updated_at) from public.maps_items where empresa = t.empresa), (select max(updated_at) from public.maps_plugin_items where empresa = t.empresa),
    (select string_agg(id::text || campo, ',' order by id) from public.solo_amostras where empresa = t.empresa)));
  if v_versao = p_versao then return json_build_object('estado', 'igual'); end if;
  return json_build_object('estado', 'ok', 'versao', v_versao, 'empresa', t.empresa_nome, 'ajustes', t.ajustes,
    'itens', (select coalesce(json_agg(json_build_object('k', x.kind || ':' || x.id, 'd', x.data - 'phone' - 'notes') order by x.created_at), '[]') from (
      select kind, id, data, created_at from public.maps_items where empresa = t.empresa and not deleted
      union all select kind, id, data, created_at from public.maps_plugin_items where empresa = t.empresa and not deleted and v_locais) x),
    'solo', case when v_solo then (select coalesce(json_agg(json_build_object('id', a.id, 'laudo', a.laudo, 'campo', a.campo, 'data', a.data, 'laboratorio', a.laboratorio, 'descricao', a.descricao, 'de', a.de, 'ate', a.ate, 'cultura', a.cultura, 'valores', a.valores, 'abaixo', a.abaixo, 'safra', a.safra)), '[]') from public.solo_amostras a where a.empresa = t.empresa) else '[]'::json end,
    'novidades', '[]'::json);
end $function$;

CREATE OR REPLACE FUNCTION public.pintura_guardar(p_empresa text, p_pessoa uuid, p_nome text, p_id uuid, p_folha uuid, p_pintura text, p_troca uuid[] DEFAULT NULL::uuid[])
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    on conflict (servico, por) do update set pintura = excluded.pintura, mudou_em = now() where t.pessoa = excluded.pessoa and t.pintura is distinct from excluded.pintura
      -- o Escritório apagou um risco errado: o celular mandar de novo o mesmo original não desfaz a correção
      and not exists (select 1 from public.pinturas_originais o where o.servico = t.servico and o.por = t.por and o.pintura = excluded.pintura);
  -- voltou a trabalhar com a folha inteira: a correção antiga não vale mais, e voltar o original não pode apagar o trabalho novo
  delete from public.pinturas_originais o using public.servicos_pintura p where p.servico = p_id and p.por = coalesce(p_folha, p_pessoa) and p.pessoa = p_pessoa and p.pintura = coalesce(p_pintura, '') and o.servico = p.servico and o.por = p.por and o.pintura <> p.pintura;
  -- a folha que o celular escreveu sozinho, com a tela apagada, já está dentro desta
  if p_troca is not null then delete from public.servicos_pintura where servico = p_id and pessoa = p_pessoa and por = any (p_troca) and por is distinct from p_folha; end if;
  return case when v_volta then 'feito' else 'ok' end;
end $function$;

-- os termos mudaram: hora e precisão de cada trecho. A chefia aceita de novo
CREATE OR REPLACE FUNCTION public.meu_perfil()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'funcao', p.funcao, 'trocarSenha', p.trocar_senha,
    'jeito', e.jeito, 'telefone', p.telefone, 'aceitarTermos', p.funcao = 'ADM' and (p.aceitou_em is null or p.aceitou_em < '2026-12-30 20:00:00+00'), 'venceEm', p.vence_em,
    'editaMapa', p.papel = 'EDITOR' or (p.papel = 'ADM' and e.adm_edita),
    'logo', (select extract(epoch from l.alterado_em)::bigint from public.empresas_logo l where l.empresa = p.empresa),
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and (p.vence_em is null or p.vence_em > now()) and e.ativa and not e.excluida and public.sessao_ok()
$function$;

CREATE OR REPLACE FUNCTION public.registrar_aceite(versao text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p record; v_alvo text := 'Aceitou os termos de uso e a política de privacidade, versão ' || registrar_aceite.versao || ', com a Syncronag Inova Simples';
begin
  if public.minha_empresa() is null or registrar_aceite.versao !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return; end if;
  select * into p from public.perfis where id = auth.uid();
  update public.perfis set aceitou_em = now(), aceitou_versao = registrar_aceite.versao where id = p.id and (aceitou_em is null or aceitou_em < '2026-12-30 20:00:00+00' or aceitou_versao is distinct from registrar_aceite.versao);
  if not exists (select 1 from public.auditoria a where a.por = p.id and a.alvo = v_alvo) then
    insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) values (p.empresa, p.id, p.nome, p.funcao, 'acesso', v_alvo);
  end if;
end $function$;

drop function if exists public.servico_entregar(text, uuid, uuid, text, text, integer, double precision, double precision);
CREATE OR REPLACE FUNCTION public.servico_entregar(p_chave text, p_id uuid, p_folha uuid, p_pintura text, p_estado text, p_feito integer DEFAULT NULL::integer, p_lng double precision DEFAULT NULL::double precision, p_lat double precision DEFAULT NULL::double precision, p_ritmo jsonb DEFAULT NULL::jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare k public.entregas; v_r text;
begin
  update public.entregas set usada_em = now() where chave = encode(sha256(convert_to(coalesce(p_chave, ''), 'UTF8')), 'hex') returning * into k;
  if not found or p_folha is null or not exists (select 1 from public.empresas where codigo = k.empresa and not excluida) then raise exception 'SERVICO_CHAVE'; end if;
  -- quem ainda tem acesso entrega como sempre, e aparece ao vivo
  perform set_config('request.jwt.claims', jsonb_build_object('sub', k.pessoa, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  if public.minha_empresa() = k.empresa and public.plugin_ativo('servico') and exists (select 1 from public.perfis where id = k.pessoa and funcao <> 'VISITANTE') then
    v_r := public.servico_enviar(p_id, p_pintura, p_feito, p_estado, p_lng, p_lat, p_folha);
    if p_ritmo is not null then perform public.servico_ritmo(p_id, (p_ritmo ->> 'v')::numeric, (p_ritmo ->> 'media')::numeric, (p_ritmo ->> 'm')::int, (p_ritmo ->> 'min')::int); end if;
    return v_r;
  end if;
  -- bloqueado: só o que já tinha pintado
  perform set_config('request.jwt.claims', '{}', true);
  if p_pintura is null then return 'ok'; end if;
  return public.pintura_guardar(k.empresa, k.pessoa, k.nome, p_id, p_folha, p_pintura);
end $function$;
revoke all on function public.servico_entregar(text, uuid, uuid, text, text, integer, double precision, double precision, jsonb) from public;
grant execute on function public.servico_entregar(text, uuid, uuid, text, text, integer, double precision, double precision, jsonb) to anon, authenticated;

CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text), ''[]'') from public.%I x where x.empresa = $1', t) into l using p_empresa;
    v := v || jsonb_build_object(t, l); n := n + jsonb_array_length(l);
  end loop;
  select coalesce(jsonb_agg(to_jsonb(p) order by to_jsonb(p)::text), '[]') into l from public.ordens_produtos p join public.ordens o on o.id = p.ordem where o.empresa = p_empresa;
  v := v || jsonb_build_object('ordens_produtos', l);
  if n = 0 then return null; end if;
  v_resumo := md5(v::text);
  select id, resumo into u from public.copias_gestao where empresa = p_empresa order by id desc limit 1;
  if u.resumo = v_resumo then
    update public.copias_gestao set ate = now() where id = u.id;
    return u.id;
  end if;
  insert into public.copias_gestao (empresa, resumo, dados) values (p_empresa, v_resumo, v) returning id into v_id;
  return v_id;
end $function$;
