-- A 1.29.0 pedia a foto num endereço que não existe. Com outro nome, ela não acha a chave e continua como estava; da 1.29.1 em diante, sim. Rodar depois de 028.
begin;
alter function public.satelite_chave() rename to satelite_atual;
commit;
