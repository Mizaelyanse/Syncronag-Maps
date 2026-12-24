-- Roda a limpeza das exclusões vencidas todo dia às 3h17 de Brasília. Rodar depois de 005.
create extension if not exists pg_cron;
select cron.schedule('limpar-exclusoes', '17 6 * * *', 'select public.limpar_exclusoes()');
