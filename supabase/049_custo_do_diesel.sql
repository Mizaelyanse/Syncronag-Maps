-- Custo do diesel: a entrada leva o preço pago, a saída leva a frota, e o litro sai pelo preço médio do tonel. Rodar depois de 048.
begin;
alter table public.tonel_movimentos add column maquina uuid references public.ordens_equipamentos (id) on delete set null, add column maquina_nome text not null default '' check (length(maquina_nome) <= 140),
  add column fornecedor text not null default '' check (length(fornecedor) <= 80), add column nota text not null default '' check (length(nota) <= 40);
create index tonel_movimentos_maquina on public.tonel_movimentos (maquina);
-- à parte dos movimentos, porque o operador vê as próprias saídas, mas não vê preço
create table public.tonel_custos (
  movimento uuid primary key references public.tonel_movimentos (id) on delete cascade,
  empresa text not null references public.empresas (codigo) on delete cascade,
  -- o que foi pago por litro ou quilo, só na entrada
  preco numeric(12, 4) check (preco > 0 and preco <= 100000),
  valor numeric(14, 2)
);
create table public.tonel_precos (tonel uuid primary key references public.toneis (id) on delete cascade, empresa text not null references public.empresas (codigo) on delete cascade, custo numeric(12, 4) not null);
create index tonel_custos_empresa on public.tonel_custos (empresa);
create index tonel_precos_empresa on public.tonel_precos (empresa);
alter table public.tonel_custos enable row level security;
alter table public.tonel_precos enable row level security;
revoke all on public.tonel_custos, public.tonel_precos from anon, authenticated;
grant select on public.tonel_custos, public.tonel_precos to authenticated;
grant select, insert, update, delete on public.tonel_custos, public.tonel_precos to service_role;
create policy "adm e editor veem custos" on public.tonel_custos for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR') and (select public.plugin_ativo('toneis')));
create policy "adm e editor veem precos" on public.tonel_precos for select to authenticated using (empresa = (select public.minha_empresa()) and (select public.meu_papel()) in ('ADM', 'EDITOR') and (select public.plugin_ativo('toneis')));

