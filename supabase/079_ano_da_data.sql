-- "26" digitado no ano virava o ano 0026, e o lançamento sumia dos relatórios. A tela já pergunta; aqui o servidor também recusa.
do $$ declare t text; begin
  foreach t in array array['ordens', 'estoque_movimentos', 'tonel_movimentos', 'ordenhas'] loop
    if not exists (select 1 from pg_constraint where conname = t || '_ano' and conrelid = ('public.' || t)::regclass) then
      execute format('alter table public.%I add constraint %I check (data >= date ''2000-01-01'')', t, t || '_ano');
    end if;
  end loop;
end $$;
