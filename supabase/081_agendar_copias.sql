-- Todo dia, 9h37 em Brasília. Só entra depois que o aplicativo com o botão Guardar cópia completa estiver no ar.
select cron.schedule('copias-e-fotos', '37 12 * * *', 'select public.fotos_vencer(); select public.backup_lembrar()');
