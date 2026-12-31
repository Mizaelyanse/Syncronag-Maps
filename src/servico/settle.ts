import { useEffect, useLayoutEffect, useRef, useState } from 'react';

type Said = { key: string; name: string; args: Record<string, unknown> };
/**
 * O que a pessoa disse sem sinal sai da fila quando chega ao servidor, mas a lista daqui ainda é a de antes.
 * Neste intervalo a faixa da ocorrência sumia e a rotina feita voltava a aparecer por fazer. Aqui o que foi dito
 * continua valendo na tela até a lista nova trazer a mesma coisa. Se em 12 segundos ela não trouxer, vale a do servidor.
 */
export function useSettled(queued: Said[], names: string[], landed: (q: Said) => boolean, reload: () => void): Said[] {
  const [kept, setKept] = useState<Said[]>([]), before = useRef<Said[]>(queued), again = useRef(reload);
  again.current = reload;
  // antes de pintar a tela: nem um piscar
  useLayoutEffect(() => {
    const left = before.current.filter((q) => names.includes(q.name) && !queued.some((x) => x.key === q.key));
    before.current = queued;
    if (left.length) setKept((l) => [...l.filter((x) => !left.some((q) => q.key === x.key)), ...left]);
  }, [queued]);
  const open = kept.filter((q) => !landed(q) && !queued.some((x) => x.key === q.key)), ids = open.map((q) => q.key).join();
  useEffect(() => {
    if (!ids) { if (kept.length) setKept([]); return; }
    again.current();
    const t = [2500, 7000].map((ms) => setTimeout(() => again.current(), ms)), end = setTimeout(() => setKept([]), 12000);
    return () => { t.forEach(clearTimeout); clearTimeout(end); };
  }, [ids]);
  return open.length ? [...queued, ...open] : queued;
}
