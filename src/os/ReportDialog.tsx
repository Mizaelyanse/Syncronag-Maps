import { useMemo, useState } from 'react';
import { Modal, useAction } from '../Access';
import { isApp } from '../native';
import { save } from '../sealPdf';
import { br } from '../solo/store';
import type { Data } from '../types';
import { seesCosts, type User } from '../session';
import { seasonOf } from '../presence';
import { PdfView } from '../solo/PdfView';
import { reportCsv, reportFile, sealedReport, type Report } from './reportPdf';
import { folderOf, hours, inPeriod, money, placeFolders, plus, span, sumCosts, teamOf, today, type Order } from './store';

const by = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { numeric: true });
/** Escolher o que entra no relatório de ordens fechadas e baixar em PDF ou planilha. */
export function ReportDialog({ data, user, orders, start, onClose }: { data: Data; user: User; /** Só as fechadas. */ orders: Order[]; /** O que já estava filtrado na pasta aberta. */ start: { place?: string; from?: string; to?: string; kind?: string }; onClose: () => void }) {
  const [v, setV] = useState({ from: start.from ?? '', to: start.to ?? '', season: '', place: start.place ?? '', who: '', kind: start.kind ?? '', style: '', machine: '' }), [view, setView] = useState<Uint8Array | null>(null), [key, setKey] = useState('');
  const set = (p: Partial<typeof v>) => setV((o) => ({ ...o, ...p })), { busy, error, act } = useAction(async () => {}), adm = seesCosts(user), now = today(), first = `${now.slice(0, 8)}01`, before = plus(first, -1);
  const folders = useMemo(() => placeFolders(orders), [orders]), fieldName = (id: string) => data.fields.find((f) => f.id === id)?.number, placeOf = (o: Order) => o.local ? folders.find((f) => f.id === folderOf(o))?.name ?? o.local : fieldName(o.campo) ? `Talhão ${fieldName(o.campo)}` : 'Talhão excluído';
  const uniq = (l: string[]) => [...new Set(l.filter(Boolean))].sort(by), people = useMemo(() => uniq(orders.flatMap(teamOf)), [orders]), kinds = useMemo(() => uniq(orders.map((o) => o.tipo)), [orders]), machines = useMemo(() => uniq(orders.map((o) => o.maquina_nome)), [orders]);
  const fields = data.fields.filter((f) => orders.some((o) => o.campo === f.id)).sort((a, b) => by(a.number, b.number)), seasons = data.seasons.filter((s) => orders.some((o) => seasonOf(data, o) === s.id));
  const list = inPeriod(orders, v.from, v.to).filter((o) => (!v.season || seasonOf(data, o) === v.season) && (!v.place || folderOf(o) === v.place) && (!v.who || teamOf(o).includes(v.who)) && (!v.kind || o.tipo === v.kind) && (!v.style || !!o.bracal === (v.style === 'bracal')) && (!v.machine || o.maquina_nome === v.machine)).sort((a, b) => a.data.localeCompare(b.data) || by(a.numero, b.numero));
  const placeName = v.place && (folders.find((f) => f.id === v.place)?.name ?? (fieldName(v.place) ? `Talhão ${fieldName(v.place)}` : 'Talhões excluídos'));
  const report = (): Report => ({ company: user.empresa, companyName: user.empresaNome, by: user.nome, costs: adm, orders: list, placeOf, filters: [
    v.from || v.to ? `Período: ${v.from ? `de ${br(v.from)}` : 'do início'} ${v.to ? `até ${br(v.to)}` : 'até hoje'}` : 'Período: todas as datas', v.season && `Safra: ${data.seasons.find((s) => s.id === v.season)?.name}`, placeName && `Lugar: ${placeName}`, v.who && `Funcionário: ${v.who}`, v.kind && `Serviço: ${v.kind}`, v.style && `Tipo: ${v.style === 'bracal' ? 'braçal' : 'mecanizado'}`, v.machine && `Máquina: ${v.machine}`].filter((x): x is string => !!x) });
  const pdf = () => act(async () => { const { bytes, code } = await sealedReport(report()); setKey(code); if (isApp) setView(bytes); else save(bytes, reportFile(report(), 'pdf')); });
  const csv = () => { const url = URL.createObjectURL(new Blob([reportCsv(report())], { type: 'text/csv;charset=utf-8' })); Object.assign(document.createElement('a'), { href: url, download: reportFile(report(), 'csv') }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000); };
  const pick = (label: string, key: 'who' | 'kind' | 'machine', all: string, l: string[]) => l.length > 0 && <label>{label}<select id={`rep-${key}`} value={v[key]} onChange={(e) => set({ [key]: e.target.value })}><option value="">{all}</option>{l.map((x) => <option key={x}>{x}</option>)}</select></label>;
  const quick: [string, string, string][] = [['Tudo', '', ''], ['Este mês', first, now], ['Mês passado', `${before.slice(0, 8)}01`, before], ['Últimos 7 dias', plus(now, -6), now]];
  return (
    <Modal title="Exportar relatório" onClose={busy ? undefined : onClose}>
      <div className="tank-form report-form">
        <div className="chips" role="group" aria-label="Período">{quick.map(([name, a, b]) => <button type="button" key={name} aria-pressed={v.from === a && v.to === b} onClick={() => set({ from: a, to: b })}>{name}</button>)}</div>
        <div className="report-grid">
          <label>De<input id="rep-from" type="date" value={v.from} max={v.to || undefined} onChange={(e) => set({ from: e.target.value })} /></label>
          <label>Até<input id="rep-to" type="date" value={v.to} min={v.from || undefined} onChange={(e) => set({ to: e.target.value })} /></label>
          <label>Talhão ou lugar<select id="rep-place" value={v.place} onChange={(e) => set({ place: e.target.value })}><option value="">Todos</option><optgroup label="Talhões">{fields.map((f) => <option key={f.id} value={f.id}>Talhão {f.number}</option>)}</optgroup>{folders.length > 0 && <optgroup label="Outros lugares">{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</optgroup>}</select></label>
          {pick('Funcionário', 'who', 'Todos', people)}
          {pick('Serviço', 'kind', 'Todos', kinds)}
          <label>Tipo<select id="rep-style" value={v.style} onChange={(e) => set({ style: e.target.value })}><option value="">Mecanizado e braçal</option><option value="mec">Só mecanizado</option><option value="bracal">Só braçal</option></select></label>
          {pick('Máquina', 'machine', 'Todas', machines)}
          {seasons.length > 1 && <label>Safra<select id="rep-season" value={v.season} onChange={(e) => set({ season: e.target.value })}><option value="">Todas</option>{seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
        </div>
        <p className="report-sum" role="status"><b>{list.length === 1 ? '1 ordem' : `${list.length} ordens`}</b>{list.length > 0 && `, ${span(list.reduce((n, o) => n + hours(o), 0))} de serviço${adm ? `, ${money(sumCosts(list).total)}` : ''}`}</p>
        {key && <p className="report-key" role="status"><b>Relatório pronto</b>Chave {key}. Quem receber confere pelo código do PDF, sem precisar de senha.</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy || !list.length} onClick={pdf}>{busy ? 'Montando' : isApp ? 'Ver PDF' : 'Baixar PDF'}</button>{!isApp && <button disabled={busy || !list.length} onClick={csv}>Baixar planilha</button>}<button disabled={busy} onClick={onClose}>Fechar</button></div>
      </div>
      {view && <PdfView bytes={view} name="Relatório de ordens" onClose={() => setView(null)} />}
    </Modal>
  );
}
