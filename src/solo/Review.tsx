import { useState } from 'react';
import { useAction } from '../Access';
import { cloud } from '../cloud';
import { keep } from '../vault';
import { plantingAt } from '../planting';
import type { Data } from '../types';
import { INFO } from './interpret';
import { KEYS, problems, type Key, type Report, type Sample, type Values } from './parse';
import { check } from './store';

type Draft = { id: number; codigo: string; de: string; ate: string; valores: Partial<Record<Key, string>>; abaixo: Key[] };
/** Um ponto de coleta: um talhão só, com uma ou mais profundidades. */
type Group = { id: number; ponto: string; cultura: string; campo: string; skip: boolean; layers: Draft[] };
const BASIC: Key[] = ['ph', 'mo', 'p', 'k', 'ca', 'mg', 'al', 'hal', 'sb', 'ctc', 'v', 'm'];
const text = (n: number) => String(n).replace('.', ',');
const parse = (s: string) => { const t = s.trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? +t : NaN; };
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

let count = 0;
const draft = (s?: Sample, de = 0): Draft => ({
  id: ++count, codigo: s?.codigo ?? '', de: String(s?.de ?? de), ate: String(s?.ate ?? de + 20),
  valores: Object.fromEntries(Object.entries(s?.valores ?? {}).map(([k, v]) => [k, text(v)])), abaixo: s?.abaixo ?? [],
});
/** As profundidades do mesmo ponto viram um preenchimento só. */
function groups(list: Sample[], campo: string): Group[] {
  const out: Group[] = [];
  for (const s of list) {
    const same = out.find((g) => g.ponto === s.ponto && !g.layers.some((l) => l.de === String(s.de ?? 0) && l.ate === String(s.ate ?? 20)));
    if (same) same.layers.push(draft(s));
    else out.push({ id: ++count, ponto: s.ponto, cultura: s.cultura, campo: '', skip: false, layers: [draft(s)] });
  }
  for (const g of out) g.layers.sort((a, b) => +a.de - +b.de);
  if (!out.length) out.push({ id: ++count, ponto: '', cultura: '', campo: '', skip: false, layers: [draft()] });
  if (campo && out.length === 1) out[0].campo = campo;
  return out;
}
const numbers = (d: Draft): Values => Object.fromEntries(Object.entries(d.valores).filter(([, v]) => v?.trim()).map(([k, v]) => [k, parse(v!)]));

function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}

/** Lista de talhões, separada por fazenda quando há mais de uma. */
export function FieldSelect({ data, value, onChange, label }: { data: Data; value: string; onChange: (id: string) => void; label: string }) {
  const own = (farm: string) => data.fields.filter((f) => f.farmId === farm && !f.arquivado).sort((a, b) => a.number.localeCompare(b.number, 'pt-BR', { numeric: true }))
    .map((f) => <option key={f.id} value={f.id}>Talhão {f.number}{f.name && `, ${f.name}`}</option>);
  return (
    <select aria-label={label} value={data.fields.some((f) => f.id === value) ? value : ''} onChange={(e) => { if (e.target.value) onChange(e.target.value); }}>
      <option value="">Escolha o talhão</option>
      {data.farms.length > 1 ? data.farms.filter((f) => f.tipo !== 'curral').map((f) => <optgroup key={f.id} label={f.name}>{own(f.id)}</optgroup>) : own(data.farms[0].id)}
    </select>
  );
}

