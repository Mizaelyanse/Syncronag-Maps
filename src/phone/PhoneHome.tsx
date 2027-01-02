import { useState, type ReactNode } from 'react';
import { Modal } from '../Access';
import { Brand } from '../Brand';
import type { EditTool } from '../EditSheet';
import { Icon, type IconName } from '../Icon';
import type { MenuItem } from '../Menu';
import { APK, SITE, VERSION } from '../native';
import { roleOf, type User } from '../session';
import type { Farm, Season } from '../types';
import { splitSeasons } from '../seasons';
import { useBack, useDrag, useSheetTop } from './sheet';
import './phone.css';

/** Celular do Escritório, da chefia e do visitante, no mesmo desenho do operador: o mapa no meio, uma folha embaixo e o menu fixo. */

export type Tab = { id: string; icon: IconName; label: string; count?: number; run: () => void };
export type Ball = { icon: IconName; label: string; /** Aberta: vira fechar. */ open?: boolean; /** Mexe no mapa: fica laranja, para não parecer o verde de iniciar. */ edit?: boolean; run: () => void };

const Dot = ({ n }: { n?: number }) => (n ? <em className="dot-n">{n > 99 ? '99+' : n}</em> : null);
/** Menu de baixo. Aparece no mapa e nas telas principais. */
export function PhoneNav({ tabs, on, ball }: { tabs: Tab[]; on: string; ball: Ball }) {
  const tab = (t: Tab) => <button key={t.id} aria-current={t.id === on || undefined} onClick={t.run}><span className="ico"><Icon name={t.icon} /><Dot n={t.count} /></span>{t.label}</button>;
  return (
    <nav className="op-nav" aria-label="Menu">
      {tabs.slice(0, 2).map(tab)}
      <button className={ball.edit ? 'op-go edit' : 'op-go'} aria-label={ball.open ? 'Fechar' : ball.label} aria-expanded={!!ball.open} onClick={ball.run}><span className="kind line"><Icon name={ball.open ? 'close' : ball.icon} /></span></button>
      {tabs.slice(2).map(tab)}
    </nav>
  );
}

/** A folha do dia a dia: sobe, desce e minimiza. */
export function Sheet({ title, sub, link, onLink, children }: { title: ReactNode; sub?: string; link?: string; onLink?: () => void; children?: ReactNode }) {
  const [size, setSize] = useState<'min' | 'mid' | 'high'>('mid'), drag = useDrag(), high = size === 'high';
  return (
    <section className={`opbar folha agenda ${size}`} aria-label={typeof title === 'string' ? title : 'Hoje'}>
      <header {...drag(() => setSize(size === 'min' ? 'mid' : 'high'), () => setSize(high ? 'mid' : 'min'))}>
        <button type="button" className="puxa" aria-label={high ? 'Baixar a folha' : 'Subir a folha'} onClick={() => setSize(high ? 'mid' : size === 'min' ? 'mid' : 'high')} />
        <div className="op-title"><h2>{title}</h2>{link && <button onClick={onLink}>{link}</button>}</div>
        {sub && <p>{sub}</p>}
      </header>
      {size !== 'min' && children && <div className="sheet-body">{children}</div>}
    </section>
  );
}

/** Folha que abre por cima, como as ferramentas. Fora dela, ou puxando para baixo, fecha. */
export function Over({ title, head, sub, link, onLink, onClose, children }: { title: string; /** No lugar do título, quando ele tem mais que texto. */ head?: ReactNode; sub?: string; link?: string; onLink?: () => void; onClose: () => void; children?: ReactNode }) {
  const drag = useDrag();
  useBack(onClose);
  return <>
    <div className="sheet-shade" onClick={onClose} />
    <section className="opbar folha sheet-over" aria-label={title}>
      <header {...drag(() => {}, onClose)}><button type="button" className="puxa" aria-label="Fechar" onClick={onClose} /><div className="op-title"><h2>{head ?? title}</h2>{link && <button onClick={onLink}>{link}</button>}</div>{sub && <p>{sub}</p>}</header>
      <div className="sheet-body">{children}</div>
    </section>
  </>;
}

export type Line = { key: string; art: ReactNode; title: string; sub: string; end?: string; run?: () => void };
/** Uma linha por assunto: o desenho, o que é e aonde leva. */
export const Lines = ({ list }: { list: Line[] }) => <ul className="sheet-lines">{list.map((l) => <li key={l.key}><button disabled={!l.run} onClick={l.run}><span className="art">{l.art}</span><span className="what"><b>{l.title}</b><span>{l.sub}</span></span>{l.end ? <strong>{l.end}</strong> : l.run && <Icon name="next" />}</button></li>)}</ul>;

