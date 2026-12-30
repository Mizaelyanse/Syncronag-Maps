-- A ficha do cliente, o contrato com parcelas e etapas, os atendimentos, as tarefas do suporte e o aviso em grupo. O cliente não lê nada disto.

alter table public.empresas add column if not exists setor text not null default 'completo' check (setor in ('lavoura', 'pecuaria', 'completo')),
  add column if not exists etapa text not null default '' check (etapa in ('', 'vencendo', 'tolerancia', 'consulta', 'bloqueado')), add column if not exists etapa_desde date;
comment on column public.empresas.etapa is 'Em que ponto do contrato a empresa está de verdade. Só a rotina da manhã e o pagamento mudam. Vazio: em dia, ou sem contrato.';

create table if not exists public.clientes (empresa text primary key references public.empresas (codigo) on delete cascade, veio_por text not null default '' check (length(veio_por) <= 80), cuida uuid references public.perfis (id) on delete set null,
  porte text, cabecas int check (cabecas >= 0), passos jsonb not null default '{}', mudou_em timestamptz not null default now());
create table if not exists public.clientes_contatos (id uuid primary key default gen_random_uuid(), empresa text not null references public.empresas (codigo) on delete cascade, tipo text not null check (tipo in ('dono', 'financeiro', 'uso', 'outro')), nome text not null check (length(nome) between 1 and 80), telefone text not null default '' check (length(telefone) <= 30), email text not null default '' check (length(email) <= 120), nota text not null default '' check (length(nota) <= 200), ordem smallint not null default 0);
create index if not exists clientes_contatos_empresa on public.clientes_contatos (empresa);
-- os portes e o preço de tabela. Os números entram direto no banco: este arquivo é público
create table if not exists public.portes (codigo text primary key, setor text not null check (setor in ('lavoura', 'pecuaria')), nome text not null, ordem smallint not null, ate int, maquinas int, pessoas int, horas_mes int, mes numeric(12,2));
create table if not exists public.contratos (id uuid primary key, empresa text not null references public.empresas (codigo) on delete cascade, setor text not null, porte text not null default '', plano text not null check (plano in ('semestral', 'anual')), tabela numeric(12,2) check (tabela >= 0), valor numeric(12,2) not null check (valor >= 0), desconto_motivo text not null default '' check (length(desconto_motivo) <= 200),
  forma text not null check (forma in ('pix', 'boleto', 'cartao', 'transferencia', 'dinheiro')), inicio date not null, vale_ate date not null check (vale_ate > inicio), assinado_em date, horas int check (horas >= 0), bloqueia boolean not null default false, segura_ate date, segura_motivo text not null default '', segura_por text not null default '', cancelado_em date, avisado date, por_nome text not null default '', criado_em timestamptz not null default now());
create index if not exists contratos_empresa on public.contratos (empresa, inicio desc);
create table if not exists public.parcelas (id uuid primary key default gen_random_uuid(), contrato uuid not null references public.contratos (id) on delete cascade, empresa text not null references public.empresas (codigo) on delete cascade, n smallint not null, vence date not null, valor numeric(12,2) not null check (valor >= 0), paga_em date, pago_valor numeric(12,2), forma text, nota text not null default '' check (length(nota) <= 60), por_nome text, registrado_em timestamptz, unique (contrato, n));
create table if not exists public.clientes_arquivos (id uuid primary key, empresa text not null references public.empresas (codigo) on delete cascade, tipo text not null check (tipo in ('contrato', 'recibo', 'nota', 'atendimento')), dono uuid, nome text not null check (length(nome) between 1 and 120), dados text not null check (length(dados) <= 6000000), por_nome text not null default '', em timestamptz not null default now());
create index if not exists clientes_arquivos_empresa on public.clientes_arquivos (empresa);

create sequence if not exists public.atendimentos_numero;
create table if not exists public.atendimentos (id uuid primary key, numero int not null default nextval('public.atendimentos_numero'), empresa text not null references public.empresas (codigo) on delete cascade, como text not null check (como in ('ligacao', 'whatsapp', 'tela', 'visita', 'treino', 'outro')), em timestamptz not null default now(), minutos int not null check (minutos between 0 and 6000), assunto text not null check (length(assunto) between 1 and 200),
  interna text not null default '' check (length(interna) <= 1000), conta boolean not null, porque text not null default '' check (length(porque) <= 120), acordo text not null default '' check (length(acordo) <= 200), relato uuid, por uuid references auth.users (id) on delete set null, por_nome text not null, correcoes jsonb not null default '[]', criado_em timestamptz not null default now());
create index if not exists atendimentos_empresa on public.atendimentos (empresa, em desc);
create table if not exists public.suporte_tarefas (id uuid primary key default gen_random_uuid(), empresa text not null references public.empresas (codigo) on delete cascade, tipo text not null check (tipo in ('ligar', 'visitar', 'contrato', 'renovacao', 'outro')), texto text not null check (length(texto) between 1 and 300), para date not null, responsavel uuid references public.perfis (id) on delete set null, feita_em timestamptz, feita_por text, por_nome text not null default 'Sistema', chave text unique, em timestamptz not null default now());
create index if not exists suporte_tarefas_abertas on public.suporte_tarefas (empresa) where feita_em is null;
create table if not exists public.uso_dias (empresa text not null references public.empresas (codigo) on delete cascade, dia date not null, primary key (empresa, dia));
-- os dias em que alguém da empresa lançou alguma coisa já ficaram na auditoria
insert into public.uso_dias select distinct a.empresa, (a.em at time zone 'America/Sao_Paulo')::date from public.auditoria a join public.perfis p on p.id = a.por and p.empresa = a.empresa where a.empresa <> 'syncronag' on conflict do nothing;

do $x$ declare t text; begin
  foreach t in array array['clientes', 'clientes_contatos', 'portes', 'contratos', 'parcelas', 'clientes_arquivos', 'atendimentos', 'suporte_tarefas', 'uso_dias'] loop
    execute format('alter table public.%I enable row level security; revoke all on public.%I from anon, authenticated;', t, t);
    if t <> 'portes' then execute format('grant select on public.%I to authenticated', t); end if;
    execute format('drop policy if exists "suporte" on public.%I', t);
    execute format('create policy "suporte" on public.%I for select using (%s)', t, case when t in ('contratos', 'parcelas', 'portes') then '(select public.vejo_valores())' when t = 'clientes_arquivos' then '(select public.vejo_valores()) or (tipo = ''atendimento'' and (select public.meu_papel()) = ''SUPORTE'')' else '(select public.meu_papel()) = ''SUPORTE''' end);
  end loop;
