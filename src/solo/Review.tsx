import { useState } from 'react';
import { useAction } from '../Access';
import { cloud } from '../cloud';
import { plantingAt } from '../planting';
import type { Data } from '../types';
import { INFO } from './interpret';
import { KEYS, problems, type Key, type Report, type Sample, type Values } from './parse';
import { check } from './store';

type Draft = { id: number; codigo: string; descricao: string; ponto: string; de: string; ate: string; cultura: string; campo: string; skip: boolean; more: boolean; valores: Partial<Record<Key, string>>; abaixo: Key[] };
const BASIC: Key[] = ['ph', 'mo', 'p', 'k', 'ca', 'mg', 'al', 'hal', 'sb', 'ctc', 'v', 'm'];
const text = (n: number) => String(n).replace('.', ',');
const parse = (s: string) => { const t = s.trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? +t : NaN; };
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

let count = 0;
const draft = (s?: Sample): Draft => ({
  id: ++count, codigo: s?.codigo ?? '', descricao: s?.descricao ?? '', ponto: s?.ponto ?? '', de: String(s?.de ?? 0), ate: String(s?.ate ?? 20), cultura: s?.cultura ?? '', campo: '', skip: false, more: false,
  valores: Object.fromEntries(Object.entries(s?.valores ?? {}).map(([k, v]) => [k, text(v)])), abaixo: s?.abaixo ?? [],
});
const numbers = (d: Draft): Values => Object.fromEntries(Object.entries(d.valores).filter(([, v]) => v?.trim()).map(([k, v]) => [k, parse(v!)]));

function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}

/** Lista de talhões, separada por fazenda quando há mais de uma. */
export function FieldSelect({ data, value, onChange, label }: { data: Data; value: string; onChange: (id: string) => void; label: string }) {
  const own = (farm: string) => data.fields.filter((f) => f.farmId === farm).sort((a, b) => a.number.localeCompare(b.number, 'pt-BR', { numeric: true }))
    .map((f) => <option key={f.id} value={f.id}>Talhão {f.number}{f.name && `, ${f.name}`}</option>);
  return (
    <select aria-label={label} value={data.fields.some((f) => f.id === value) ? value : ''} onChange={(e) => { if (e.target.value) onChange(e.target.value); }}>
      <option value="">Escolha o talhão</option>
      {data.farms.length > 1 ? data.farms.map((f) => <optgroup key={f.id} label={f.name}>{own(f.id)}</optgroup>) : own(data.farms[0].id)}
    </select>
  );
}

