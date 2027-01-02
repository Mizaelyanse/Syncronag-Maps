import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cloud, every } from '../cloud';
import { hasPlugin } from '../pluginCatalog';
import { canEdit } from '../roles';
import type { User } from '../session';

import { cached, withKept, type Kept } from './outbox';
export * from './heads';
import type { Animal, Lot } from './heads';

export type Turn = { id: string; curral: string; de: string | null; para: string; quantidade: number };
export type Herd = ReturnType<typeof useHerd>;
/** Animais e lotes da empresa, ao vivo. O operador recebe só se o Escritório o liberou. */
export function useHerd(user: User | null, /** Lançado neste celular e ainda não enviado. */ queue: Kept[]) {
  const able = !!user && !!cloud && hasPlugin(user, 'pecuaria'), boss = able && (user!.papel === 'ADM' || user!.papel === 'EDITOR'), worker = able && (user!.funcao === 'OPERADOR' || user!.funcao === 'TECNICO');
  const [crew, setCrew] = useState(false), [animals, setAnimals] = useState<Animal[]>([]), [lots, setLots] = useState<Lot[]>([]), [ready, setReady] = useState(false), /** Entrou, mas não está liberado. */ [denied, setDenied] = useState(false), on = boss || (worker && crew), wait = useRef(0), loadRef = useRef<() => void>(() => {}), seen = useRef(''), [turn, setTurn] = useState<Turn | null>(null), /** Um giro acabou de acontecer, aqui ou em outro aparelho. */ showTurn = useCallback((t: Turn) => { if (seen.current !== t.id) { seen.current = t.id; setTurn(t); } }, []);
  const load = useCallback(async () => {
    if (!able) return;
    // sinal fraco: tenta de novo logo, em vez de esperar os dois minutos
    const again = () => { clearTimeout(wait.current); wait.current = window.setTimeout(() => loadRef.current(), 5000); };
    if (worker) { const data = await cached<unknown[]>('equipe', () => cloud!.from('pecuaria_equipe').select('usuario').eq('usuario', user!.id)); if (!data) return again(); setCrew(data.length > 0); setDenied(!data.length); if (!data.length) return; }
    else if (!boss) return;
    const [a, l] = await Promise.all([cached<Animal[]>('animais', async () => ({ error: null, data: await every<Animal>((from, to) => cloud!.from('animais').select('id,curral,area,lote,numero,oficial,nome,especie,raca,sexo,nascimento,mae,pai,pai_nome,peso,saude,prenhe,parto_previsto,leite,carencia_ate,carne_ate,observacao,situacao,baixa_em').eq('situacao', 'ativo').order('id').range(from, to)) })), cached<Lot[]>('lotes', () => cloud!.from('lotes').select('id,curral,area,nome,especie,cabecas,fora,carencia_ate,carne_ate,ativo').order('nome'))]);
    if (a) setAnimals(a.sort((x, y) => x.numero.localeCompare(y.numero, 'pt-BR', { numeric: true })));
    if (l) setLots(l);
    if (a && l) setReady(true); else again();
  }, [able, boss, worker, user?.id]);
  loadRef.current = load;
  const known = useRef(new Set<string>());
  known.current = useMemo(() => new Set([...animals, ...lots].map((x) => x.id)), [animals, lots]);
  useEffect(() => {
    if (!able || (!boss && !worker)) { setDenied(able); setAnimals([]); setLots([]); return; }
    load();
    // mudar um lote mexe em vários animais de uma vez: busca uma vez só
    const soon = () => { clearTimeout(wait.current); wait.current = window.setTimeout(load, 500); }, mine = { schema: 'public', filter: `empresa=eq.${user!.empresa}` };
    const live = cloud!.channel(`pecuaria:${user!.id}`).on('postgres_changes', { event: '*', table: 'animais', ...mine }, soon).on('postgres_changes', { event: '*', table: 'lotes', ...mine }, soon)
      .on('postgres_changes', { event: 'INSERT', table: 'pecuaria_giros', ...mine }, (e) => { showTurn(e.new as Turn); soon(); })
      // a exclusão só traz o código, e chega a de todas as fazendas: aqui só vale a desta
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'animais' }, ({ old }: any) => { if (known.current.has(old?.id)) soon(); }).on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'lotes' }, ({ old }: any) => { if (known.current.has(old?.id)) soon(); }).subscribe();
    const wake = () => { if (document.visibilityState === 'visible') load(); }, tick = setInterval(wake, 120000);
    document.addEventListener('visibilitychange', wake);
    return () => { cloud!.removeChannel(live); clearTimeout(wait.current); clearInterval(tick); document.removeEventListener('visibilitychange', wake); };
  }, [able, boss, worker, load]);
  const shown = useMemo(() => withKept(animals, lots, queue), [animals, lots, queue]);
  useEffect(() => { const f = () => { loadRef.current(); }; addEventListener('syncronag:curral-chegou', f); return () => removeEventListener('syncronag:curral-chegou', f); }, []);
  return useMemo(() => ({ /** Plugin ativo para quem edita ou assiste, ou operador liberado. */ on, able, ready, denied, animals: shown.animals, lots: shown.lots, load, turn, showTurn, /** Cadastra e corrige. */ manage: boss && canEdit(user!), /** Lança o dia a dia. */ launch: (boss && canEdit(user!)) || (worker && crew), /** Vê dinheiro. */ money: boss }), [on, able, ready, denied, shown, load, turn, showTurn, boss, worker, crew, user]);
}