-- refaz a conta do tonel na ordem em que tudo foi lançado: vale para entrada nova, preço corrigido e lançamento apagado
create function public.tonel_custeia(p_tonel uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m record; v_custo numeric; v_saldo numeric := 0; v_primeiro numeric; v_preco numeric; v_empresa text;
begin
  select empresa into v_empresa from public.toneis where id = p_tonel;
  if not found then return; end if;
  select c.preco into v_primeiro from public.tonel_movimentos x join public.tonel_custos c on c.movimento = x.id where x.tonel = p_tonel and c.preco is not null order by x.criado_em, x.id limit 1;
  if v_primeiro is null then
    delete from public.tonel_precos where tonel = p_tonel;
    delete from public.tonel_custos c using public.tonel_movimentos x where x.id = c.movimento and x.tonel = p_tonel;
    return;
  end if;
  for m in select x.id, x.tipo, x.quantidade, c.preco from public.tonel_movimentos x left join public.tonel_custos c on c.movimento = x.id where x.tonel = p_tonel order by x.criado_em, x.id loop
    if m.tipo = 'entrada' then
      -- sem preço informado, conta com o que o tonel já tinha ou com o da primeira compra
      v_preco := coalesce(m.preco, v_custo, v_primeiro);
      v_custo := case when v_saldo + m.quantidade > 0 then (greatest(v_saldo, 0) * coalesce(v_custo, v_preco) + m.quantidade * v_preco) / (greatest(v_saldo, 0) + m.quantidade) else v_preco end;
      v_saldo := v_saldo + m.quantidade;
      if m.preco is not null then update public.tonel_custos set valor = round(m.quantidade * m.preco, 2) where movimento = m.id; end if;
    else
      v_saldo := v_saldo - m.quantidade;
      insert into public.tonel_custos (movimento, empresa, valor) values (m.id, v_empresa, round(m.quantidade * coalesce(v_custo, v_primeiro), 2)) on conflict (movimento) do update set valor = excluded.valor;
    end if;
  end loop;
  insert into public.tonel_precos (tonel, empresa, custo) values (p_tonel, v_empresa, v_custo) on conflict (tonel) do update set custo = excluded.custo;
end $$;
create function public.reais(n numeric) returns text language sql immutable set search_path = '' as $$ select 'R$ ' || replace(to_char(n, 'FM999999990.00'), '.', ',') $$;

drop function public.tonel_mover(uuid, uuid, text, numeric, date, text, uuid);
CREATE FUNCTION public.tonel_mover(p_id uuid, p_tonel uuid, p_tipo text, p_quilos numeric, p_data date, p_observacao text DEFAULT ''::text, p_colheita uuid DEFAULT NULL::uuid, p_preco numeric DEFAULT NULL::numeric, p_maquina uuid DEFAULT NULL::uuid, p_fornecedor text DEFAULT ''::text, p_nota text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); t public.toneis; v_nome text; v_frota text := '';
begin
  if v_empresa is null or not public.plugin_ativo('toneis') then raise exception 'TONEL_ACESSO'; end if;
  if exists (select 1 from public.tonel_movimentos where id = p_id) then return; end if;
  if p_data is null or p_data > current_date + 1 then raise exception 'TONEL_DATA'; end if;
  if p_quilos is null or not (p_quilos > 0) then raise exception 'TONEL_VALOR'; end if;
  select * into t from public.toneis where id = p_tonel and empresa = v_empresa for update;
  -- o operador só tira, só do que o Editor liberou, e com a data de hoje
  if not coalesce(public.pode_editar(), false) then
    if not found or p_tipo <> 'saida' or not coalesce(auth.uid() = any(t.liberados), false) or p_colheita is not null or not exists (select 1 from public.perfis where id = auth.uid() and funcao in ('OPERADOR', 'TECNICO')) then raise exception 'TONEL_ACESSO'; end if;
    p_data := (now() at time zone 'America/Sao_Paulo')::date;
  end if;
  if t.id is null or t.origem <> 'manual' then raise exception 'TONEL_SUMIU'; end if;
  if p_colheita is not null and not exists (select 1 from public.colheitas where id = p_colheita and empresa = v_empresa) then raise exception 'TONEL_ACESSO'; end if;
  if p_tipo = 'entrada' then
    p_maquina := null;
    if t.tipo = 'combustivel' and p_preco is null or p_preco <= 0 then raise exception 'TONEL_PRECO'; end if;
  else
    p_preco := null; p_fornecedor := ''; p_nota := '';
    if p_maquina is not null then
      select e.nome || case when e.identificacao <> '' then ' (' || e.identificacao || ')' else '' end into v_frota from public.ordens_equipamentos e where e.id = p_maquina and e.empresa = v_empresa and e.classe = 'maquina' and e.ativo;
      if not found then raise exception 'TONEL_FROTA'; end if;
    -- diesel sempre sai para uma frota. Só o Editor lança perda ou acerto, e diz o que foi
    elsif t.tipo = 'combustivel' and public.plugin_ativo('ordens') and (not coalesce(public.pode_editar(), false) or btrim(coalesce(p_observacao, '')) = '') then raise exception 'TONEL_FROTA'; end if;
  end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, observacao, colheita, maquina, maquina_nome, fornecedor, nota, por, por_nome) values (p_id, p_tonel, v_empresa, p_tipo, round(p_quilos, 1), p_data, left(btrim(coalesce(p_observacao, '')), 120), p_colheita, p_maquina, left(v_frota, 140), left(btrim(coalesce(p_fornecedor, '')), 80), left(btrim(coalesce(p_nota, '')), 40), auth.uid(), v_nome);
  if p_preco is not null then insert into public.tonel_custos (movimento, empresa, preco) values (p_id, v_empresa, p_preco); end if;
  perform public.tonel_custeia(p_tonel);
  perform public.solo_audita('acesso', format('%s de %s %s %s %s%s', case p_tipo when 'entrada' then 'Entrada' else 'Saída' end, public.os_num(round(p_quilos, 1)), public.tonel_medida(t.tipo), case p_tipo when 'entrada' then 'em' else 'de' end, t.nome, case when p_preco is not null then ', a ' || public.reais(p_preco) when v_frota <> '' then ', para ' || v_frota else '' end));
