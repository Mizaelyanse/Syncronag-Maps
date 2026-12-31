import { useCallback, useEffect, useState } from 'react';
import { Confirm, Modal, useAction } from '../Access';
import { cloud } from '../cloud';
import { isMobile, SITE } from '../native';
import { hasPlugin } from '../pluginCatalog';
import type { User } from '../session';
import { read, write } from '../storage';
import type { Data } from '../types';
import { call, defaults, SCENES, TV_KEY, type Key, type Reply, type Settings } from './api';

type Row = { id: string; nome: string; ajustes: Partial<Settings>; ligada_por: string; vista_em: string | null };
const TIMES = [[12, 'Rápida: 36 segundos na agenda e no mapa'], [20, 'Normal: 1 minuto na agenda e no mapa'], [35, 'Devagar: quase 2 minutos na agenda e no mapa']] as const;

/** Onde a chefia liga, ajusta e desliga as TVs. */
export function TvDialog({ user, data, code, onClose }: { user: User; data: Data; /** Veio do QR Code da TV. */ code?: string; onClose: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [form, setForm] = useState<{ id?: string; codigo: string; nome: string; set: Settings } | null>(code ? { codigo: code, nome: 'TV', set: defaults(data) } : null);
  const [note, setNote] = useState('');
  /** A TV que vai ser desligada, esperando a confirmação. */
  const [off, setOff] = useState<Row | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await cloud!.from('tvs').select('id,nome,ajustes,ligada_por,vista_em').order('criada_em');
    if (error) throw new Error('Não consegui carregar as TVs. Verifique a internet.');
    setRows(data as Row[]);
  }, []);
  const { busy, error, act } = useAction(load);
  useEffect(() => { act(async () => {}); const t = setInterval(() => { load().catch(() => {}); }, 15000); return () => clearInterval(t); }, []);
  const set = (p: Partial<Settings>) => setForm((f) => f && { ...f, set: { ...f.set, ...p } });
  const scenes = SCENES.filter(([id]) => (id !== 'solo' || hasPlugin(user, 'solo')) && (id !== 'toneis' || hasPlugin(user, 'toneis')) && ((id !== 'agenda' && id !== 'resumo') || hasPlugin(user, 'ordens') || hasPlugin(user, 'servico')));

  const save = () => act(async () => {
    const f = form!;
    if (!scenes.some(([c]) => c !== 'novidades' && f.set.cenas.includes(c))) throw new Error('Escolha pelo menos uma tela para mostrar.');
    if (f.id) await call('tv_ajustar', { p_id: f.id, p_nome: f.nome, p_ajustes: f.set });
    else { await call('tv_ligar', { p_codigo: f.codigo, p_nome: f.nome, p_ajustes: f.set }); setNote('TV ligada. Ela começa a mostrar a fazenda em alguns segundos.'); }
    setForm(null);
  });
  /** O computador ligado na TV pelo cabo não precisa de código. A aba abre já no toque, senão o navegador a bloqueia. */
  const here = () => {
    const tab = window.open('about:blank', '_blank');
    act(async () => {
      try {
        const old = read(TV_KEY) as Key | null, state = old && (await call<Reply>('tv_dados', { p_segredo: old.segredo, p_versao: '' })).estado;
        if (state !== 'ok') {
          const k = await call<Key>('tv_pedir', {});
          await call('tv_ligar', { p_codigo: k.codigo, p_nome: 'Este computador', p_ajustes: defaults(data) });
          write(TV_KEY, k);
        }
        if (tab) tab.location.href = `${SITE}?tv`; else setNote(`O navegador bloqueou a janela. Abra ${SITE}?tv`);
      } catch (e) { tab?.close(); throw e; }
    });
  };
  const alive = (r: Row) => !!r.vista_em && Date.now() - +new Date(r.vista_em) < 3 * 60000;

  if (off) return <Confirm title={`Desligar a TV ${off.nome.replace(/^tv\s+/i, '')}?`} text="A tela para de mostrar a fazenda. Para ligar de novo, vai precisar do código que aparece na TV." ok="Desligar" onYes={() => act(() => call('tv_desligar', { p_id: off.id }), 'TV desligada.')} onClose={() => setOff(null)} />;
  return (
    <Modal title="TV da fazenda" onClose={busy ? undefined : onClose}>
      {form ? (
        <form className="tv-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
          {!form.id && <label>Código que aparece na TV<input className="code" value={form.codigo} maxLength={8} required autoFocus={!code} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(e) => setForm({ ...form, codigo: e.target.value.toUpperCase() })} /></label>}
          <label>Nome da TV<input value={form.nome} maxLength={40} required placeholder="Escritório" onChange={(e) => setForm({ ...form, nome: e.target.value })} /></label>
          {data.farms.length > 1 && <label>Fazenda<select value={form.set.fazenda} onChange={(e) => set({ fazenda: e.target.value })}>{data.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
          <label>Safra<select value={form.set.safra} onChange={(e) => set({ safra: e.target.value })}>{data.seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <fieldset><legend>O que mostrar</legend>{scenes.map(([id, name]) => <label key={id} className="check"><input type="checkbox" checked={form.set.cenas.includes(id)} onChange={(e) => set({ cenas: SCENES.map(([x]) => x).filter((x) => (x === id ? e.target.checked : form.set.cenas.includes(x))) })} />{name}</label>)}{hasPlugin(user, 'servico') && <label className="check"><input type="checkbox" checked={form.set.servicos} onChange={(e) => set({ servicos: e.target.checked })} />Mostrar operação ao vivo, com zoom em cada talhão</label>}</fieldset>
          {hasPlugin(user, 'servico') && <label className="check"><input type="checkbox" checked={!!form.set.fotos} disabled={!form.set.servicos} onChange={(e) => set({ fotos: e.target.checked })} />Foto de quem está trabalhando, só de quem autorizou</label>}
          {form.set.fotos && <p className="solo-soft">A foto e a autorização ficam na ficha de cada pessoa, em Usuários. Sem elas, aparece o desenho do serviço.</p>}
          <p>Quem passar na frente da TV vê tudo isso. Nome de funcionário e custo não aparecem.</p>
          <label>Fundo do mapa<select value={form.set.fundo} onChange={(e) => set({ fundo: e.target.value as Settings['fundo'] })}><option value="satelite">Satélite</option><option value="branco">Branco</option></select></label>
          <label>Troca de tela<select value={form.set.tempo} onChange={(e) => set({ tempo: +e.target.value })}>{TIMES.map(([s, n]) => <option key={s} value={s}>{n}</option>)}</select></label>
          {error && <p className="warn" role="alert">{error}</p>}
          <div className="row"><button className="primary" disabled={busy}>{form.id ? 'Salvar' : 'Ligar TV'}</button><button type="button" disabled={busy} onClick={() => setForm(null)}>Cancelar</button></div>
        </form>
      ) : <>
        {note && <p className="done">{note}</p>}
        <p>No navegador da TV, abra o endereço abaixo e digite aqui o código que aparecer nela.</p>
        <p className="tv-link">{SITE.replace('https://', '')}?tv</p>
        <div className="row"><button className="primary" disabled={busy} onClick={() => { setNote(''); setForm({ codigo: '', nome: '', set: defaults(data) }); }}>Tenho o código</button>{!isMobile && <button disabled={busy} onClick={here}>Abrir neste computador</button>}</div>
        {rows && rows.length > 0 && <ul className="tv-rows">{rows.map((r) => (
          <li key={r.id}><div><b>{r.nome}</b><span className={alive(r) ? 'on' : ''}>{alive(r) ? 'Ligada agora' : r.vista_em ? `Vista em ${new Date(r.vista_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : 'Ainda não conectou'}</span></div>
            <button disabled={busy} onClick={() => { setNote(''); setForm({ id: r.id, codigo: '', nome: r.nome, set: { ...defaults(data), ...r.ajustes } }); }}>Ajustar</button>
            <button className="danger" disabled={busy} onClick={() => setOff(r)}>Desligar</button></li>))}</ul>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button onClick={onClose}>Fechar</button></div>
      </>}
    </Modal>
  );
}
