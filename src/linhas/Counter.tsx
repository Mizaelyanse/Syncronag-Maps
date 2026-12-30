import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../Icon';
import type { Service } from '../servico/store';
import type { RowField } from './book';
import type { Gaps } from './gaps';
import { gapJob, spot } from './gaps';
import { near, plane, type P, type Row } from './rows';
import './linhas.css';

const PURPLE = '#7b3fc4', RED = '#dc2f1f', DONE = '#1f9d4d';
type On = { d: number; s: number; p: P; u: P };
/** Onde a pessoa está em relação a uma linha: o ponto mais perto, e para onde a linha vai. */
function on(r: Row, p: P): On { let best: On = { d: Infinity, s: 0, p, u: [0, 1] }, s = 0; for (const l of r.parts) for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], x = near(p, a, b), m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; if (x.d < best.d) best = { d: x.d, s: s + x.t * m, p: [a[0] + (b[0] - a[0]) * x.t, a[1] + (b[1] - a[1]) * x.t], u: [(b[0] - a[0]) / m, (b[1] - a[1]) / m] }; s += m; } return best; }
const long = (r: Row) => r.parts.reduce((n, l) => n + l.slice(1).reduce((m, p, i) => m + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0), 0);
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** Contar falhas ou replantar: duas linhas de cada vez, um botão grande para cada uma. Tudo fica no celular até haver sinal. */
export function Counter({ s, number, row, me, gaps, onClose, onPause, onDone }: { s: Service; number: string; row: RowField; me: { id: string; nome: string }; gaps: Gaps; /** Volta ao mapa, sem parar o serviço. */ onClose: () => void; /** Para, e continua depois. */ onPause: () => void; /** Tudo pronto. */ onDone: () => void }) {
  const plant = gapJob(s) === 'replantar', { to, back } = useMemo(() => plane(row.set.o), [row]), rows = row.rows, of = useMemo(() => new Map(rows.map((r) => [r.n, r])), [rows]), dist = row.set.dist;
  const key = `syncronag-maps:linhas-de:${s.id}`, [pos, setPos] = useState<{ p: P; acc: number; at: number } | null>(null), [denied, setDenied] = useState(false), [dir, setDir] = useState(1), [pair, setPair] = useState<[number, number] | null>(() => { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } }), [pick, setPick] = useState<number | null>(null), [flash, setFlash] = useState(''), [ending, setEnding] = useState(false);
  const anchor = useRef<P | null>(null), trail = useRef<{ id: string; made: boolean }[]>([]), [, turn] = useState(0);
  const choose = (p: [number, number] | null) => { setPair(p); setPick(null); trail.current = []; anchor.current = null; if (p) localStorage.setItem(key, JSON.stringify(p)); else localStorage.removeItem(key); };
  useEffect(() => {
    if (!navigator.geolocation) { setDenied(true); return; }
    const id = navigator.geolocation.watchPosition((g) => { setDenied(false); if (g.coords.accuracy > 60) return; setPos({ p: to([g.coords.longitude, g.coords.latitude]), acc: g.coords.accuracy, at: Date.now() }); }, (e) => { if (e.code === 1) setDenied(true); }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [row]);
  // a tela não apaga enquanto ele conta
  useEffect(() => { let lock: { release: () => Promise<void> } | null = null, off = false; const ask = () => { if (document.visibilityState === 'visible') (navigator as any).wakeLock?.request('screen').then((l: any) => { if (off) l.release(); else lock = l; }, () => {}); }; ask(); document.addEventListener('visibilitychange', ask); return () => { off = true; lock?.release().catch(() => {}); document.removeEventListener('visibilitychange', ask); }; }, []);

  const mineNow = gaps.taken.filter((t) => t.servico === s.id), busy = new Map(mineNow.filter((t) => t.pessoa !== me.id).map((t) => [t.linha, t])), done = new Set(mineNow.filter((t) => t.feita).map((t) => t.linha));
  const here = gaps.gaps.filter((g) => g.campo === s.campo), open = here.filter((g) => !g.plantada_em), mine = here.filter((g) => (plant ? g.plantio === s.id : g.servico === s.id));
  const free = (n: number) => of.has(n) && of.has(n + 1) && !done.has(n) && !done.has(n + 1) && !busy.has(n) && !busy.has(n + 1);
  /** A próxima dupla livre, a partir de uma linha. No replantio, só onde falta muda. */
  const next = (from: number): number | null => { const list = rows.map((r) => r.n), useful = (n: number) => free(n) && (!plant || open.some((g) => g.linha === n || g.linha === n + 1)); return list.find((n) => n >= from && useful(n)) ?? list.find(useful) ?? null; };
  const close = useMemo(() => { if (!pos) return null; let best = Infinity, n: number | null = null; for (const r of rows) { const d = on(r, pos.p).d; if (d < best) { best = d; n = r.n; } } if (n === null || best > 60) return null; const a = of.get(n - 1), b = of.get(n + 1); return a && (!b || on(a, pos.p).d < on(b, pos.p).d) ? n - 1 : n; }, [pos, rows]);
  const last = rows[rows.length - 1]?.n ?? 1, start = Math.max(rows[0]?.n ?? 1, Math.min(last - 1, pick ?? next(close ?? rows[0]?.n ?? 1) ?? close ?? rows[0]?.n ?? 1)), now: [number, number] = pair ?? [start, of.has(start + 1) ? start + 1 : start];

  // para que lado ele anda: o botão da esquerda é sempre a linha do lado esquerdo dele
  const a = of.get(now[0]), b = of.get(now[1]);
  useEffect(() => {
    if (!pair || !pos || !a) return;
    const x = on(a, pos.p);
    if (!anchor.current) { anchor.current = pos.p; setDir(x.s < long(a) / 2 ? 1 : -1); return; }
    const move: P = [pos.p[0] - anchor.current[0], pos.p[1] - anchor.current[1]], along = move[0] * x.u[0] + move[1] * x.u[1];
    if (Math.abs(along) >= 4) { setDir(Math.sign(along)); anchor.current = pos.p; } else if (Math.hypot(...move) >= 8) anchor.current = pos.p;
  }, [pos, pair?.[0]]);

  const center: P = pos && a && on(a, pos.p).d < dist * 12 ? pos.p : a?.parts[0][0] ?? [0, 0], u = a ? on(a, center).u : [0, 1] as P, right: P = [u[1], -u[0]], W = 360, H = 460, k = W / (dist * 8);
  const eye = (p: P): P => [W / 2 + ((p[0] - center[0]) * right[0] + (p[1] - center[1]) * right[1]) * k, H * 0.52 - ((p[0] - center[0]) * u[0] + (p[1] - center[1]) * u[1]) * k];
  const side = (r?: Row) => (r ? eye(on(r, center).p)[0] : 0), ordered = a && b && now[0] !== now[1] ? (side(a) <= side(b) === (dir === 1) ? [now[0], now[1]] : [now[1], now[0]]) : [now[0]];
  const shown = rows.filter((r) => on(r, center).d < dist * 7), path = (r: Row) => r.parts.map((l) => l.map((p, i) => `${i ? 'L' : 'M'}${eye(p).map((v) => v.toFixed(1)).join(' ')}`).join('')).join('');
  const stale = !pos || Date.now() - pos.at > 15000, middle = pos && a ? Math.min(on(a, pos.p).d, b ? on(b, pos.p).d : Infinity) : 0;
  useEffect(() => { const t = setInterval(() => turn((n) => n + 1), 5000); return () => clearInterval(t); }, []);

  const inLine = (n: number) => (plant ? open.filter((g) => g.linha === n).length : mine.filter((g) => g.linha === n).length), pairCount = now[0] === now[1] ? inLine(now[0]) : inLine(now[0]) + inLine(now[1]);
  const mark = (n: number) => {
    const r = of.get(n); if (!pos || !r) return;
    const x = on(r, pos.p), em = new Date().toISOString(), at = back(x.p);
    navigator.vibrate?.(35);
    if (!plant) { const id = crypto.randomUUID(); trail.current.push({ id, made: true }); gaps.add(s, { t: 'falha', id, l: n, lng: at[0], lat: at[1], em }); setFlash(`Linha ${n}: falta uma muda.`); return; }
    // a falha contada mais perto desta posição, na mesma linha. Sem nenhuma por perto, fica marcada onde ele plantou
    const g = open.filter((g) => g.linha === n).map((g) => ({ g, d: Math.hypot(to(spot(g))[0] - x.p[0], to(spot(g))[1] - x.p[1]) })).sort((p, q) => p.d - q.d)[0];
    if (g && g.d <= 15) { trail.current.push({ id: g.g.id, made: false }); gaps.add(s, { t: 'planta', id: g.g.id, em }); } else { const id = crypto.randomUUID(); trail.current.push({ id, made: true }); gaps.add(s, { t: 'planta', id, em, l: n, lng: at[0], lat: at[1] }); }
    setFlash(`Linha ${n}: muda plantada.`);
  };
  const undo = () => { const z = trail.current.pop(); if (!z) return; gaps.add(s, { t: plant ? 'desplanta' : 'tira', id: z.id }); setFlash('Desfeito.'); };
  const begin = () => { gaps.add(s, { t: 'linha', ls: [...new Set(now)], feita: false, em: new Date().toISOString() }); choose(now); };
  const finish = () => { gaps.add(s, { t: 'linha', ls: [...new Set(now)], feita: true, em: new Date().toISOString() }); choose(null); setPick(next(now[1] + 1)); setFlash(''); };
  const total = rows.length, ready = rows.filter((r) => done.has(r.n)).length, all = plant ? open.length === 0 && here.length > 0 : ready >= total;
  const goal = plant && pair && pos ? open.filter((g) => g.linha === now[0] || g.linha === now[1]).map((g) => Math.hypot(to(spot(g))[0] - pos.p[0], to(spot(g))[1] - pos.p[1])).sort((x, y) => x - y)[0] : undefined;
  const name = now[0] === now[1] ? `Linha ${now[0]}` : `Linhas ${now[0]} e ${now[1]}`;
  return (
    <div className="gc" role="dialog" aria-label={`${plant ? 'Replantio' : 'Contar falhas'}, talhão ${number}`}>
      <div className="gc-map">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width={W} height={H} x={0} y={0} fill="#a8775a" /><rect x={-W} y={-H} width={W * 3} height={H * 3} fill="#a8775a" />
          {shown.map((r) => { const chosen = now.includes(r.n), other = busy.get(r.n); return <path key={r.n} d={path(r)} fill="none" strokeLinecap="round" stroke={chosen ? PURPLE : other && !other.feita ? '#8c8379' : done.has(r.n) ? '#cfe6c4' : '#417f38'} strokeWidth={chosen ? 13 : 7} onClick={() => { if (!pair) setPick(Math.min(r.n, last - 1)); }} />; })}
          {here.filter((g) => shown.some((r) => r.n === g.linha)).map((g) => { const [x, y] = eye(to(spot(g))); return x > -20 && x < W + 20 && y > -20 && y < H + 20 && <circle key={g.id} cx={x} cy={y} r={9} fill={g.plantada_em ? DONE : RED} stroke="#fff" strokeWidth={3} />; })}
          {[...new Set(now)].map((n) => { const r = of.get(n); if (!r) return null; const x = side(r); return <g key={n} transform={`translate(${x.toFixed(1)} 122)`}><rect x={-23} y={-19} width={46} height={38} rx={9} fill={PURPLE} stroke="#fff" strokeWidth={3} /><text textAnchor="middle" y={8} fontSize={n > 99 ? 19 : 23} fontWeight={700} fill="#fff">{n}</text></g>; })}
          {[...busy.values()].filter((t) => !t.feita && shown.some((r) => r.n === t.linha)).filter((t, i, l) => l.findIndex((x) => x.pessoa === t.pessoa) === i).map((t) => { const ls = [...busy.values()].filter((x) => x.pessoa === t.pessoa && !x.feita).map((x) => x.linha).sort((p, q) => p - q); return <text key={t.pessoa} x={side(of.get(t.linha))} y={180} textAnchor="middle" fontSize={16} fontWeight={700} fill="#fff" stroke="#1d1712" strokeWidth={3.5} paintOrder="stroke"><tspan>{t.nome.split(' ')[0]}</tspan><tspan x={side(of.get(t.linha))} dy={19}>{ls.slice(0, 2).join(' e ')}</tspan></text>; })}
          {pos && <g transform={`translate(${eye(pos.p).map((v) => v.toFixed(1)).join(' ')}) rotate(${dir === 1 ? 0 : 180})`}><circle r={22} fill="#3b7ff0" opacity={0.28} /><path d="M0 -15L11 13L0 6L-11 13Z" fill="#1f73f0" stroke="#fff" strokeWidth={3} strokeLinejoin="round" /></g>}
        </svg>
        <header><button aria-label="Voltar ao mapa" onClick={onClose}><Icon name="back" /></button><div><b>{name}</b><small>{pair ? (goal !== undefined ? `Próxima falha a ${Math.round(goal)} m` : 'Ande no meio da rua') : `${ready} de ${total} linhas prontas`}</small></div><em>{plant ? (pair ? `faltam ${pairCount}` : `faltam ${open.length}`) : many(pair ? pairCount : mine.length, 'falha', 'falhas')}</em></header>
        {(denied || stale || (pair && middle > dist * 1.6)) && <p className="gc-warn" role="status">{denied ? 'Ligue a localização do celular e permita o uso, para marcar no lugar certo.' : stale ? 'Procurando o sinal do GPS.' : `Você está a ${Math.round(middle)} m destas linhas.`}</p>}
      </div>
      {pair ? <div className="gc-acts">
        <div className="gc-big">{ordered.map((n) => <button key={n} disabled={!pos} className={plant ? 'plant' : ''} onClick={() => mark(n)}><span>Linha {n}</span><strong>{plant ? 'Plantei' : '+1'}</strong><small>{plant ? `faltam ${inLine(n)}` : many(inLine(n), 'falha', 'falhas')}</small></button>)}</div>
        <div className="gc-two"><button disabled={!trail.current.length} onClick={undo}><Icon name="undo" />Desfazer</button><button onClick={finish}><Icon name="check" />Terminei</button></div>
        <p role="status">{flash || (gaps.waiting ? 'Guardado no celular. Segue sozinho quando houver sinal.' : '\u00a0')}</p>
      </div> : <div className="gc-acts pick">
        {all ? <p className="gc-all"><b>{plant ? 'Todas as falhas foram replantadas.' : 'Todas as linhas foram contadas.'}</b></p> : <p>{plant && !open.length ? 'Nenhuma falha contada neste talhão. Dá para marcar onde plantar.' : 'Em quais linhas você vai?'}</p>}
        <div className="gc-pick"><button aria-label="Linhas anteriores" disabled={start <= (rows[0]?.n ?? 1)} onClick={() => setPick(start - 1)}>−</button><b>{now[0]} e {now[1]}</b><button aria-label="Linhas seguintes" disabled={start >= last - 1} onClick={() => setPick(start + 1)}>+</button></div>
        {now.some((n) => busy.has(n)) ? <p>{busy.get(now.find((n) => busy.has(n))!)!.nome.split(' ')[0]} {now.every((n) => !busy.has(n) || busy.get(n)!.feita) ? 'já fez' : 'está em'} uma destas linhas.</p> : now.every((n) => done.has(n)) ? <p>Você já fez estas linhas.</p> : null}
        <button className="gc-go" onClick={begin}>Começar nas linhas {now[0]} e {now[1]}</button>
        <div className="gc-two"><button onClick={onPause}>Continuo depois</button><button onClick={() => (all ? onDone() : setEnding(true))}><Icon name="check" />Terminei tudo</button></div>
        {ending && <div className="gc-sure" role="alertdialog"><p>{plant ? `Ainda faltam ${open.length} ${open.length === 1 ? 'muda' : 'mudas'}.` : `Foram contadas ${ready} de ${total} linhas.`} Terminar assim mesmo?</p><div className="gc-two"><button onClick={() => setEnding(false)}>Voltar</button><button onClick={onDone}>Terminar</button></div></div>}
      </div>}
    </div>
  );
}
