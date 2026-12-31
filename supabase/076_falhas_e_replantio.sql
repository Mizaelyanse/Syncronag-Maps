-- Contar falhas e replantar, linha por linha. O celular manda tudo de uma vez quando o sinal volta; repetir o mesmo envio não duplica.
create table if not exists public.falhas (id uuid primary key, empresa text not null references public.empresas (codigo) on delete cascade, campo text not null, linha int not null check (linha between 1 and 5000), lng double precision not null check (lng between -180 and 180), lat double precision not null check (lat between -90 and 90),
  servico uuid references public.servicos (id) on delete set null, contada_por uuid, contada_nome text not null default '', contada_em timestamptz not null, plantada_por uuid, plantada_nome text, plantada_em timestamptz, plantio uuid, /* contaram a linha de novo depois */ velha boolean not null default false, mudou_em timestamptz not null default now());
create index if not exists falhas_empresa on public.falhas (empresa, campo) where not velha; create index if not exists falhas_servico on public.falhas (servico);
create table if not exists public.falhas_linhas (servico uuid not null references public.servicos (id) on delete cascade, linha int not null check (linha between 1 and 5000), empresa text not null references public.empresas (codigo) on delete cascade, pessoa uuid, nome text not null default '', feita boolean not null default false, em timestamptz not null default now(), primary key (servico, linha));
create index if not exists falhas_linhas_empresa on public.falhas_linhas (empresa);
alter table public.falhas enable row level security; alter table public.falhas_linhas enable row level security;
revoke all on public.falhas, public.falhas_linhas from anon, authenticated; grant select on public.falhas, public.falhas_linhas to authenticated;
drop policy if exists "ve" on public.falhas; create policy "ve" on public.falhas for select using (empresa = (select public.minha_empresa()));
drop policy if exists "ve" on public.falhas_linhas; create policy "ve" on public.falhas_linhas for select using (empresa = (select public.minha_empresa()));
-- p_ops, na ordem em que foram tocados: falha {id,l,lng,lat,em}, tira {id}, planta {id,em} ou, sem falha contada ali, com {l,lng,lat}, desplanta {id}, linha {ls,feita,em}
create or replace function public.falhas_gravar(p_servico uuid, p_ops jsonb) returns int language plpgsql security definer set search_path to '' as $$
declare u public.perfis; s public.servicos; x jsonb; v_em timestamptz; v_n int := 0; v_chefe boolean := coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false); v_conta boolean;
begin
  select * into u from public.perfis where id = auth.uid(); select * into s from public.servicos where id = p_servico and empresa = public.minha_empresa();
  if s.id is null or s.campo is null or coalesce(u.funcao, '') = 'VISITANTE' or lower(coalesce(s.nome, '')) not in ('contar falhas', 'replantio')
    or (not v_chefe and s.operador is not null and s.operador <> u.id and not coalesce(s.equipe @> jsonb_build_array(jsonb_build_object('id', u.id)), false)) then raise exception 'SERVICO_ACESSO'; end if;
  if jsonb_typeof(p_ops) <> 'array' or jsonb_array_length(p_ops) > 400 or (select count(*) from public.falhas where servico = s.id) > 60000 then raise exception 'SERVICO_LIMITE'; end if;
  v_conta := lower(s.nome) = 'contar falhas';
  for x in select * from jsonb_array_elements(p_ops) loop
    -- relógio adiantado do celular não pode pôr a marca no futuro
    v_em := least(coalesce((x ->> 'em')::timestamptz, now()), now());
    if x ->> 't' = 'falha' and v_conta then
      insert into public.falhas (id, empresa, campo, linha, lng, lat, servico, contada_por, contada_nome, contada_em) values ((x ->> 'id')::uuid, s.empresa, s.campo, (x ->> 'l')::int, (x ->> 'lng')::float8, (x ->> 'lat')::float8, s.id, u.id, u.nome, v_em) on conflict (id) do nothing;
    elsif x ->> 't' = 'tira' then delete from public.falhas where id = (x ->> 'id')::uuid and empresa = s.empresa and plantada_em is null and (contada_por = u.id or v_chefe);
    elsif x ->> 't' = 'planta' and not v_conta then
      update public.falhas set plantada_em = v_em, plantada_por = u.id, plantada_nome = u.nome, plantio = s.id, mudou_em = now() where id = (x ->> 'id')::uuid and empresa = s.empresa and plantada_em is null;
      if not found and x ? 'l' then insert into public.falhas (id, empresa, campo, linha, lng, lat, contada_em, plantada_em, plantada_por, plantada_nome, plantio) values ((x ->> 'id')::uuid, s.empresa, s.campo, (x ->> 'l')::int, (x ->> 'lng')::float8, (x ->> 'lat')::float8, v_em, v_em, u.id, u.nome, s.id) on conflict (id) do nothing; end if;
    elsif x ->> 't' = 'desplanta' then
      delete from public.falhas where id = (x ->> 'id')::uuid and empresa = s.empresa and plantio = s.id and servico is null and (plantada_por = u.id or v_chefe);
      update public.falhas set plantada_em = null, plantada_por = null, plantada_nome = null, plantio = null, mudou_em = now() where id = (x ->> 'id')::uuid and empresa = s.empresa and plantio = s.id and (plantada_por = u.id or v_chefe);
    elsif x ->> 't' = 'linha' then
      insert into public.falhas_linhas as l (servico, linha, empresa, pessoa, nome, feita, em) select s.id, n::int, s.empresa, u.id, u.nome, coalesce((x ->> 'feita')::boolean, false), v_em from jsonb_array_elements_text(x -> 'ls') n
        on conflict (servico, linha) do update set pessoa = excluded.pessoa, nome = excluded.nome, feita = excluded.feita or l.feita, em = excluded.em;
      -- linha contada de novo: vale a contagem nova
      if v_conta and coalesce((x ->> 'feita')::boolean, false) then update public.falhas set velha = true, mudou_em = now() where empresa = s.empresa and campo = s.campo and linha in (select n::int from jsonb_array_elements_text(x -> 'ls') n) and servico is distinct from s.id and plantada_em is null and contada_em < v_em and not velha; end if;
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public.falhas_gravar(uuid, jsonb) from public, anon; grant execute on function public.falhas_gravar(uuid, jsonb) to authenticated;
do $x$ begin alter publication supabase_realtime add table public.falhas_linhas; exception when others then null; end $x$;

CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'servicos_ruas', 'falhas', 'falhas_linhas', 'mudas', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas', 'contas', 'anotacoes', 'clientes', 'clientes_contatos', 'contratos', 'parcelas', 'atendimentos', 'suporte_tarefas', 'para_conferir', 'horarios', 'servicos_horas', 'horario_avisos', 'mudancas'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text), ''[]'') from public.%I x where x.empresa = $1%s', t, case when t = 'anotacoes' then ' and x.guardada_em is not null' else '' end) into l using p_empresa;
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

CREATE OR REPLACE FUNCTION public.devolver_gestao(p_id bigint)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.copias_gestao; t text; n int := 0; m int;
begin
  select * into c from public.copias_gestao where id = p_id;
  if not found then raise exception 'COPIA'; end if;
  perform set_config('app.devolve', '1', true);
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'servicos_ruas', 'falhas', 'falhas_linhas', 'mudas', 'colheitas', 'lotes', 'animais', 'animais_passagens', 'animais_eventos', 'pecuaria_custos', 'pecuaria_giros', 'armazens', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'ordenhas', 'ordens_dias', 'rotinas', 'rotinas_feitas', 'ocorrencias', 'servicos_tempos', 'pinturas_originais', 'pessoas_fotos', 'armazens_fichas', 'tonel_vendas', 'contas', 'anotacoes', 'clientes', 'clientes_contatos', 'contratos', 'parcelas', 'atendimentos', 'suporte_tarefas', 'para_conferir', 'horarios', 'servicos_horas', 'horario_avisos', 'mudancas'] loop
    -- quem registrou pode já ter saído do sistema
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, case when x ? ''por'' and not exists (select 1 from auth.users w where w.id = (x ->> ''por'')::uuid) then x || ''{"por":null}'' else x end)).* from jsonb_array_elements($1) x on conflict do nothing', t) using c.dados -> t;
    get diagnostics m = row_count; n := n + m;
  end loop;
  return n;
end $function$;