/** O que é raro no celular e ruim em tela pequena: avisa, e deixa abrir se a pessoa não tiver computador por perto. */
export function DeskNotice({ label, onOpen, onClose }: { label: string; onOpen: () => void; onClose: () => void }) {
  const [copied, setCopied] = useState(false), at = SITE.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return (
    <Modal title="Acesse pelo computador" onClose={onClose}>
      <p><b>{label}</b> funciona melhor na tela grande. No computador, abra este endereço e entre com o mesmo usuário:</p>
      <p className="desk-site">{at}</p>
      <div className="row"><button className="primary" onClick={() => { navigator.clipboard?.writeText(SITE).then(() => setCopied(true), () => {}); }}>{copied ? 'Endereço copiado' : 'Copiar endereço'}</button><button onClick={() => { onClose(); onOpen(); }}>Abrir assim mesmo</button></div>
    </Modal>
  );
}

/** As ferramentas do mapa. */
export function Tools({ tools, undo, redo, steps, onClose, onDesk }: { tools: EditTool[]; undo?: () => void; redo?: () => void; /** A lista das últimas ações. */ steps?: () => void; onClose: () => void; onDesk: (label: string, run: () => void) => void }) {
  return (
    <Over title="Editar mapa" onClose={onClose}>
      <ul className="sheet-lines">{tools.map((t) => <li key={t.label}><button disabled={t.disabled} onClick={() => { if (t.desk) return onDesk(t.label, () => { onClose(); t.run(); }); onClose(); t.run(); }}><span className="art"><Icon name={t.icon} /></span><span className="what"><b>{t.label}</b><span>{t.desk ? 'Melhor no computador' : t.text}</span></span></button></li>)}</ul>
      <p className="sheet-tip">Para mudar um talhão ou um local que já existe, toque nele no mapa.</p>
      <div className="op-links undo"><button disabled={!undo} onClick={undo}><Icon name="undo" />Desfazer</button><button disabled={!redo} onClick={redo}><Icon name="redo" />Refazer</button><button disabled={!steps} onClick={steps}><Icon name="list" />Últimas 7</button></div>
    </Over>
  );
}

/** Em qual fazenda, curral e safra a pessoa está. */
export function Where({ farms, farmId, sum, seasons, seasonId, onFarm, onSeason, onNewFarm, onNewSeason, onTour, onClose }: { /** Visitante: o tutorial de novo. */ onTour?: () => void;  farms: Farm[]; farmId: string; sum: (f: Farm) => string; /** Vazio no curral, que não tem safra. */ seasons: Season[]; seasonId: string; onFarm: (id: string) => void; onSeason: (id: string) => void; onNewFarm?: () => void; onNewSeason?: () => void; onClose: () => void }) {
  const pick = (s: Season) => <button key={s.id} aria-pressed={s.id === seasonId} onClick={() => { onClose(); onSeason(s.id); }}>{s.name}</button>, split = splitSeasons(seasons);
  return (
    <Modal title="Onde você está" onClose={onClose}><div className="where-list">
      <h3>{farms.some((f) => f.tipo === 'curral') ? 'Fazendas e currais' : 'Fazendas'}</h3>
      <ul className="sheet-lines">{farms.map((f) => <li key={f.id}><button aria-current={f.id === farmId || undefined} onClick={() => { onClose(); if (f.id !== farmId) onFarm(f.id); }}><span className="art"><Icon name={f.tipo === 'curral' ? 'cow' : 'map'} /></span><span className="what"><b>{f.name}</b><span>{sum(f)}</span></span>{f.id === farmId && <Icon name="check" />}</button></li>)}</ul>
      {seasons.length > 0 && <><h3>Safra</h3><div className="season-pick">{split.recent.map(pick)}</div>{split.old.length > 0 && <details className="old-seasons" open={split.old.some((s) => s.id === seasonId)}><summary>Safras antigas, {split.old.length}</summary><div className="season-pick">{split.old.map(pick)}</div></details>}</>}
      {(onNewFarm || onNewSeason) && <div className="op-links">{onNewFarm && <button onClick={() => { onClose(); onNewFarm(); }}>{farms.some((f) => f.tipo === 'curral') ? 'Nova fazenda ou curral' : 'Nova fazenda'}</button>}{onNewSeason && <button onClick={() => { onClose(); onNewSeason(); }}>Nova safra</button>}</div>}
    </div><div className="row"><button onClick={onClose}>Fechar</button>{onTour && <button onClick={() => { onClose(); onTour(); }}>Ver o tutorial</button>}</div></Modal>
  );
}

