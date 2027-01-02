import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useAction } from '../Access';
import { cloud } from '../cloud';
import { isApp } from '../native';
import { clean, save } from '../sealPdf';
import type { User } from '../session';
import { PdfView } from '../solo/PdfView';
import { read, write } from '../storage';
import { farmClock, farmDate } from '../zone';

/** Talhão em que se aplicou defensivo há pouco: quem entrar antes da hora precisa do EPI. */
export type Closed = { campo: string; desde: string; ate: string };
let all: Closed[] = [];
const heard = new Set<() => void>(), put = (l: Closed[]) => { if (JSON.stringify(l) === JSON.stringify(all)) return; all = l; heard.forEach((f) => f()); };
const listen = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; };
/** Um por talhão: o que abre por último. */
export const closedNow = (list: Closed[], now = Date.now()) => { const m = new Map<string, Closed>(); for (const c of list) if (Date.parse(c.ate) > now && !(Date.parse(m.get(c.campo)?.ate ?? '') >= Date.parse(c.ate))) m.set(c.campo, c); return m; };
/** "04/01, 10:20", no horário da fazenda. */
export const closedText = (iso: string) => `${farmDate(iso).split('-').reverse().slice(0, 2).join('/')}, ${farmClock(iso)}`;
export const leftText = (ate: string, now = Date.now()) => { const m = Math.max(1, Math.ceil((Date.parse(ate) - now) / 6e4)), h = Math.ceil(m / 60); return m < 60 ? `Faltam ${m} minutos.` : h === 1 ? 'Falta 1 hora.' : `Faltam ${h} horas.`; };
export const isClosed = (campo: string) => closedNow(all).get(campo);

/** Os talhões fechados agora. Abrem sozinhos na hora, mesmo sem internet. */
export function useClosed(): Map<string, Closed> {
  const list = useSyncExternalStore(listen, () => all), [tick, setTick] = useState(0);
  useEffect(() => { if (!list.length) return; const t = setInterval(() => setTick((n) => n + 1), 6e4); return () => clearInterval(t); }, [list]);
  return useMemo(() => closedNow(list), [list, tick]);
}
/** Busca ao abrir, ao voltar para a tela, a cada 10 minutos e quando um serviço termina. */
export function useClosedLoad(user: User | null, stamp: string) {
  const key = user && cloud && user.papel !== 'SUPORTE' ? `syncronag-maps:fechados:${user.id}` : '';
  useEffect(() => { const old = key ? read(key) : null; put(Array.isArray(old) ? old : []); }, [key]);
  useEffect(() => {
    if (!key) return;
    let live = true;
    const load = () => { if (document.visibilityState !== 'visible') return; cloud!.from('talhoes_fechados').select('campo,desde,ate').gt('ate', new Date().toISOString()).then(({ data }) => { if (!live || !Array.isArray(data)) return; put(data as Closed[]); write(key, data); }, () => {}); };
    const soon = setTimeout(load, 1500), t = setInterval(load, 6e5);
    document.addEventListener('visibilitychange', load);
    return () => { live = false; clearTimeout(soon); clearInterval(t); document.removeEventListener('visibilitychange', load); };
  }, [key, stamp]);
}

/** A placa para pôr na entrada do talhão. Sem marca do aplicativo. */
async function plate(number: string, ate: string, farm: string): Promise<Uint8Array> {
  const { jsPDF } = await import('jspdf'), doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' }), day = farmDate(ate).split('-').reverse().join('/');
  doc.setProperties({ title: `Talhão ${number} fechado` });
  const say = (t: string, y: number, size: number, bold: boolean, color: [number, number, number] = [0, 0, 0]) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setTextColor(...color); let s = size; doc.setFontSize(s); while (doc.getTextWidth(t) > 245 && s > 12) doc.setFontSize(s -= 2); doc.text(t, 148.5, y, { align: 'center' }); };
  doc.setDrawColor(190, 24, 24); doc.setLineWidth(7); doc.rect(11, 11, 275, 188);
  say('NÃO ENTRE', 55, 110, true, [190, 24, 24]); say('Área com defensivo', 74, 36, false); say(clean(`Talhão ${number}`), 112, 84, true); say('Liberado a partir de', 138, 30, false); say(`${day}, ${farmClock(ate)}`, 162, 62, true); say(clean(farm), 187, 20, false);
  return new Uint8Array(doc.output('arraybuffer'));
}
/** Na ficha do talhão. */
export function ClosedCard({ closed: c, number, farm, print }: { closed: Closed; number: string; farm: string; /** Visitante e operador só leem. */ print: boolean }) {
  const { busy, error, act } = useAction(async () => {}), [view, setView] = useState<Uint8Array | null>(null);
  return (
    <section className="shut-card">
      <h3>Talhão fechado até {closedText(c.ate)}</h3>
      <p>Defensivo aplicado em {closedText(c.desde)}. {leftText(c.ate)} Até lá, só entra quem estiver com o EPI.</p>
      {print && <button type="button" disabled={busy} onClick={() => act(async () => { const b = await plate(number, c.ate, farm); if (isApp) setView(b); else save(b, `placa-talhao-${clean(number).replace(/[^\w-]+/g, '-')}.pdf`); })}>{busy ? 'Montando' : 'Imprimir placa'}</button>}
      {error && <p className="warn" role="alert">{error}</p>}
      {view && <PdfView bytes={view} file={`placa-talhao-${number}`} name={`Placa do talhão ${number}`} onClose={() => setView(null)} />}
    </section>
  );
}
