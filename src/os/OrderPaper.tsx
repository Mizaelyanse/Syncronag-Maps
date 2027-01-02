import { useMemo, useState } from 'react';
import { plantaSheet, type PlantaInput } from '../planta/sheet';
import { Modal, useAction } from '../Access';
import { isApp } from '../native';
import type { Occurrence } from '../ocorrencia/store';
import { save } from '../sealPdf';
import type { Service } from '../servico/store';
import { seesCosts, type User } from '../session';
import { PdfView } from '../solo/PdfView';
import { useBatchesOf } from './batch';
import { orderParts, type OrderPart } from './orderRows';
import { jobName, stateOf, type Order } from './store';

/** As partes da ordem, na tela, do mesmo jeito que saem no papel. */
export const PartsView = ({ parts }: { parts: OrderPart[] }) => <>{parts.map((p) => <section key={p.title}><h4>{p.title}</h4><dl>{p.rows.map(([k, v], i) => <div key={k + i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>)}</>;
/** Imprimir a ordem que não tem pintura: braçal, em outro lugar, ou que ainda não começou. */
export function OrderPaper({ user, order: o, work, place, troubles, planta, onClose }: { /** A planta, quando é em um talhão. */ planta?: PlantaInput | null; user: User; order: Order; work?: Service; place: string; troubles: Occurrence[]; onClose: () => void }) {
  const { busy, error, act } = useAction(async () => {}), [view, setView] = useState<Uint8Array | null>(null), [withPlan, setWithPlan] = useState(true), plan = useMemo(() => (planta ? plantaSheet(planta).svg : null), [planta]), costs = seesCosts(user), lots = useBatchesOf(o.ordens_produtos), parts = orderParts(o, place, work, troubles, costs, lots);
  const paper = async () => (await import('../servico/workPdf')).workPdf({ company: user.empresa, companyName: user.empresaNome, by: user.nome, title: `OS ${o.numero}`, state: stateOf(o, work).text, facts: [], extra: [], map: null, trail: false, planta: withPlan ? plan : null, days: false, parts, costs: costs && !!o.ordens_custos, order: o.aberta ? undefined : o.id });
  const pdf = () => act(async () => { const b = await paper(); if (isApp) setView(b); else save(b, `os-${o.numero}.pdf`); });
  const print = () => { const tab = window.open('about:blank', '_blank'); act(async () => { try { const url = URL.createObjectURL(new Blob([await paper() as BlobPart], { type: 'application/pdf' })); if (tab) tab.location.href = url; else throw new Error('O navegador bloqueou a janela. Use Baixar PDF.'); setTimeout(() => URL.revokeObjectURL(url), 60000); } catch (e) { tab?.close(); throw e; } }); };
  return (
    <Modal wide loose title={`Imprimir a OS ${o.numero}`} onClose={busy ? undefined : onClose}>
      <div className="print-win">
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy} onClick={pdf}>{busy ? 'Montando' : isApp ? 'Ver PDF' : 'Baixar PDF'}</button>{!isApp && <button disabled={busy} onClick={print}>Imprimir</button>}<button disabled={busy} onClick={onClose}>Fechar</button></div>
      {plan && <label className="check"><input type="checkbox" checked={withPlan} onChange={(e) => setWithPlan(e.target.checked)} />Sair junto a planta do talhão, com linhas e medidas</label>}
      <article className="paper"><header><div><small>{user.empresaNome}</small><h3>Ordem de serviço</h3></div><div className="num"><small>Número</small><b>{o.numero}</b></div></header><div className="big"><h2>{jobName(o)}</h2><p>{place}</p></div><PartsView parts={parts} /></article>
      {plan && withPlan && <img className="print-planta" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(plan)}`} alt="Planta do talhão" />}
      </div>
      {view && <PdfView bytes={view} file={`os-${o.numero}`} name={`OS ${o.numero}`} onClose={() => setView(null)} />}
    </Modal>
  );
}
