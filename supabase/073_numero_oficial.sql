-- O número oficial do gado, separado do número do brinco da fazenda. O sistema guarda, e não envia ao governo.
alter table public.animais add column if not exists oficial text not null default '' check (length(oficial) <= 30);
comment on column public.animais.oficial is 'Identificação individual oficial. Não se repete na empresa, nem depois da venda.';
create unique index if not exists animais_oficial on public.animais (empresa, oficial) where oficial <> '';
grant insert (oficial), update (oficial) on public.animais to authenticated;

CREATE OR REPLACE FUNCTION public.animais_registro()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_curral text; v_que text;
begin
  if auth.uid() is null or current_setting('app.pecuaria', true) = '1' then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if exists (select 1 from public.animais_eventos where animal = old.id) or exists (select 1 from public.ordenhas where animal = old.id) then raise exception 'PEC_HISTORICO'; end if;
    perform public.solo_audita('excluiu', 'Animal ' || old.numero); return old;
  end if;
  new.numero := btrim(new.numero); new.nome := btrim(new.nome); new.raca := btrim(new.raca);
  new.oficial := upper(regexp_replace(coalesce(new.oficial, ''), '[^0-9A-Za-z]', '', 'g'));
  if new.oficial <> '' and (tg_op = 'INSERT' or new.oficial <> old.oficial) then
    select a.numero || case when a.nome <> '' then ', ' || a.nome else '' end || case when a.situacao <> 'ativo' then ' (já saiu do rebanho)' else '' end into v_que from public.animais a where a.empresa = new.empresa and a.oficial = new.oficial and a.id <> new.id;
    if found then raise exception 'PEC_OFICIAL|%', v_que; end if;
  end if;
  if new.nascimento > current_date + 1 then raise exception 'PEC_DATA'; end if;
  if new.mae is not null and (new.mae = new.id or not exists (select 1 from public.animais where id = new.mae and empresa = new.empresa and sexo = 'F')) then raise exception 'PEC_MAE'; end if;
  if tg_op = 'INSERT' or (new.curral, new.lote) is distinct from (old.curral, old.lote) then
    v_curral := public.curral_nome(new.empresa, new.curral);
    if v_curral is null then raise exception 'PEC_CURRAL'; end if;
    if new.lote is not null and not exists (select 1 from public.lotes where id = new.lote and empresa = new.empresa and curral = new.curral and ativo) then raise exception 'PEC_LOTE'; end if;
  end if;
  if new.lote is not null and (tg_op = 'INSERT' or (new.lote, new.especie) is distinct from (old.lote, old.especie)) and not exists (select 1 from public.lotes where id = new.lote and especie in (new.especie, 'outro')) then raise exception 'PEC_ESPECIE'; end if;
  if new.sexo = 'M' then new.leite := false; new.prenhe := false; new.parto_previsto := null; end if;
  -- quem entra em um lote vai para onde o lote está; depois, o giro pode mudar o lugar
  if new.lote is not null and (tg_op = 'INSERT' or new.lote is distinct from old.lote) and exists (select 1 from public.lotes where id = new.lote and area is not null) then new.area := null; end if;
  if tg_op = 'INSERT' then
    if (select count(*) from public.animais where empresa = new.empresa) >= 20000 then raise exception 'PEC_LIMITE'; end if;
    perform public.solo_audita('criou', format('Animal %s, %s', new.numero, v_curral));
  elsif new is distinct from old then
    v_que := case when new.numero <> old.numero then ', agora ' || new.numero when new.oficial <> old.oficial then case when new.oficial = '' then ', sem número oficial' else ', número oficial ' || new.oficial end when new.curral <> old.curral then ', foi para ' || v_curral when new.lote is distinct from old.lote then coalesce(', foi para o lote ' || (select nome from public.lotes where id = new.lote), ', saiu do lote') else '' end;
    perform public.solo_audita('alterou', 'Animal ' || old.numero || v_que);
  end if;
  return new;
end $function$;
