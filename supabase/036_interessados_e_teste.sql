-- Pedido de acesso feito na página de vendas, e prazo de teste da empresa. Rodar depois de 035.
begin;
-- quem pede não está logado: o servidor grava, só o suporte lê
create table public.interessados (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(nome) between 1 and 80),
  telefone text not null check (telefone ~ '^[0-9]{10,13}$'),
  fazenda text not null check (length(fazenda) between 1 and 80),
  cidade text not null check (length(cidade) between 1 and 80),
  area text not null check (area in ('ate-100', '100-500', '500-2000', 'mais-2000')),
  mensagem text not null default '' check (length(mensagem) <= 600),
  origem text not null,
  em timestamptz not null default now(),
  vezes int not null default 1,
  status text not null default 'aberto' check (status in ('aberto', 'atendido', 'recusado')),
  empresa text references public.empresas (codigo) on delete set null,
  respondido_por text,
  respondido_em timestamptz
);
create index interessados_abertos on public.interessados (status, em desc);
create index interessados_origem on public.interessados (origem, em desc);
create index interessados_empresa on public.interessados (empresa);
alter table public.interessados enable row level security;
revoke all on public.interessados from anon, authenticated;
grant select (id, nome, telefone, fazenda, cidade, area, mensagem, em, vezes, status, empresa, respondido_por, respondido_em) on public.interessados to authenticated;
grant select, insert, update, delete on public.interessados to service_role;
create policy "suporte vê interessados" on public.interessados for select to authenticated using ((select public.meu_papel()) = 'SUPORTE');
alter publication supabase_realtime add table public.interessados;

-- último dia do teste. Vazio é cliente. Vencido, a empresa fica bloqueada, e nada é apagado
alter table public.empresas add column teste_ate date, add column teste_avisado date;
create function public.encerrar_testes() returns void language plpgsql security definer set search_path = '' as $$
declare e record; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date; v_hora int := extract(hour from now() at time zone 'America/Sao_Paulo');
begin
  for e in update public.empresas set ativa = false where ativa and not excluida and teste_ate < v_hoje and codigo <> 'syncronag' returning codigo loop
    insert into public.auditoria (empresa, por_nome, papel, tipo, alvo) values (e.codigo, 'Sistema', 'SUPORTE', 'acesso', 'Prazo de teste terminou. Empresa bloqueada');
  end loop;
  if v_hora >= 8 then
    for e in update public.empresas set teste_avisado = v_hoje where ativa and not excluida and teste_ate - v_hoje in (3, 1) and teste_avisado is distinct from v_hoje returning codigo, teste_ate loop
      insert into public.avisos (empresa, titulo, texto, para, categoria, por_nome) values (e.codigo, 'Seu teste está terminando',
        'O teste do Syncronag Maps vai até ' || to_char(e.teste_ate, 'DD/MM/YYYY') || '. Para continuar, fale com a nossa equipe. Tudo que você cadastrou fica guardado.', 'ADM', 'geral', 'Syncronag');
    end loop;
  end if;
  -- dados de contato de quem já foi respondido não ficam para sempre
  delete from public.interessados where coalesce(respondido_em, em) < now() - interval '180 days';
end $$;
revoke execute on function public.encerrar_testes() from public, anon, authenticated;
commit;
