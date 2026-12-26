import { useCallback, useEffect, useRef, useState } from 'react';
import type { Position } from 'geojson';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';
import { meters } from './route';
import { drop, read, write } from './storage';

const native = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');
export type Fix = { latitude: number; longitude: number; accuracy: number; time: number };

/** Acompanha o GPS mesmo com a tela apagada, no aplicativo. Devolve como parar. */
export async function watch(onFix: (f: Fix) => void, onError: (denied: boolean) => void, title = 'Gravando trajeto', message = 'Continue andando. Abra o Syncronag Maps para salvar.', /** Metros andados para mandar outra posição. Zero: uma por segundo, mesmo parado. */ every = 2): Promise<() => void> {
  if (Capacitor.isPluginAvailable('BackgroundGeolocation')) {
    let id = '', off = false, again = 0;
    const add = async () => {
      id = await native.addWatcher(
        { backgroundTitle: title, backgroundMessage: message, requestPermissions: true, stale: false, distanceFilter: every },
        (p, e) => {
          if (p) onFix({ latitude: p.latitude, longitude: p.longitude, accuracy: p.accuracy, time: p.time ?? Date.now() });
          else if (e) {
            onError(e.code === 'NOT_AUTHORIZED');
            // aberto agora há pouco, o serviço de localização do Android pode ainda não ter subido
            if (e.code !== 'NOT_AUTHORIZED' && !off) { clearTimeout(again); again = window.setTimeout(() => { if (!off) add().catch(() => {}); }, 2000); }
          }
        },
      );
      if (off) native.removeWatcher({ id }).catch(() => {});
    };
    await add();
    return () => { off = true; clearTimeout(again); native.removeWatcher({ id }).catch(() => {}); };
  }
  const id = navigator.geolocation.watchPosition(
    (p) => onFix({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, time: p.timestamp }),
    (e) => onError(e.code === 1), { enableHighAccuracy: true, maximumAge: 0 },
  );
  return () => navigator.geolocation.clearWatch(id);
}

type Saved = { farmId: string; points: Position[] };
export type Recording = Saved & { state: 'on' | 'paused'; accuracy: number | null };

/** Grava o caminho de quem anda. O percurso fica guardado no aparelho até salvar ou descartar, mesmo se o app fechar. */
export function useRecorder(userId: string | undefined, onNotice: (t: string) => void) {
  const store = `syncronag-maps:gravacao:${userId}`;
  const [rec, setRec] = useState<Recording | null>(() => {
    const s = userId ? (read(store) as Saved | null) : null;
    return s?.points?.length ? { ...s, state: 'paused', accuracy: null } : null;
  });
  const now = useRef(rec);
  const stop = useRef<(() => void) | null>(null);
  const run = useRef(0);
  const last = useRef(0);
  const set = (r: Recording | null) => { now.current = r; setRec(r); };
  const halt = () => { run.current++; stop.current?.(); stop.current = null; };

  const start = useCallback(async (farmId: string) => {
    halt();
    const me = run.current;
    last.current = 0;
    set({ farmId, points: [], ...now.current, state: 'on', accuracy: null });
    const fail = (denied: boolean) => {
      if (me !== run.current) return;
      if (!denied) return set(now.current && { ...now.current, accuracy: null });
      halt();
      set(now.current?.points.length ? { ...now.current, state: 'paused' } : null);
      onNotice('Ative a localização do celular e permita o acesso "preciso" para gravar.');
    };
    try {
      const end = await watch((f) => {
        const r = now.current;
        if (me !== run.current || !r) return;
        const p: Position = [+f.longitude.toFixed(7), +f.latitude.toFixed(7)];
        const prev = r.points[r.points.length - 1];
        const dist = prev ? meters(prev, p) : Infinity;
        // descarta sinal ruim, tremor parado e saltos impossíveis
        const jump = prev && last.current && dist > 60 * Math.max(1, (f.time - last.current) / 1000);
        if (f.accuracy > 25 || dist < 3 || jump) return set({ ...r, accuracy: f.accuracy });
        last.current = f.time;
        const next = { ...r, points: [...r.points, p], accuracy: f.accuracy };
        set(next);
        write(store, { farmId: next.farmId, points: next.points });
      }, fail);
      if (me !== run.current) end(); else stop.current = end;
    } catch { fail(true); }
  }, [store]);

  /** Encerra e apaga a gravação guardada. */
  const clear = useCallback(() => { halt(); drop(store); set(null); }, [store]);
  useEffect(() => halt, []);
  return { rec, start, clear };
}