/** Conferir o que foi lido e ligar cada amostra a um talhão. Sem isso nada é salvo. */
export function Review({ data, report, file, onView, onSaved, onCancel }: { data: Data; report: Report; file: { name: string; bytes: Uint8Array }; onView: () => void; onSaved: (campo: string) => Promise<void>; onCancel: () => void }) {
  const [head, setHead] = useState({ laboratorio: report.laboratorio, numero: report.numero, data: report.data });
  const [list, setList] = useState<Draft[]>(() => (report.amostras.length ? report.amostras.map(draft) : [draft()]));
  const [tried, setTried] = useState(false);
  const { busy, error, act } = useAction(async () => {});
  const patch = (id: number, p: Partial<Draft>) => setList((l) => l.map((d) => (d.id === id ? { ...d, ...p } : d)));

  const cropFor = (d: Draft, campo: string) => {
    const said = data.crops.find((c) => d.cultura && plain(c.name) === plain(d.cultura));
    return said?.name ?? (d.cultura || (data.crops.find((c) => c.id === plantingAt(data, campo, data.seasonId).cropId)?.name ?? ''));
  };
  /** As outras profundidades do mesmo ponto vão para o mesmo talhão. */
  const link = (d: Draft, campo: string) => setList((l) => l.map((x) => (x.id === d.id || (d.ponto && x.ponto === d.ponto && (!x.campo || x.campo === d.campo)) ? { ...x, campo, cultura: cropFor(x, campo) } : x)));

  const used = list.filter((d) => !d.skip);
  const faults = (d: Draft) => {
    const v = numbers(d), de = parse(d.de), ate = parse(d.ate);
    return [
      !d.campo && 'Escolha o talhão desta amostra.',
      (!Number.isInteger(de) || !Number.isInteger(ate) || ate <= de || ate > 200) && 'Confira a profundidade.',
      Object.values(v).some(Number.isNaN) && 'Há um número que não consegui entender.',
      Object.keys(v).length < 2 && 'Preencha pelo menos dois resultados.',
    ].filter(Boolean) as string[];
  };
  const blocked = !used.length || !head.data || used.some((d) => faults(d).length > 0);

  function save() {
    setTried(true);
    if (blocked) return;
    act(async () => {
      const { error } = await cloud!.rpc('solo_salvar', {
        p_laudo: { ...head, arquivo: file.name.slice(0, 200) },
        p_amostras: used.map((d) => ({ campo: d.campo, descricao: [d.ponto, d.codigo && `amostra ${d.codigo}`].filter(Boolean).join(', ').slice(0, 120), de: parse(d.de), ate: parse(d.ate), cultura: d.cultura.slice(0, 60), valores: numbers(d), abaixo: d.abaixo.filter((k) => d.valores[k]) })),
        p_pdf: base64(file.bytes),
      });
      check(error);
      await onSaved(used[0].campo);
    });
  }

  return (
    <div className="solo-review">
      <h2>Confira antes de salvar</h2>
      {report.amostras.length
        ? <p>Li {report.amostras.length === 1 ? 'uma amostra' : `${report.amostras.length} amostras`} neste laudo. Compare com o PDF e diga de qual talhão é cada uma.</p>
        : <p className="warn">Não consegui ler os números deste PDF. Ele pode ser uma foto ou ter um formato que ainda não conheço. Abra o PDF e digite os valores abaixo.</p>}
      <button onClick={onView}>Ver o PDF</button>
      <div className="solo-grid solo-head">
        <label>Laboratório<input maxLength={80} value={head.laboratorio} onChange={(e) => setHead({ ...head, laboratorio: e.target.value })} /></label>
        <label>Número do laudo<input maxLength={60} value={head.numero} onChange={(e) => setHead({ ...head, numero: e.target.value })} /></label>
        <label>Data do laudo<input type="date" required value={head.data} onChange={(e) => setHead({ ...head, data: e.target.value })} /></label>
      </div>
      {tried && !head.data && <p className="warn">Informe a data do laudo.</p>}

      {list.map((d) => {
        const v = numbers(d), alerts = problems(v), wrong = tried ? faults(d) : [], other = d.cultura && !data.crops.some((c) => c.name === d.cultura);
        return (
          <article key={d.id} className={d.skip ? 'skip' : ''}>
            <header><b>{d.descricao || 'Amostra'}</b>{d.codigo && <span>Código {d.codigo}</span>}<label className="check"><input type="checkbox" checked={d.skip} onChange={(e) => patch(d.id, { skip: e.target.checked })} />Não salvar esta</label></header>
            {!d.skip && <>
              <div className="solo-grid solo-tie">
                <label className={tried && !d.campo ? 'missing' : ''}>De qual talhão é?<FieldSelect data={data} value={d.campo} label="De qual talhão é?" onChange={(c) => link(d, c)} /></label>
                <label>Cultura<select value={d.cultura} onChange={(e) => patch(d.id, { cultura: e.target.value })}><option value="">Não informada</option>{other && <option>{d.cultura}</option>}{data.crops.map((c) => <option key={c.id}>{c.name}</option>)}</select></label>
                <label>Profundidade, em cm<span className="solo-depth"><input aria-label="De" inputMode="numeric" value={d.de} onChange={(e) => patch(d.id, { de: e.target.value })} />a<input aria-label="Até" inputMode="numeric" value={d.ate} onChange={(e) => patch(d.id, { ate: e.target.value })} /></span></label>
              </div>
              <div className="solo-grid solo-values">
                {KEYS.filter((k) => d.more || BASIC.includes(k) || d.valores[k] !== undefined).map((k) => (
                  <label key={k}><span>{INFO[k][0]}<small>{INFO[k][1]}</small></span><input inputMode="decimal" value={d.valores[k] ?? ''} onChange={(e) => patch(d.id, { valores: { ...d.valores, [k]: e.target.value }, abaixo: d.abaixo.filter((x) => x !== k) })} /></label>
                ))}
              </div>
              {!d.more && <button className="from" onClick={() => patch(d.id, { more: true })}>Mostrar todos os campos</button>}
              {[...wrong, ...alerts].map((t) => <p key={t} className="warn" role="alert">{t}</p>)}
            </>}
          </article>
        );
      })}
      <button onClick={() => setList((l) => [...l, draft()])}>Adicionar amostra</button>
      {tried && blocked && <p className="warn" role="alert">{!used.length ? 'Deixe pelo menos uma amostra para salvar.' : 'Falta completar os itens marcados acima.'}</p>}
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy} onClick={save}>{busy ? 'Salvando' : 'Salvar análise'}</button><button disabled={busy} onClick={onCancel}>Cancelar</button></div>
    </div>
  );
}
