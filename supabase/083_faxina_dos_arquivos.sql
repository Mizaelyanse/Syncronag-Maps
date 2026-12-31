-- Todo dia, 4h17 em Brasília: o banco chama a faxina da área de arquivos.
create extension if not exists pg_net;
select cron.schedule('faxina-dos-arquivos', '17 7 * * *', $$select net.http_post(url := 'https://wjsozvqqqiszxqzwhocm.supabase.co/functions/v1/arquivos', body := '{}'::jsonb)$$);
