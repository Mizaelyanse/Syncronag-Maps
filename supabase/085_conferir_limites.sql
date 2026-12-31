-- De hora em hora: quem está perto do limite, quem passou e quem já voltou.
select cron.schedule('conferir-limites', '34 * * * *', 'select public.limites_todas()');