/** Na coluna de ícones do mapa: o que está acontecendo e o que espera pela pessoa. */
export const TodayButton = ({ n, onClick }: { n: number; onClick: () => void }) => <button className="tasks" aria-label={n ? `Hoje na fazenda: ${n}` : 'Hoje na fazenda'} onClick={onClick}><Icon name="tasks" /><Dot n={n} /></button>;

/** A televisão verde do Escritório: abre direto o ao vivo, com quantas máquinas estão trabalhando. */
export const LiveButton = ({ n, onClick }: { n: number; onClick: () => void }) => <button className="tasks live-tv" aria-label={n ? `Ver ao vivo: ${n} ${n === 1 ? 'máquina' : 'máquinas'}` : 'Ver ao vivo'} onClick={onClick}><Icon name="tv" /><Dot n={n} /></button>;

export const face = (name: string) => name.split(' ').filter((x) => x.length > 2).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
type Item = Exclude<MenuItem, 'line' | { title: string }>;
/** Todo o resto do menu, em grupos. É a mesma lista do menu do computador: nada fica de fora. */
export function MorePage({ user, logo, items, onAccount, onDesk, onClose }: { user: User; logo?: string | null; items: MenuItem[]; onAccount: () => void; onDesk: (label: string, run: () => void) => void; onClose: () => void }) {
  useBack(onClose);
  const groups: { title: string; list: Item[] }[] = [{ title: '', list: [] }];
  for (const i of items) {
    if (i === 'line') groups.push({ title: '', list: [] });
    else if ('title' in i) groups.push({ title: i.title, list: [] });
    else if (i.label !== 'Minha conta') groups.at(-1)!.list.push(i);
  }
  const has = (g: Item[], t: string) => g.some((i) => i.label === t), nameOf = (g: Item[]) => (has(g, 'Notificações') ? 'Sistema' : has(g, 'Sair') ? 'Conta' : has(g, 'Usuários da empresa') && !has(g, 'Auditoria') ? 'Empresa' : 'Fazenda');
  const desk = groups.flatMap((g) => g.list.filter((i) => i.desk));
  const cell = (i: Item) => <button key={i.label} onClick={() => (i.desk ? onDesk(i.label, i.run) : i.run())}><Icon name={i.icon} /><span>{i.label}</span><Dot n={i.count} /></button>;
  return (
    <section className="more-page" aria-label="Mais">
      <div className="more-me">{logo ? <img src={logo} alt="" /> : <span className="op-face">{face(user.nome)}</span>}<div><b>{user.nome}</b><span>{roleOf(user)}, {user.empresaNome}</span></div><button onClick={onAccount}>Conta</button></div>
      {groups.map((g, n) => { const list = g.list.filter((i) => !i.desk); return list.length > 0 && <div key={n}><h2>{g.title || nameOf(g.list)}</h2><div className="more-grid">{list.map(cell)}</div></div>; })}
      {desk.length > 0 && <div><h2>Melhor no computador</h2><div className="more-grid">{desk.map(cell)}</div></div>}
      <p className="more-foot"><Brand size={22} />Syncronag Maps, versão {VERSION}{APK && <><br /><a href={APK}>Baixar o aplicativo Android</a></>}</p>
    </section>
  );
}

/** Visitante: só o mapa. O prazo e a saída ficam à mão. */
export const VisitBar = ({ until, waiting }: { until: string; /** Anotações esperando sinal. */ waiting: number }) => <div className="opbar visit hint"><span>Visita liberada até {until}{waiting > 0 && `. ${waiting === 1 ? '1 anotação esperando' : `${waiting} anotações esperando`} sinal`}</span></div>;

/** Junta tudo sobre o mapa e mantém os botões dele acima da folha. */
export function PhoneHome({ nav, onHerd, sick, children }: { nav?: ReactNode; onHerd?: () => void; /** Animais em cuidado. */ sick?: number; children: ReactNode }) {
  useSheetTop();
  return <div className="op-home">{onHerd && <button className="op-herd" aria-label={sick ? `Pecuária: ${sick} em cuidado` : 'Pecuária'} title="Pecuária" onClick={onHerd}><Icon name="cow" /><Dot n={sick} /></button>}{children}{nav}</div>;
}
