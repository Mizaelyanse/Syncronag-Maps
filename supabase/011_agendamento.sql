-- Cópias de madrugada (2h43 de Brasília) e avisos de vencimento de manhã (8h23). Rodar depois de 010.
select cron.schedule('rotina-diaria', '43 5 * * *', 'select public.rotina_diaria()');
select cron.schedule('avisar-vencimentos', '23 11 * * *', 'select public.avisar_vencimentos()');
