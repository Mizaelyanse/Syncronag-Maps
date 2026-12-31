import { useEffect, useState, type ComponentType, type ReactNode } from 'react';

type Loader = () => Promise<unknown>;
const all: Loader[] = [];
/** Enquanto o mapa chega: o mesmo espaço, sem pular. */
export const mapWait: ReactNode = <div className="map-wait" role="status">Abrindo o mapa</div>;
/** Tela em arquivo próprio. Depois de chegar uma vez, abre na hora. Se a internet falhar, diz e deixa tentar. */
export function later<K extends string, M extends Record<K, ComponentType<any>>>(load: () => Promise<M>, name: K, wait: ReactNode = <div className="later" role="status">Abrindo</div>): M[K] {
  let ready: ComponentType<any> | null = null, going: Promise<ComponentType<any>> | null = null;
  const get = () => (going ??= load().then((m) => (ready = m[name])).catch((e) => { going = null; throw e; }));
  all.push(get);
  function Later(p: Record<string, unknown>) {
    const [Now, setNow] = useState<{ C: ComponentType<any> | null }>(() => ({ C: ready })), [bad, setBad] = useState(false), [n, again] = useState(0);
    useEffect(() => { if (Now.C) return; let on = true; get().then((C) => { if (on) setNow({ C }); }, () => { if (on) setBad(true); }); return () => { on = false; }; }, [n]);
    if (Now.C) return <Now.C {...p} />;
    if (bad) return <div className="later" role="alert"><p>Não consegui abrir esta tela. Verifique a internet.</p><div className="row"><button className="primary" onClick={() => { setBad(false); again(n + 1); }}>Tentar de novo</button><button onClick={() => location.reload()}>Recarregar</button></div></div>;
    return wait;
  }
  return Later as unknown as M[K];
}
/** Busca todas em segundo plano, uma de cada vez: sem internet depois, elas já estão aqui. */
export async function fetchAll() { for (const get of all) { try { await get(); } catch { return; } } }
/** Só a primeira da lista, o mapa: quem já entrou vai precisar dele em seguida. */
export const fetchMap = () => { all[0]?.().catch(() => {}); };