end $function$;
CREATE OR REPLACE FUNCTION public.tonel_soma()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.toneis; m public.tonel_movimentos; v numeric;
begin
  if tg_op = 'INSERT' then m := new; v := new.quantidade; else m := old; v := -old.quantidade; end if;
  -- a cópia de segurança traz o tonel já com os totais
  if current_setting('app.devolve', true) = '1' then return null; end if;
  update public.toneis set entrou = entrou + case when m.tipo = 'entrada' then v else 0 end, saiu = saiu + case when m.tipo = 'saida' then v else 0 end, mudou_em = now() where id = m.tonel returning * into t;
  if found and t.entrou - t.saiu < -0.05 then raise exception 'TONEL_FALTA|%', public.os_num(greatest(0, t.entrou - t.saiu - v * case when m.tipo = 'entrada' then 1 else -1 end)); end if;
  if found and tg_op = 'INSERT' and m.tipo = 'entrada' and t.entrou - t.saiu > t.capacidade + 0.05 then raise exception 'TONEL_CHEIO|%', public.os_num(greatest(0, t.capacidade - (t.entrou - t.saiu - v))); end if;
  if found then perform public.tonel_confere(t.id); if tg_op = 'DELETE' then perform public.tonel_custeia(t.id); end if; end if;
  return null;
end $function$;

-- preço que faltou, ou que foi digitado errado
create function public.tonel_preco(p_id uuid, p_preco numeric) returns void language plpgsql security definer set search_path = '' as $$
declare m public.tonel_movimentos; t public.toneis;
begin
  if public.minha_empresa() is null or not coalesce(public.pode_editar() and public.plugin_ativo('toneis'), false) then raise exception 'TONEL_ACESSO'; end if;
  if p_preco is null or p_preco <= 0 then raise exception 'TONEL_PRECO'; end if;
  select * into m from public.tonel_movimentos where id = p_id and empresa = public.minha_empresa() and tipo = 'entrada';
  if not found then raise exception 'TONEL_SUMIU'; end if;
  select * into t from public.toneis where id = m.tonel for update;
  insert into public.tonel_custos (movimento, empresa, preco) values (p_id, m.empresa, p_preco) on conflict (movimento) do update set preco = excluded.preco;
  perform public.tonel_custeia(t.id);
  perform public.solo_audita('alterou', format('Preço da entrada de %s %s em %s, agora %s', public.os_num(m.quantidade), public.tonel_medida(t.tipo), t.nome, public.reais(p_preco)));
end $$;
-- as máquinas cadastradas, só o nome: o operador escolhe para qual foi
create function public.frotas() returns table (id uuid, nome text, identificacao text, tipo text) language sql stable security definer set search_path = '' as $$
  select e.id, e.nome, e.identificacao, e.tipo from public.ordens_equipamentos e
  where e.empresa = public.minha_empresa() and e.classe = 'maquina' and e.ativo and public.plugin_ativo('toneis') and public.plugin_ativo('ordens')
    and (public.meu_papel() in ('ADM', 'EDITOR') or exists (select 1 from public.toneis t where t.empresa = e.empresa and (select auth.uid()) = any(t.liberados))) order by e.nome, e.identificacao
$$;
CREATE OR REPLACE FUNCTION public.copiar_gestao(p_empresa text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := '{}'; l jsonb; t text; v_resumo text; u record; v_id bigint; n int := 0;
begin
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos'] loop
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
  foreach t in array array['ordens_funcionarios', 'ordens_salarios', 'ordens_equipamentos', 'estoque_itens', 'ordens', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'solo_laudos', 'solo_amostras', 'servicos', 'servicos_pintura', 'colheitas', 'toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos'] loop
    -- quem registrou pode já ter saído do sistema
    execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, case when x ? ''por'' and not exists (select 1 from auth.users w where w.id = (x ->> ''por'')::uuid) then x || ''{"por":null}'' else x end)).* from jsonb_array_elements($1) x on conflict do nothing', t) using c.dados -> t;
    get diagnostics m = row_count; n := n + m;
  end loop;
  return n;
end $function$;
revoke execute on function public.tonel_custeia(uuid), public.reais(numeric), public.tonel_mover(uuid, uuid, text, numeric, date, text, uuid, numeric, uuid, text, text), public.tonel_preco(uuid, numeric), public.frotas() from public, anon, authenticated;
grant execute on function public.tonel_mover(uuid, uuid, text, numeric, date, text, uuid, numeric, uuid, text, text), public.tonel_preco(uuid, numeric), public.frotas() to authenticated;
commit;
