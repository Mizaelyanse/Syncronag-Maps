-- Recado do Editor para o operador, lido antes de iniciar o serviço. Rodar depois de 041.
begin;
alter table public.servicos add column recado text check (length(recado) between 1 and 300);
CREATE OR REPLACE FUNCTION public.servico_programar(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_empresa text := public.minha_empresa(); v_numero text; v_campo text := p ->> 'campo'; v_geo jsonb;
begin
  if v_empresa is null or not coalesce(public.meu_papel() in ('ADM', 'EDITOR'), false) or not public.plugin_ativo('servico') then raise exception 'SERVICO_ACESSO'; end if;
  select data -> 'geometry', data ->> 'number' into v_geo, v_numero from public.maps_items where empresa = v_empresa and kind = 'fields' and id = v_campo and not deleted;
  if v_geo is null then raise exception 'SERVICO_TALHAO'; end if;
  if (select count(*) from public.servicos where empresa = v_empresa and status <> 'feito') >= 300 then raise exception 'SERVICO_LIMITE'; end if;
  if exists (select 1 from public.servicos where empresa = v_empresa and campo = v_campo and tipo = p ->> 'tipo' and p ->> 'ordem' is null and status <> 'feito' and id <> (p ->> 'id')::uuid) then raise exception 'SERVICO_REPETIDO|%', v_numero; end if;
  if p ->> 'operador' is not null and not exists (select 1 from public.perfis where id = (p ->> 'operador')::uuid and empresa = v_empresa and ativo and funcao in ('OPERADOR', 'TECNICO')) then raise exception 'SERVICO_OPERADOR'; end if;
  if p ->> 'ordem' is not null and not exists (select 1 from public.ordens where id = (p ->> 'ordem')::uuid and empresa = v_empresa) then raise exception 'SERVICO_ACESSO'; end if;
  insert into public.servicos (id, empresa, campo, safra, tipo, cultura, largura, contorno, dia, operador, ordem, nome, recado)
    values ((p ->> 'id')::uuid, v_empresa, v_campo, p ->> 'safra', p ->> 'tipo', case when p ->> 'tipo' = 'plantio' then p ->> 'cultura' end, (p ->> 'largura')::numeric, v_geo, coalesce((p ->> 'dia')::date, current_date), (p ->> 'operador')::uuid, (p ->> 'ordem')::uuid, nullif(left(btrim(coalesce(p ->> 'nome', '')), 60), ''), nullif(left(btrim(coalesce(p ->> 'recado', '')), 300), ''))
    on conflict (id) do nothing;
  if found then perform public.solo_audita('acesso', format('Programou %s no talhão %s', coalesce(nullif(left(btrim(coalesce(p ->> 'nome', '')), 60), ''), public.servico_nome(p ->> 'tipo')), v_numero)); end if;
end $function$;
commit;