/** Dizer de qual talhão é o laudo e salvar. Os números já vêm lidos: só abre a tabela quem quiser conferir, ou se algo não bater. */
export function Review({ company, data, report, file, first, onView, onSaved, onCancel }: { company: string; data: Data; report: Report; file: { name: string; bytes: Uint8Array }; /** Talhão de onde o envio partiu. */ first?: string; onView: () => void; onSaved: (campo: string) => Promise<void>; onCancel: () => void }) {
  const [head, setHead] = useState({ laboratorio: report.laboratorio, numero: report.numero, data: report.data });
  const cropFor = (said: string, campo: string) => data.crops.find((c) => said && plain(c.name) === plain(said))?.name ?? (said || (data.crops.find((c) => c.id === plantingAt(data, campo, data.seasonId).cropId)?.name ?? ''));
  const [list, setList] = useState<Group[]>(() => groups(report.amostras, first ?? '').map((g) => (g.campo ? { ...g, cultura: cropFor(g.cultura, g.campo) } : g)));
  const [more, setMore] = useState(false);
  const [tried, setTried] = useState(false);
  const { busy, error, act } = useAction(async () => {});
  const read = report.amostras.length > 0;
  const patch = (id: number, p: Partial<Group>) => setList((l) => l.map((g) => (g.id === id ? { ...g, ...p } : g)));
  const layer = (g: Group, id: number, p: Partial<Draft>) => patch(g.id, { layers: g.layers.map((d) => (d.id === id ? { ...d, ...p } : d)) });
  const used = list.filter((g) => !g.skip);
  const faults = (d: Draft) => {
    const v = numbers(d), de = parse(d.de), ate = parse(d.ate);
    return [
      (!Number.isInteger(de) || !Number.isInteger(ate) || ate <= de || ate > 200) && 'Confira a profundidade.',
      Object.values(v).some(Number.isNaN) && 'Há um número que não consegui entender.',
      Object.keys(v).length < 2 && 'Preencha pelo menos dois resultados.',
    ].filter(Boolean) as string[];
  };
  const blocked = !used.length || !head.data || used.some((g) => !g.campo || g.layers.some((d) => faults(d).length > 0));

  function save() {
    setTried(true);
    if (blocked) return;
    act(async () => {
      const kept = await keep('laudo', company, crypto.randomUUID(), file.bytes, 'application/pdf');
      const { error } = await cloud!.rpc('solo_salvar', {
        p_laudo: { ...head, ...(kept && { caminho: kept.slice(9) }), arquivo: file.name.slice(0, 200), safra: data.seasonId },
        p_amostras: used.flatMap((g) => g.layers.map((d) => ({ campo: g.campo, descricao: [g.ponto, d.codigo && `amostra ${d.codigo}`].filter(Boolean).join(', ').slice(0, 120), de: parse(d.de), ate: parse(d.ate), cultura: g.cultura.slice(0, 60), valores: numbers(d), abaixo: d.abaixo.filter((k) => d.valores[k]) }))),
        p_pdf: kept ? null : base64(file.bytes),
      });
      check(error);
      await onSaved(used[0].campo);
    });
  }

  return (
    <div className="solo-review">
      <h2>{list.length > 1 ? 'De qual talhão é cada ponto?' : 'De qual talhão é este laudo?'}</h2>
      {!read && <p className="warn">Não consegui ler os números deste PDF. Ele pode ser uma foto ou ter um formato que ainda não conheço. Abra o PDF e digite os valores abaixo.</p>}
      {list.map((g) => {
        const alerts = g.layers.flatMap((d) => problems(numbers(d)).map((t) => (g.layers.length > 1 ? `De ${d.de} a ${d.ate} cm: ${t}` : t)));
        const wrong = tried ? g.layers.flatMap(faults) : [], other = g.cultura && !data.crops.some((c) => c.name === g.cultura);
        const keys = KEYS.filter((k) => more || g.layers.some((d) => d.valores[k] !== undefined) || (!read && BASIC.includes(k)));
        const total = g.layers.reduce((n, d) => n + Object.keys(d.valores).length, 0);
        return (
          <article key={g.id} className={g.skip ? 'skip' : ''}>
            {list.length > 1 && <header><b>{g.ponto || 'Ponto sem nome'}</b><label className="check"><input type="checkbox" checked={g.skip} onChange={(e) => patch(g.id, { skip: e.target.checked })} />Não salvar este</label></header>}
            {!g.skip && <>
              <div className="solo-grid solo-tie">
                <label className={tried && !g.campo ? 'missing' : ''}>Talhão<FieldSelect data={data} value={g.campo} label="De qual talhão é?" onChange={(c) => patch(g.id, { campo: c, cultura: cropFor(g.cultura, c) })} /></label>
                <label>Cultura<select value={g.cultura} onChange={(e) => patch(g.id, { cultura: e.target.value })}><option value="">Não informada</option>{other && <option>{g.cultura}</option>}{data.crops.map((c) => <option key={c.id}>{c.name}</option>)}</select></label>
              </div>
              {tried && !g.campo && <p className="warn" role="alert">Escolha o talhão.</p>}
              {[...wrong, ...alerts].map((t, i) => <p key={i} className="warn" role="alert">{t}</p>)}
              {read && !alerts.length && <p className="done">Li {total} resultados{g.layers.length > 1 && ` em ${g.layers.length} profundidades`}, e as contas do laudo batem.</p>}
              <details open={!read || alerts.length > 0 || wrong.length > 0}>
                <summary>Conferir os números</summary>
                <div className="solo-table"><table>
                  <thead><tr><th>Profundidade, em cm</th>{g.layers.map((d) => <th key={d.id}><span className="solo-depth"><input aria-label="De" inputMode="numeric" value={d.de} onChange={(e) => layer(g, d.id, { de: e.target.value })} />a<input aria-label="Até" inputMode="numeric" value={d.ate} onChange={(e) => layer(g, d.id, { ate: e.target.value })} /></span></th>)}</tr></thead>
                  <tbody>{keys.map((k) => <tr key={k}><th>{INFO[k][0]}<small>{INFO[k][1]}</small></th>{g.layers.map((d) => <td key={d.id}><input aria-label={`${INFO[k][0]}, ${d.de} a ${d.ate} cm`} inputMode="decimal" value={d.valores[k] ?? ''} onChange={(e) => layer(g, d.id, { valores: { ...d.valores, [k]: e.target.value }, abaixo: d.abaixo.filter((x) => x !== k) })} /></td>)}</tr>)}</tbody>
                </table></div>
                <div className="row"><button onClick={() => setMore(!more)}>{more ? 'Só os do laudo' : 'Mostrar todos os campos'}</button>{g.layers.length < 4 && <button onClick={() => patch(g.id, { layers: [...g.layers, draft(undefined, +g.layers.at(-1)!.ate || 20)] })}>Outra profundidade</button>}</div>
              </details>
            </>}
          </article>
        );
      })}
      <details open={!head.data || (tried && !head.data)}>
        <summary>Dados do laudo{head.data && `: ${[head.laboratorio.trim(), head.numero && `nº ${head.numero}`, head.data.split('-').reverse().join('/')].filter(Boolean).join(', ')}`}</summary>
        <div className="solo-grid solo-head">
          <label>Laboratório<input maxLength={80} value={head.laboratorio} onChange={(e) => setHead({ ...head, laboratorio: e.target.value })} /></label>
          <label>Número do laudo<input maxLength={60} value={head.numero} onChange={(e) => setHead({ ...head, numero: e.target.value })} /></label>
          <label>Data do laudo<input type="date" required value={head.data} onChange={(e) => setHead({ ...head, data: e.target.value })} /></label>
        </div>
      </details>
      {tried && !head.data && <p className="warn">Informe a data do laudo.</p>}
      {tried && !used.length && <p className="warn" role="alert">Deixe pelo menos um ponto para salvar.</p>}
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy} onClick={save}>{busy ? 'Salvando' : 'Salvar e ver a análise'}</button><button onClick={onView}>Ver o PDF</button><button disabled={busy} onClick={onCancel}>Cancelar</button></div>
    </div>
  );
}
