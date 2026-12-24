-- Financeiro dos clientes, só para o suporte. Rodar depois de 009.
begin;

create table public.financeiro (
  empresa text primary key references public.empresas (codigo) on delete cascade,
  plano text not null default '' check (length(plano) <= 60),
  valor numeric(12, 2) check (valor >= 0),
  periodo text not null default 'mensal' check (periodo in ('mensal', 'anual')),
  vence_em date,
  -- dia do vencimento, para 31/01 voltar a ser 31 em março
  dia int check (dia between 1 and 31),
  avisar boolean not null default false,
  dias int[] not null default '{-5,1,7}',
  ultimo_aviso date
);
create table public.pagamentos (
  id bigint generated always as identity primary key,
  empresa text not null references public.empresas (codigo) on delete cascade,
  referente date not null,
  valor numeric(12, 2),
  em timestamptz not null default now(),
  por_nome text not null
);
create index pagamentos_empresa on public.pagamentos (empresa, em desc);
alter table public.financeiro enable row level security;
alter table public.pagamentos enable row level security;
revoke all on public.financeiro, public.pagamentos from anon, authenticated;
grant select on public.financeiro, public.pagamentos to authenticated;
grant select, insert, update, delete on public.financeiro, public.pagamentos to service_role;
create policy "suporte vê financeiro" on public.financeiro for select to authenticated using ((select public.meu_papel()) = 'SUPORTE');
create policy "suporte vê pagamentos" on public.pagamentos for select to authenticated using ((select public.meu_papel()) = 'SUPORTE');

-- só avisa: bloquear continua sendo decisão de uma pessoa
create function public.avisar_vencimentos() returns int language plpgsql security definer set search_path = '' as $$
declare f record; n int := 0; hoje date := (now() at time zone 'America/Sao_Paulo')::date; d int;
begin
  for f in select x.*, to_char(x.vence_em, 'DD/MM/YYYY') dia_br from public.financeiro x join public.empresas e on e.codigo = x.empresa
    where x.avisar and x.vence_em is not null and e.ativa and not e.excluida and x.ultimo_aviso is distinct from hoje loop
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
end $$;
revoke execute on function public.avisar_vencimentos() from public, anon, authenticated;

commit;
