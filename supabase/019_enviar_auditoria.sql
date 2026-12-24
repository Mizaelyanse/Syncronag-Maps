-- Auditoria com selo enviada pelo WhatsApp: o cliente diz para onde, e o suporte marca quando enviou. Rodar depois de 018.
begin;
alter table public.pedidos add column whatsapp text not null default '' check (whatsapp ~ '^[0-9]{0,13}$'), add column selo text;
commit;
