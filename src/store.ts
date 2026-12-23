import { useCallback, useEffect, useRef, useState } from 'react';
import type { Data } from './types';
import { demoData } from './demo';

const KEY = 'syncronag-maps:v1';

export function isData(d: any): d is Data {
  return !!d && d.version === 1
    && ['farms', 'seasons', 'crops', 'fields'].every((k) => Array.isArray(d[k]))
    && d.fields.every((f: any) => typeof f?.id === 'string' && f.geometry?.type === 'Polygon')
    && typeof d.plantings === 'object' && d.plantings !== null
    && d.farms.some((f: any) => f.id === d.farmId) && d.seasons.some((s: any) => s.id === d.seasonId);
}

function load(): Data {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (isData(d)) return d;
  } catch { /* sem armazenamento: começa pelo exemplo */ }
  return demoData();
}

/** Dados do app com salvamento automático e desfazer/refazer. */
export function useStore() {
  const [data, setData] = useState(load);
  const [saved, setSaved] = useState(true);
  const past = useRef<Data[]>([]);
  const future = useRef<Data[]>([]);
  const current = useRef(data);
  const last = useRef({ tag: '', at: 0 });

  const show = (d: Data) => { current.current = d; setData(d); };

  /** `tag` agrupa digitação contínua no mesmo campo em um único passo do desfazer. */
  const change = useCallback((fn: (d: Data) => Data, tag = '') => {
    const now = Date.now();
    if (!tag || tag !== last.current.tag || now - last.current.at > 1500) {
      past.current = [...past.current.slice(-99), current.current];
    }
    last.current = { tag, at: now };
    future.current = [];
    show(fn(current.current));
  }, []);

  /** Trocar de fazenda ou safra não entra no histórico. */
  const view = useCallback((patch: Partial<Pick<Data, 'farmId' | 'seasonId'>>) => show({ ...current.current, ...patch }), []);

  const step = (from: typeof past, to: typeof past) => {
    const d = from.current.pop();
    if (!d) return;
    to.current.push(current.current);
    last.current.tag = '';
    const { farmId, seasonId } = current.current;
    show({
      ...d,
      farmId: d.farms.some((f) => f.id === farmId) ? farmId : d.farmId,
      seasonId: d.seasons.some((s) => s.id === seasonId) ? seasonId : d.seasonId,
    });
  };

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }, [data]);

  return {
    data, saved, change, view,
    undo: () => step(past, future), redo: () => step(future, past),
    canUndo: past.current.length > 0, canRedo: future.current.length > 0,
  };
}
