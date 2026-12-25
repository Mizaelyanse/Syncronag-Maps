-- Confere os prazos de teste de hora em hora. Rodar depois de 036.
select cron.schedule('encerrar-testes', '4 * * * *', 'select public.encerrar_testes()');