end $x$;
grant select on public.portes to authenticated;
grant usage on sequence public.atendimentos_numero to service_role;

-- quem está na equipe, para assinar o registro. Quem não é do suporte para aqui
create or replace function public.do_suporte(p_valores boolean default false) returns public.perfis language plpgsql stable security definer set search_path to '' as $$
declare u public.perfis;
begin
  if public.meu_papel() is distinct from 'SUPORTE' or (p_valores and not public.vejo_valores()) then raise exception 'SUPORTE_ACESSO'; end if;
  select * into u from public.perfis where id = auth.uid(); return u;
end $$;
-- o que é nosso fica na auditoria do suporte: a chefia do cliente lê a da empresa dela
create or replace function public.suporte_audita(u public.perfis, p_alvo text) returns void language sql security definer set search_path to '' as $$ insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) values ('syncronag', u.id, u.nome, u.funcao, 'alterou', left(p_alvo, 300)) $$;
create or replace function public.empresa_nome(p_empresa text) returns text language sql stable security definer set search_path to '' as $$ select nome from public.empresas where codigo = p_empresa $$;
revoke all on function public.do_suporte(boolean), public.suporte_audita(public.perfis, text), public.empresa_nome(text) from public, anon, authenticated;

-- os portes sem preço, para quem não vê valores
create or replace function public.portes_lista() returns table (codigo text, setor text, nome text, ordem smallint, ate int, maquinas int, pessoas int, horas_mes int) language sql stable security definer set search_path to '' as $$ select p.codigo, p.setor, p.nome, p.ordem, p.ate, p.maquinas, p.pessoas, p.horas_mes from public.portes p where public.meu_papel() = 'SUPORTE' order by p.setor, p.ordem $$;
create or replace function public.portes_salvar(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte(true); x jsonb;
begin
  if not public.sou_dev() then raise exception 'SUPORTE_ACESSO'; end if;
  for x in select * from jsonb_array_elements(p) loop update public.portes set mes = (x ->> 'mes')::numeric, horas_mes = (x ->> 'horas_mes')::int where codigo = x ->> 'codigo'; end loop;
  perform public.suporte_audita(u, 'Mudou a tabela de preços');
end $$;

-- ficha e contatos
create or replace function public.cliente_salvar(p_empresa text, p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte();
begin
  if p_empresa = 'syncronag' or not exists (select 1 from public.empresas where codigo = p_empresa) then raise exception 'SUPORTE_ACESSO'; end if;
  insert into public.clientes (empresa) values (p_empresa) on conflict do nothing;
  update public.clientes set veio_por = left(btrim(coalesce(p ->> 'veio_por', veio_por)), 80), cuida = case when p ? 'cuida' then (select f.id from public.perfis f where f.id = nullif(p ->> 'cuida', '')::uuid and f.papel = 'SUPORTE') else cuida end,
    porte = case when p ? 'porte' then nullif(p ->> 'porte', '') else porte end, cabecas = case when p ? 'cabecas' then nullif(p ->> 'cabecas', '')::int else cabecas end, passos = passos || coalesce(p -> 'passos', '{}'), mudou_em = now() where empresa = p_empresa;
  perform public.suporte_audita(u, 'Mudou a ficha de ' || public.empresa_nome(p_empresa));
end $$;
create or replace function public.cliente_contatos(p_empresa text, p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte();
begin
  if jsonb_array_length(p) > 20 then raise exception 'SUPORTE_LIMITE'; end if;
  delete from public.clientes_contatos where empresa = p_empresa;
  insert into public.clientes_contatos (empresa, tipo, nome, telefone, email, nota, ordem) select p_empresa, x ->> 'tipo', left(btrim(x ->> 'nome'), 80), left(btrim(coalesce(x ->> 'telefone', '')), 30), left(btrim(coalesce(x ->> 'email', '')), 120), left(btrim(coalesce(x ->> 'nota', '')), 200), n from jsonb_array_elements(p) with ordinality y(x, n);
  perform public.suporte_audita(u, 'Mudou os contatos de ' || public.empresa_nome(p_empresa));
end $$;

-- o setor liga as chaves. A TV é uma chave à parte. Nada é apagado: a chave desligada só esconde
create or replace function public.setor_ligar(p_empresa text, p_setor text) returns void language plpgsql security definer set search_path to '' as $$
declare v_liga text[] := case p_setor when 'lavoura' then array['trajeto', 'locais', 'solo', 'ordens', 'estoque', 'servico', 'toneis'] when 'pecuaria' then array['ordens', 'estoque', 'toneis', 'pecuaria'] else array['trajeto', 'locais', 'solo', 'ordens', 'estoque', 'servico', 'toneis', 'pecuaria'] end;
begin
  update public.empresas set setor = p_setor where codigo = p_empresa and codigo <> 'syncronag';
  insert into public.plugins (empresa, plugin, status, alterado_em) select p_empresa, x, 'ativo', now() from unnest(v_liga) x on conflict (empresa, plugin) do update set status = 'ativo', alterado_em = now() where plugins.status <> 'ativo';
  update public.plugins set status = 'inativo', alterado_em = now() where empresa = p_empresa and status = 'ativo' and plugin <> 'tv' and plugin <> all (v_liga);
end $$;
create or replace function public.setor_mudar(p_empresa text, p_setor text) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte();
begin
  perform public.setor_ligar(p_empresa, p_setor);
  insert into public.auditoria (empresa, por, por_nome, papel, tipo, alvo) values (p_empresa, u.id, u.nome, u.funcao, 'alterou', 'Sistema da empresa: ' || case p_setor when 'lavoura' then 'Lavoura' when 'pecuaria' then 'Pecuária' else 'Completo' end);
end $$;

-- dia útil: nem fim de semana, nem feriado nacional
create or replace function public.dia_util(d date) returns boolean language plpgsql immutable set search_path to '' as $$
declare a int := extract(year from d); g int; c int; h int; i int; j int; l int; m int; p date;
begin
  if extract(isodow from d) > 5 or to_char(d, 'MM-DD') in ('01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-24', '12-25', '12-31') then return false; end if;
  g := a % 19; c := a / 100; h := (c - c / 4 - (8 * c + 13) / 25 + 19 * g + 15) % 30; i := h - (h / 28) * (1 - (h / 28) * (29 / (h + 1)) * ((21 - g) / 11)); j := (a + a / 4 + i + 2 - c + c / 4) % 7; l := i - j; m := 3 + (l + 40) / 44;
  p := make_date(a, m, l + 28 - 31 * (m / 4));
  return d not in (p - 48, p - 47, p - 2, p + 60);
end $$;
-- pago até quando: o fim do contrato, ou a primeira parcela em aberto
create or replace function public.contrato_limite(p_empresa text) returns date language sql stable security definer set search_path to '' as $$
  select least((select max(vale_ate) from public.contratos where empresa = p_empresa and cancelado_em is null), (select min(p.vence) from public.parcelas p join public.contratos c on c.id = p.contrato where p.empresa = p_empresa and c.cancelado_em is null and p.paga_em is null)) $$;
create or replace function public.contrato_etapa(p_limite date, p_hoje date) returns text language sql immutable set search_path to '' as $$
  select case when p_limite is null or p_hoje - p_limite < -60 then '' when p_hoje - p_limite < 0 then 'vencendo' when p_hoje - p_limite < 7 then 'tolerancia' when p_hoje - p_limite < 22 then 'consulta' else 'bloqueado' end $$;
-- põe a empresa na etapa certa. Piorar para só consulta ou bloqueado: só em dia útil, sem trator andando, sem ninguém segurando e com o contrato que diz isso. Melhorar: na hora
create or replace function public.contrato_andar(p_empresa text, p_hoje date default (now() at time zone 'America/Sao_Paulo')::date) returns text language plpgsql security definer set search_path to '' as $$
declare e public.empresas; c public.contratos; v_lim date := public.contrato_limite(p_empresa); v text; v_antes text; f constant text[] := array['', 'vencendo', 'tolerancia', 'consulta', 'bloqueado'];
begin
  select * into e from public.empresas where codigo = p_empresa for update;
  select * into c from public.contratos where empresa = p_empresa and cancelado_em is null order by inicio desc limit 1;
  v_antes := e.etapa; v := case when c.id is null then '' else public.contrato_etapa(v_lim, p_hoje) end;
  if array_position(f, v) > 3 then
    if not c.bloqueia or c.segura_ate >= p_hoje then v := 'tolerancia';
    elsif array_position(f, v) > array_position(f, v_antes) and (not public.dia_util(p_hoje) or exists (select 1 from public.servicos where empresa = p_empresa and status = 'andando')) then v := v_antes; end if;
    -- ninguém é bloqueado sem antes passar pela etapa de só consulta
    if v = 'bloqueado' and v_antes not in ('consulta', 'bloqueado') then v := 'consulta'; end if;
  end if;
  if v = v_antes then return v; end if;
  update public.empresas set etapa = v, etapa_desde = p_hoje, ativa = case when v = 'bloqueado' then false when v_antes = 'bloqueado' then true else ativa end where codigo = p_empresa;
  if v in ('consulta', 'bloqueado') then
    insert into public.auditoria (empresa, por_nome, papel, tipo, alvo) values ('syncronag', 'Sistema', 'SUPORTE', 'acesso', e.nome || case v when 'consulta' then ' entrou em só consulta' else ' foi bloqueada: contrato vencido' end);
    insert into public.suporte_tarefas (empresa, tipo, texto, para, chave) values (p_empresa, 'ligar', case v when 'consulta' then 'Entrou em só consulta: o contrato venceu' else 'Foi bloqueada: o contrato venceu' end, p_hoje, c.id || ':' || v || ':' || v_lim) on conflict (chave) do nothing;
    if v = 'consulta' then insert into public.avisos (empresa, titulo, texto, para, por_nome, categoria) values (p_empresa, 'Seu plano venceu', 'O plano do Syncronag Maps venceu em ' || to_char(v_lim, 'DD/MM/YYYY') || '. Você continua vendo tudo, mas não lança. Fale com a gente para voltar ao normal. Nada foi apagado.', 'ADM', 'Syncronag Maps', 'pagamento'); end if;
  end if;
  return v;
end $$;
create or replace function public.contratos_andar(p_hoje date default (now() at time zone 'America/Sao_Paulo')::date) returns int language plpgsql security definer set search_path to '' as $$
declare r record; d int; n int := 0; v_dia text;
begin
  for r in select c.*, e.nome from public.empresas e join lateral (select * from public.contratos x where x.empresa = e.codigo and x.cancelado_em is null order by x.inicio desc limit 1) c on true where not e.excluida and e.codigo <> 'syncronag' loop
    begin
      perform public.contrato_andar(r.empresa, p_hoje);
      d := p_hoje - public.contrato_limite(r.empresa); v_dia := to_char(public.contrato_limite(r.empresa), 'DD/MM/YYYY');
      if d in (-60, -30, -15, -7, 1) then
        insert into public.suporte_tarefas (empresa, tipo, texto, para, chave) values (r.empresa, case when d < 0 then 'renovacao' else 'ligar' end, case when d = 1 then 'O pagamento venceu ontem' when d = -60 then 'Hora de preparar a renovação. Vence em ' || v_dia else 'Ainda não renovou. Vence em ' || v_dia end, p_hoje, r.id || ':' || d || ':' || v_dia) on conflict (chave) do nothing;
      end if;
      if d in (-30, -15, -7, 0) and r.avisado is distinct from p_hoje then
        insert into public.avisos (empresa, titulo, texto, para, por_nome, categoria) values (r.empresa, case when d = 0 then 'Seu plano vence hoje' else 'Seu plano está para vencer' end, case when d = 0 then 'O plano do Syncronag Maps vence hoje, ' || v_dia || '. Vocês têm mais 7 dias com tudo funcionando. Se já pagou, desconsidere.' else 'O plano do Syncronag Maps vai até ' || v_dia || '. Vamos conversar? Se já pagou, desconsidere.' end, 'ADM', 'Syncronag Maps', 'pagamento');
        update public.contratos set avisado = p_hoje where id = r.id; n := n + 1;
      end if;
    exception when others then raise warning 'contrato de %: %', r.empresa, sqlerrm; end;
  end loop;
  return n;
end $$;

-- contrato e parcelas
create or replace function public.contrato_salvar(p_empresa text, p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte(true); v_id uuid := (p ->> 'id')::uuid; c public.contratos; v_ini date := (p ->> 'inicio')::date; v_valor numeric := (p ->> 'valor')::numeric; v_tab numeric := (p ->> 'tabela')::numeric; v_parc jsonb := coalesce(p -> 'parcelas', '[]'); v_novo boolean;
begin
  if p_empresa = 'syncronag' or not exists (select 1 from public.empresas where codigo = p_empresa and not excluida) then raise exception 'SUPORTE_ACESSO'; end if;
  if v_ini is null or v_valor is null then raise exception 'CONTRATO_FALTA'; end if;
  if v_tab > v_valor and btrim(coalesce(p ->> 'desconto_motivo', '')) = '' then raise exception 'CONTRATO_DESCONTO'; end if;
  select * into c from public.contratos where id = v_id for update; v_novo := c.id is null;
  if not v_novo and (c.empresa <> p_empresa or c.cancelado_em is not null) then raise exception 'SUPORTE_ACESSO'; end if;
  if jsonb_array_length(v_parc) not between 1 and 12 or abs((select sum((x ->> 'valor')::numeric) from jsonb_array_elements(v_parc) x) - v_valor) > 0.009 then raise exception 'CONTRATO_PARCELAS'; end if;
  insert into public.contratos as k (id, empresa, setor, porte, plano, tabela, valor, desconto_motivo, forma, inicio, vale_ate, assinado_em, horas, bloqueia, por_nome) values (v_id, p_empresa, coalesce(p ->> 'setor', 'completo'), left(coalesce(p ->> 'porte', ''), 60), p ->> 'plano', v_tab, v_valor, left(btrim(coalesce(p ->> 'desconto_motivo', '')), 200), p ->> 'forma', v_ini, (v_ini + case p ->> 'plano' when 'anual' then interval '12 months' else interval '6 months' end)::date, (p ->> 'assinado_em')::date, (p ->> 'horas')::int, coalesce((p ->> 'bloqueia')::boolean, false) and p ->> 'assinado_em' is not null, u.nome)
    on conflict (id) do update set setor = excluded.setor, porte = excluded.porte, plano = excluded.plano, tabela = excluded.tabela, valor = excluded.valor, desconto_motivo = excluded.desconto_motivo, forma = excluded.forma, inicio = excluded.inicio, vale_ate = excluded.vale_ate, assinado_em = excluded.assinado_em, horas = excluded.horas, bloqueia = excluded.bloqueia;
  -- parcela paga não muda por aqui: primeiro se desfaz o pagamento
  if exists (select 1 from public.parcelas a where a.contrato = v_id and a.paga_em is not null and not exists (select 1 from jsonb_array_elements(v_parc) with ordinality y(x, n) where y.n = a.n and (x ->> 'valor')::numeric = a.valor and (x ->> 'vence')::date = a.vence)) then raise exception 'CONTRATO_PAGO'; end if;
  delete from public.parcelas where contrato = v_id and paga_em is null;
  insert into public.parcelas (contrato, empresa, n, vence, valor) select v_id, p_empresa, n, (x ->> 'vence')::date, (x ->> 'valor')::numeric from jsonb_array_elements(v_parc) with ordinality y(x, n) on conflict (contrato, n) do nothing;
  insert into public.clientes (empresa, porte) values (p_empresa, nullif(p ->> 'porte', '')) on conflict (empresa) do update set porte = excluded.porte;
  perform public.suporte_audita(u, case when v_novo then 'Cadastrou o contrato de ' else 'Mudou o contrato de ' end || public.empresa_nome(p_empresa));
  perform public.contrato_andar(p_empresa);
end $$;
create or replace function public.contrato_cancelar(p_id uuid, p_motivo text) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte(true); c public.contratos;
begin
  if btrim(coalesce(p_motivo, '')) = '' then raise exception 'SUPORTE_MOTIVO'; end if;
  update public.contratos set cancelado_em = (now() at time zone 'America/Sao_Paulo')::date where id = p_id and cancelado_em is null returning * into c;
  if found then perform public.suporte_audita(u, format('Encerrou o contrato de %s. Motivo: %s', public.empresa_nome(c.empresa), p_motivo)); perform public.contrato_andar(c.empresa); end if;
end $$;
create or replace function public.parcela_pagar(p_id uuid, p_em date, p_valor numeric, p_forma text, p_nota text) returns boolean language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte(true); a public.parcelas;
begin
  -- dois toques não somam duas vezes
  update public.parcelas set paga_em = coalesce(p_em, (now() at time zone 'America/Sao_Paulo')::date), pago_valor = coalesce(p_valor, valor), forma = p_forma, nota = left(btrim(coalesce(p_nota, '')), 60), por_nome = u.nome, registrado_em = now() where id = p_id and paga_em is null returning * into a;
  if not found then return false; end if;
  perform public.suporte_audita(u, format('Pagamento de %s registrado, parcela %s', public.empresa_nome(a.empresa), a.n)); perform public.contrato_andar(a.empresa); return true;
end $$;
create or replace function public.parcela_desfazer(p_id uuid, p_motivo text) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte(true); a public.parcelas;
begin
  if btrim(coalesce(p_motivo, '')) = '' then raise exception 'SUPORTE_MOTIVO'; end if;
  update public.parcelas set paga_em = null, pago_valor = null, forma = null, nota = '', por_nome = null, registrado_em = null where id = p_id and paga_em is not null returning * into a;
  if found then perform public.suporte_audita(u, format('Desfez o pagamento de %s, parcela %s. Motivo: %s', public.empresa_nome(a.empresa), a.n, p_motivo)); perform public.contrato_andar(a.empresa); end if;
end $$;
-- o ajudante segura até 3 dias, contados de hoje
create or replace function public.contrato_segurar(p_empresa text, p_dias int, p_motivo text) returns date language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte(); v_ate date := (now() at time zone 'America/Sao_Paulo')::date + p_dias; v_id uuid;
begin
  if btrim(coalesce(p_motivo, '')) = '' then raise exception 'SUPORTE_MOTIVO'; end if;
  if p_dias not between 1 and (case when public.sou_dev() then 90 else 3 end) then raise exception 'CONTRATO_DIAS'; end if;
  select id into v_id from public.contratos where empresa = p_empresa and cancelado_em is null order by inicio desc limit 1;
  if v_id is null then raise exception 'CONTRATO_FALTA'; end if;
  update public.contratos set segura_ate = v_ate, segura_motivo = left(btrim(p_motivo), 200), segura_por = u.nome where id = v_id;
  perform public.suporte_audita(u, format('Segurou o bloqueio de %s até %s. Motivo: %s', public.empresa_nome(p_empresa), to_char(v_ate, 'DD/MM/YYYY'), p_motivo)); perform public.contrato_andar(p_empresa); return v_ate;
end $$;
create or replace function public.cliente_arquivo(p_id uuid, p_empresa text, p_tipo text, p_dono uuid, p_nome text, p_dados text) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte(p_tipo <> 'atendimento');
begin
  if (select coalesce(sum(length(dados)), 0) from public.clientes_arquivos where empresa = p_empresa) > 40000000 then raise exception 'SUPORTE_LIMITE'; end if;
  insert into public.clientes_arquivos (id, empresa, tipo, dono, nome, dados, por_nome) values (p_id, p_empresa, p_tipo, p_dono, left(btrim(p_nome), 120), p_dados, u.nome) on conflict do nothing;
  perform public.suporte_audita(u, format('Anexou %s em %s', p_nome, public.empresa_nome(p_empresa)));
end $$;
create or replace function public.cliente_arquivo_tirar(p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
declare a public.clientes_arquivos; u public.perfis := public.do_suporte();
begin
  select * into a from public.clientes_arquivos where id = p_id;
  if a.id is null then return; end if;
  if a.tipo <> 'atendimento' and not public.vejo_valores() then raise exception 'SUPORTE_ACESSO'; end if;
  delete from public.clientes_arquivos where id = p_id; perform public.suporte_audita(u, format('Tirou o anexo %s de %s', a.nome, public.empresa_nome(a.empresa)));
end $$;

-- atendimentos: a nossa OS
create or replace function public.horas_usadas(p_empresa text) returns int language sql stable security definer set search_path to '' as $$
  select coalesce(sum(a.minutos), 0)::int from public.atendimentos a, lateral (select * from public.contratos c where c.empresa = p_empresa and c.cancelado_em is null order by inicio desc limit 1) c where a.empresa = p_empresa and a.conta and (a.em at time zone 'America/Sao_Paulo')::date >= c.inicio $$;
create or replace function public.atendimento_salvar(p jsonb) returns int language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte(); a public.atendimentos; v_id uuid := (p ->> 'id')::uuid; v_emp text := p ->> 'empresa'; v_min int := (p ->> 'minutos')::int; v_conta boolean := coalesce((p ->> 'conta')::boolean, true); v_horas int; v_antes int; v_depois int; v_motivo text := btrim(coalesce(p ->> 'motivo', '')); v_num int; k public.contratos;
begin
  if not exists (select 1 from public.empresas where codigo = v_emp and codigo <> 'syncronag') then raise exception 'SUPORTE_ACESSO'; end if;
  if not v_conta and btrim(coalesce(p ->> 'porque', '')) = '' then raise exception 'ATENDIMENTO_PORQUE'; end if;
  select * into a from public.atendimentos where id = v_id for update;
  if a.id is not null and a.empresa <> v_emp then raise exception 'SUPORTE_ACESSO'; end if;
  if a.id is not null and v_motivo = '' then if a.minutos = v_min and a.assunto = btrim(p ->> 'assunto') then return a.numero; end if; raise exception 'SUPORTE_MOTIVO'; end if;
  select * into k from public.contratos where empresa = v_emp and cancelado_em is null order by inicio desc limit 1; v_horas := k.horas * 60; v_antes := public.horas_usadas(v_emp);
  if a.id is null then
    insert into public.atendimentos (id, empresa, como, em, minutos, assunto, interna, conta, porque, acordo, relato, por, por_nome) values (v_id, v_emp, p ->> 'como', least(now(), coalesce((p ->> 'em')::timestamptz, now())), v_min, btrim(p ->> 'assunto'), btrim(coalesce(p ->> 'interna', '')), v_conta, case when v_conta then '' else btrim(p ->> 'porque') end, btrim(coalesce(p ->> 'acordo', '')), (p ->> 'relato')::uuid, u.id, u.nome) returning numero into v_num;
    if p ->> 'relato' is not null then update public.suporte_relatos set visto_em = coalesce(visto_em, now()) where id = (p ->> 'relato')::uuid; end if;
  else
    update public.atendimentos set como = p ->> 'como', em = least(now(), coalesce((p ->> 'em')::timestamptz, em)), minutos = v_min, assunto = btrim(p ->> 'assunto'), interna = btrim(coalesce(p ->> 'interna', '')), conta = v_conta, porque = case when v_conta then '' else btrim(p ->> 'porque') end, acordo = btrim(coalesce(p ->> 'acordo', acordo)),
      correcoes = correcoes || jsonb_build_object('em', now(), 'por', u.nome, 'motivo', left(v_motivo, 200), 'antes', jsonb_build_object('minutos', a.minutos, 'assunto', a.assunto, 'conta', a.conta, 'como', a.como, 'em', a.em)) where id = v_id returning numero into v_num;
  end if;
  v_depois := public.horas_usadas(v_emp);
  if v_horas > 0 and v_depois > v_horas and v_depois > v_antes and btrim(coalesce(p ->> 'acordo', a.acordo, '')) = '' then raise exception 'ATENDIMENTO_ACORDO'; end if;
  if v_horas > 0 and v_antes < v_horas * 0.8 and v_depois >= v_horas * 0.8 then
    perform public.avisar_adm(v_emp, 'Horas de suporte do plano', format('Já foram usados 80%% das horas de suporte do contrato: %s de %s. Falha do sistema e dúvida rápida não gastam horas.', public.horas_texto(v_depois), public.horas_texto(v_horas)), 'geral', 'Syncronag');
    insert into public.suporte_tarefas (empresa, tipo, texto, para, chave) values (v_emp, 'ligar', 'Usou 80% das horas de suporte', (now() at time zone 'America/Sao_Paulo')::date, k.id || ':80') on conflict (chave) do nothing;
  end if;
  return v_num;
end $$;
create or replace function public.horas_texto(m int) returns text language sql immutable set search_path to '' as $$ select case when m < 60 then m || ' min' else m / 60 || 'h' || lpad((m % 60)::text, 2, '0') end $$;
create or replace function public.tarefa_salvar(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte();
begin
  insert into public.suporte_tarefas (id, empresa, tipo, texto, para, responsavel, por_nome) values ((p ->> 'id')::uuid, p ->> 'empresa', p ->> 'tipo', btrim(p ->> 'texto'), (p ->> 'para')::date, (select f.id from public.perfis f where f.id = nullif(p ->> 'responsavel', '')::uuid and f.papel = 'SUPORTE'), u.nome)
    on conflict (id) do update set tipo = excluded.tipo, texto = excluded.texto, para = excluded.para, responsavel = excluded.responsavel;
end $$;
create or replace function public.tarefa_feita(p_id uuid, p_sim boolean) returns void language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte();
begin update public.suporte_tarefas set feita_em = case when p_sim then now() end, feita_por = case when p_sim then u.nome end where id = p_id; end $$;

-- os números de cada cliente, de uma vez, sem valores
create or replace function public.area_ha(g jsonb) returns numeric language sql immutable set search_path to '' as $$
  select round((sum(case when r = 1 then a else -a end) * 6371008.8 * 6371008.8 / 2 / 10000)::numeric, 2) from (
    select r, abs(sum((radians(px) - radians(ax)) * sin(radians(y)))) a from (
      select r, y, coalesce(lead(x) over w, first_value(x) over w) px, coalesce(lag(x) over w, last_value(x) over (partition by r order by n rows between unbounded preceding and unbounded following)) ax from (
        select r, n, (c ->> 0)::float8 x, (c ->> 1)::float8 y, count(*) over (partition by r) t from jsonb_array_elements(g -> 'coordinates') with ordinality q(ring, r), jsonb_array_elements(ring) with ordinality z(c, n)) i where n < t window w as (partition by r order by n)) k group by r) f $$;
create or replace function public.clientes_painel() returns json language plpgsql stable security definer set search_path to '' as $$
declare v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if public.meu_papel() is distinct from 'SUPORTE' then raise exception 'SUPORTE_ACESSO'; end if;
  return (select coalesce(json_agg(json_build_object('empresa', e.codigo, 'etapa', e.etapa, 'setor', e.setor, 'contrato', c.id is not null, 'plano', c.plano, 'porte', coalesce(nullif(c.porte, ''), k.porte), 'inicio', c.inicio, 'vale_ate', c.vale_ate, 'limite', l.d, 'prevista', case when c.id is null then '' else public.contrato_etapa(l.d, v_hoje) end, 'segura_ate', c.segura_ate, 'segura_motivo', c.segura_motivo, 'segura_por', c.segura_por, 'assinado_em', c.assinado_em, 'bloqueia', c.bloqueia, 'horas', c.horas, 'usados', public.horas_usadas(e.codigo),
      'veio_por', coalesce(k.veio_por, ''), 'cuida', k.cuida, 'cabecas_ditas', k.cabecas, 'passos', coalesce(k.passos, '{}'),
      'area', coalesce((select sum(public.area_ha(m.data -> 'geometry')) from public.maps_items m where m.empresa = e.codigo and m.kind = 'fields' and not m.deleted and m.data ->> 'arquivado' is null and jsonb_typeof(m.data -> 'geometry' -> 'coordinates') = 'array'), 0),
      'talhoes', (select count(*) from public.maps_items m where m.empresa = e.codigo and m.kind = 'fields' and not m.deleted),
      'maquinas', (select count(*) from public.ordens_equipamentos q where q.empresa = e.codigo and q.classe = 'maquina' and q.ativo),
      'cabecas', (select count(*) from public.animais a where a.empresa = e.codigo and a.baixa_em is null) + coalesce((select sum(t.cabecas) from public.lotes t where t.empresa = e.codigo and t.ativo), 0),
      'app', exists (select 1 from public.perfis p where p.empresa = e.codigo and p.aplicativo), 'dias_uso', (select count(*) from public.uso_dias d where d.empresa = e.codigo and d.dia >= coalesce(c.inicio, d.dia)))), '[]')
    from public.empresas e left join public.clientes k on k.empresa = e.codigo left join lateral (select * from public.contratos x where x.empresa = e.codigo and x.cancelado_em is null order by x.inicio desc limit 1) c on true left join lateral (select public.contrato_limite(e.codigo) d) l on true where e.codigo <> 'syncronag');
end $$;

-- aviso em grupo, com data para sair
alter table public.avisos add column if not exists grupo uuid, add column if not exists sai_em timestamptz;
drop policy if exists "ver avisos" on public.avisos;
create policy "ver avisos" on public.avisos for select using ((select public.meu_papel()) = 'SUPORTE' or (empresa = (select public.minha_empresa()) and (sai_em is null or sai_em <= now()) and (para = 'TODOS' or (select public.meu_papel()) = para)));
create or replace function public.avisos_apagar(p_grupo uuid) returns int language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte(); n int; v_t text;
begin
  if not public.sou_dev() then raise exception 'SUPORTE_ACESSO'; end if;
  select titulo into v_t from public.avisos where grupo = p_grupo limit 1;
  delete from public.avisos where grupo = p_grupo; get diagnostics n = row_count;
  if n > 0 then perform public.suporte_audita(u, format('Apagou o aviso em grupo "%s", de %s clientes', v_t, n)); end if;
  return n;
end $$;

-- tudo o que é do cliente que saiu, como o contrato promete. É a cópia da madrugada, os mapas e a gestão
create or replace function public.dados_do_cliente(p_empresa text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare u public.perfis := public.do_suporte();
begin
  if not public.sou_dev() or p_empresa = 'syncronag' then raise exception 'SUPORTE_ACESSO'; end if;
  perform public.copiar_gestao(p_empresa); perform public.suporte_audita(u, 'Baixou todos os dados de ' || public.empresa_nome(p_empresa));
  return jsonb_build_object('empresa', (select to_jsonb(e) - 'observacoes' - 'etapa' - 'etapa_desde' - 'adm_edita' from public.empresas e where codigo = p_empresa), 'mapas', (select coalesce(jsonb_agg(jsonb_build_object('tipo', kind, 'dados', data)), '[]') from public.maps_items where empresa = p_empresa and not deleted), 'locais', (select coalesce(jsonb_agg(jsonb_build_object('tipo', kind, 'dados', data)), '[]') from public.maps_plugin_items where empresa = p_empresa and not deleted), 'gestao', (select dados from public.copias_gestao where empresa = p_empresa order by id desc limit 1));
end $$;

-- só consulta: vê tudo e não lança. Trator que começou termina, e ocorrência, pintura e o que foi lançado antes sempre entram
create or replace function public.consulta_desde() returns date language sql stable security definer set search_path to '' as $$ select e.etapa_desde from public.perfis p join public.empresas e on e.codigo = p.empresa where p.id = (select auth.uid()) and p.papel <> 'SUPORTE' and e.etapa in ('consulta', 'bloqueado') $$;
create or replace function public.contrato_trava() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_desde date := public.consulta_desde();
begin
  if v_desde is null or pg_trigger_depth() > 1 or current_setting('app.antes', true) = '1' then return null; end if;
  -- desenho e anotação feitos sem sinal não dizem a hora: três dias para chegarem
  if tg_argv[0] = 'espera' and v_desde > (now() at time zone 'America/Sao_Paulo')::date - 3 then return null; end if;
  -- o operador fecha o que já tinha começado
  if tg_argv[0] = 'fecha' and (tg_op = 'UPDATE' or tg_table_name <> 'ordens') and public.meu_papel() = 'TECNICO' then return null; end if;
  raise exception 'SO_CONSULTA';
end $$;
do $x$ declare t text; begin
  foreach t in array array['maps_items', 'maps_plugin_items', 'anotacoes'] loop execute format('drop trigger if exists contrato_trava on public.%I; create trigger contrato_trava before insert or update or delete on public.%I for each statement execute function public.contrato_trava(''espera'')', t, t); end loop;
  foreach t in array array['ordens', 'ordens_dias', 'ordens_produtos', 'ordens_custos', 'estoque_movimentos', 'estoque_itens'] loop execute format('drop trigger if exists contrato_trava on public.%I; create trigger contrato_trava before insert or update or delete on public.%I for each statement execute function public.contrato_trava(''fecha'')', t, t); end loop;
  foreach t in array array['ordens_funcionarios', 'ordens_equipamentos', 'ordens_salarios', 'colheitas', 'solo_laudos', 'solo_tratos', 'toneis', 'tonel_movimentos', 'tonel_vendas', 'armazens', 'armazens_fichas', 'animais', 'animais_eventos', 'lotes', 'pecuaria_custos', 'pecuaria_equipe', 'pecuaria_giros', 'pecuaria_fotos', 'ordenhas', 'rotinas', 'rotinas_feitas', 'contas'] loop execute format('drop trigger if exists contrato_trava on public.%I; create trigger contrato_trava before insert or update or delete on public.%I for each statement execute function public.contrato_trava('''')', t, t); end loop;
  execute 'drop trigger if exists contrato_trava on public.servicos; create trigger contrato_trava before insert or delete on public.servicos for each statement execute function public.contrato_trava('''')';
end $x$;
-- bloqueada pelo contrato: o aplicativo mostra o telefone, e a ocorrência continua entrando
create or replace function public.minha_etapa() returns json language sql stable security definer set search_path to '' as $$ select json_build_object('etapa', e.etapa, 'chefia', p.papel = 'ADM', 'empresa', e.nome) from public.perfis p join public.empresas e on e.codigo = p.empresa where p.id = (select auth.uid()) and p.ativo and not e.excluida and (p.vence_em is null or p.vence_em > now()) and e.etapa = 'bloqueado' and public.sessao_ok() $$;

revoke all on function public.portes_lista(), public.portes_salvar(jsonb), public.cliente_salvar(text, jsonb), public.cliente_contatos(text, jsonb), public.setor_mudar(text, text), public.contrato_salvar(text, jsonb), public.contrato_cancelar(uuid, text), public.parcela_pagar(uuid, date, numeric, text, text), public.parcela_desfazer(uuid, text), public.contrato_segurar(text, int, text), public.cliente_arquivo(uuid, text, text, uuid, text, text), public.cliente_arquivo_tirar(uuid), public.atendimento_salvar(jsonb), public.tarefa_salvar(jsonb), public.tarefa_feita(uuid, boolean), public.clientes_painel(), public.avisos_apagar(uuid), public.dados_do_cliente(text), public.minha_etapa() from public, anon;
grant execute on function public.portes_lista(), public.portes_salvar(jsonb), public.cliente_salvar(text, jsonb), public.cliente_contatos(text, jsonb), public.setor_mudar(text, text), public.contrato_salvar(text, jsonb), public.contrato_cancelar(uuid, text), public.parcela_pagar(uuid, date, numeric, text, text), public.parcela_desfazer(uuid, text), public.contrato_segurar(text, int, text), public.cliente_arquivo(uuid, text, text, uuid, text, text), public.cliente_arquivo_tirar(uuid), public.atendimento_salvar(jsonb), public.tarefa_salvar(jsonb), public.tarefa_feita(uuid, boolean), public.clientes_painel(), public.avisos_apagar(uuid), public.dados_do_cliente(text), public.minha_etapa() to authenticated;
revoke all on function public.setor_ligar(text, text), public.contrato_limite(text), public.contrato_andar(text, date), public.contratos_andar(date), public.horas_usadas(text), public.consulta_desde(), public.contrato_trava() from public, anon, authenticated;
grant execute on function public.setor_ligar(text, text) to service_role;

CREATE OR REPLACE FUNCTION public.meu_perfil()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select json_build_object('id', p.id, 'empresa', p.empresa, 'empresaNome', e.nome, 'login', p.login, 'nome', p.nome, 'papel', p.papel, 'funcao', p.funcao, 'trocarSenha', p.trocar_senha,
    'jeito', e.jeito, 'setor', e.setor, 'parada', case when e.etapa = 'consulta' then 'consulta' end, 'planoAte', case when p.papel = 'ADM' and e.etapa in ('tolerancia', 'consulta') then public.contrato_limite(e.codigo) end, 'opera', p.opera, 'principal', e.principal, 'telefone', p.telefone, 'aceitarTermos', p.funcao in ('ADM', 'DIRETOR') and (p.aceitou_em is null or p.aceitou_em < '2026-12-30 20:00:00+00'), 'venceEm', p.vence_em,
    'editaMapa', p.papel = 'EDITOR' or (p.papel = 'ADM' and e.adm_edita),
    'logo', (select extract(epoch from l.alterado_em)::bigint from public.empresas_logo l where l.empresa = p.empresa),
    'plugins', (select coalesce(json_agg(g.plugin order by g.plugin), '[]'::json) from public.plugins g where g.empresa = p.empresa and g.status = 'ativo'))
  from public.perfis p join public.empresas e on e.codigo = p.empresa
  where p.id = (select auth.uid()) and p.ativo and (p.vence_em is null or p.vence_em > now()) and e.ativa and not e.excluida and public.sessao_ok()
$function$;

CREATE OR REPLACE FUNCTION public.avisar_vencimentos()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f record; n int := 0; hoje date := (now() at time zone 'America/Sao_Paulo')::date; d int;
begin
  begin perform public.contratos_andar(); exception when others then raise warning 'contratos: %', sqlerrm; end;
  for f in select x.*, to_char(x.vence_em, 'DD/MM/YYYY') dia_br from public.financeiro x join public.empresas e on e.codigo = x.empresa
    where x.avisar and not exists (select 1 from public.contratos k where k.empresa = x.empresa and k.cancelado_em is null) and x.vence_em is not null and e.ativa and not e.excluida and x.ultimo_aviso is distinct from hoje loop
    d := hoje - f.vence_em;
    if not d = any (f.dias) then continue; end if;
    insert into public.avisos (empresa, titulo, texto, para, por_nome, categoria) values (f.empresa,
      case when d < 0 then 'Vencimento próximo' when d = 0 then 'Vencimento hoje' else 'Pagamento em atraso' end,
      case when d < 0 then 'O pagamento do Syncronag Maps vence em ' || f.dia_br || '. Se já pagou, desconsidere este aviso.'
           when d = 0 then 'O pagamento do Syncronag Maps vence hoje, ' || f.dia_br || '. Se já pagou, desconsidere este aviso.'
           else 'O pagamento do Syncronag Maps venceu em ' || f.dia_br || '. Regularize para evitar o bloqueio do acesso. Se já pagou, desconsidere este aviso.' end,
      'ADM', 'Syncronag Maps', 'pagamento');
    update public.financeiro set ultimo_aviso = hoje where empresa = f.empresa;
    n := n + 1;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.ocorrencia_abrir(p_id uuid, p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u public.perfis; s public.servicos; o public.ordens; m public.ordens_equipamentos; v_em timestamptz; v_grav text; v_onde text; v_texto text;
begin
  select * into u from public.perfis where id = auth.uid();
  if (public.minha_empresa() is null and public.minha_etapa() is null) or u.funcao = 'VISITANTE' or not exists (select 1 from public.plugins g where g.empresa = u.empresa and g.plugin = 'servico' and g.status = 'ativo') then raise exception 'SERVICO_ACESSO'; end if;
  if exists (select 1 from public.ocorrencias where id = p_id) then return 'ok'; end if;
  v_em := least(now(), greatest(coalesce((p ->> 'em')::timestamptz, now()), now() - interval '10 days'));
  v_grav := case when p ->> 'motivo' = 'acidente' then 'acidente' when (p ->> 'seria')::boolean then 'seria' else 'simples' end;
  select * into s from public.servicos where id = (p ->> 'servico')::uuid and empresa = u.empresa;
  select * into o from public.ordens where id = s.ordem and empresa = u.empresa;
  select * into m from public.ordens_equipamentos where empresa = u.empresa and classe = 'maquina' and id = coalesce((p ->> 'maquina')::uuid, o.maquina);
  -- a anterior ficou esquecida: uma aberta de cada vez
  update public.ocorrencias set fim_em = greatest(inicio_em, v_em), fim_por = u.nome, mudou_em = now() where pessoa = u.id and fim_em is null and gravidade <> 'acidente' and v_grav <> 'acidente';
  insert into public.ocorrencias (id, empresa, motivo, gravidade, texto, parado, servico, ordem, maquina, maquina_nome, campo, local, pessoa, pessoa_nome, inicio_em)
    values (p_id, u.empresa, p ->> 'motivo', v_grav, nullif(left(btrim(coalesce(p ->> 'texto', '')), 300), ''), coalesce((p ->> 'parado')::boolean, true), s.id, o.id, m.id, coalesce(m.nome, ''), coalesce(s.campo, p ->> 'campo'), coalesce(s.local, nullif(left(btrim(coalesce(p ->> 'local', '')), 60), '')), u.id, u.nome, v_em);
  v_onde := case when s.id is not null then ', ' || public.onde(u.empresa, s.campo, s.local) else '' end;
  v_texto := format('%s%s, %s%s%s. Aberta por %s às %s.', public.ocorrencia_nome(p ->> 'motivo'), case when v_grav = 'seria' then ' (séria)' else '' end, coalesce(nullif(m.nome, ''), 'sem máquina'), v_onde, coalesce(', OS ' || o.numero, ''), u.nome, to_char(v_em at time zone 'America/Sao_Paulo', 'HH24:MI'));
  perform public.solo_audita('acesso', 'Ocorrência: ' || v_texto);
  perform public.avisar_editor(u.empresa, case when v_grav = 'acidente' then 'Acidente' else 'Ocorrência' end, v_texto, u.nome);
  perform public.avisar_adm(u.empresa, case when v_grav = 'acidente' then 'Acidente' else 'Ocorrência' end, v_texto, case when v_grav = 'acidente' then 'urgente' else 'geral' end, u.nome);
  return 'ok';
end $function$;

CREATE OR REPLACE FUNCTION public.registrar_uso(p_versao text, p_aplicativo boolean)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into public.uso_dias select e, (now() at time zone 'America/Sao_Paulo')::date from public.minha_empresa() e where e is not null and e <> 'syncronag' on conflict do nothing;
  update public.perfis set visto_em = now(), versao = p_versao, aplicativo = p_aplicativo
  where id = (select auth.uid()) and p_versao ~ '^[0-9.]{1,20}$' and public.minha_empresa() is not null
    and (visto_em is null or visto_em < now() - interval '1 hour' or versao is distinct from p_versao or aplicativo is distinct from p_aplicativo)
$function$;