export const herdFail = (e: { message: string } | null) => {
  if (!e) return;
  const m = e.message, n = (k: string) => m.match(new RegExp(`${k}\\|([^"|]*)`))?.[1]?.trim(), short = m.match(/ESTOQUE_FALTA\|([^|]*)\|([^|]*)\|([^|"]*)/), say: Record<string, string> = {
    animais_oficial: 'Este número oficial já é de outro animal.', animais_numero: 'Já existe um animal desta espécie com este número.', lotes_nome: 'Já existe um lote com este nome neste curral.', PEC_ACESSO: 'Você não tem permissão para isto. Fale com o Escritório.', PEC_CURRAL: 'O curral ainda não chegou ao servidor. Espere alguns segundos e tente de novo.', lotes_cabecas_check: 'Confira a quantidade de cabeças.', PEC_LOTE: 'Este lote não está neste curral.', PEC_SUMIU: 'Este animal ou lote não está mais ativo.', PEC_DATA: 'Confira a data.', PEC_MAE: 'Confira o número da mãe.', PEC_PAI: 'Confira o pai: ele precisa ser um macho do rebanho.', PEC_CHEGADA: 'Já está anotado de onde este animal veio. Exclua o registro antigo para trocar.', PEC_LIMITE: 'O cadastro chegou ao limite. Fale com o suporte.',
    PEC_VAZIO: 'O lote está vazio. Escolha os animais dele primeiro.', PEC_ESPECIE: 'O animal e o lote são de espécies diferentes. Escolha um lote da mesma espécie.',
    PEC_HISTORICO: 'Já tem histórico, então não pode ser excluído. Use a baixa ou encerre o lote.', PEC_CHEIO: 'Ainda há animais neste lote. Mude ou dê baixa antes de encerrar.', PEC_TEXTO: 'Escreva o que foi.', PEC_RECEITA: 'Informe o veterinário e o que foi receitado.', PEC_ESTOQUE: 'Escolha uma medicação cadastrada no Estoque.', PEC_TANQUE: 'Escolha o tanque de leite.', PEC_VALOR: 'Confira os valores.', PEC_MUDOU: 'Estes animais já mudaram de lugar em outro aparelho. Confira e tente de novo.', PEC_LUGAR: 'Escolha outra área para receber os animais. Se ela é nova, espere alguns segundos.', TONEL_DESTINO: 'Escolha o lote ou o curral.', TONEL_ACESSO: 'Você não tem permissão para isto. Fale com o Escritório.', TONEL_SUMIU: 'Este tonel foi excluído.',
  };
  if (n('PEC_OFICIAL')) throw new Error(`Este número oficial já é do animal ${n('PEC_OFICIAL')}.`);
  throw new Error(short ? `Não há ${short[1]} suficiente: o estoque tem ${short[2].replace('.', ',')} ${short[3].trim()}.` : n('PEC_CABECAS') ? `O lote tem ${n('PEC_CABECAS')} cabeças sem cadastro.` : n('PEC_CARENCIA') ? `Em carência, o leite não pode ir para o tanque: ${n('PEC_CARENCIA')}.` : n('TONEL_FALTA') ? `Só tem ${n('TONEL_FALTA')} kg.` : n('TONEL_CHEIO') ? `Não cabe no tanque. Só cabem mais ${n('TONEL_CHEIO')} kg.` : Object.entries(say).find(([k]) => m.includes(k))?.[1] ?? 'Não consegui gravar. Verifique a internet e tente de novo.');
};
