import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Modal, useAction, values } from './Access';
import { cloud } from './cloud';
import { Icon } from './Icon';
import { daysLeft, refreshSatellite } from './satellite';
import { access } from './session';

export type KeyState = { vence: string; salva_em: string; por_nome: string };
/** Validade da chave do satélite. `undefined` enquanto não se sabe, `null` quando não há chave. Só o suporte lê. */
export function useSatelliteKey() {
  const [state, setState] = useState<KeyState | null>();
  const load = useCallback(async () => {
    const { data, error } = await cloud!.from('satelite').select('vence,salva_em,por_nome').maybeSingle();
    if (!error) setState(data as KeyState | null);
  }, []);
  useEffect(() => { load(); }, [load]);
  return { state, load };
}
const br = (d: string) => d.slice(0, 10).split('-').reverse().join('/');
/** A partir de 30 dias antes, fica no início do suporte e conta no sininho até a troca. */
export const keyDue = (s?: KeyState | null) => !!s && daysLeft(s.vence) <= 30;

export function KeyTip({ state, onOpen }: { state?: KeyState | null; onOpen: () => void }) {
  if (!state || !keyDue(state)) return null;
  const n = daysLeft(state.vence);
  return (
    <div className="tip-row" role="alert">
      <Icon name="key" />
      <p><b>{n < 0 ? 'A chave do satélite venceu.' : n === 0 ? 'A chave do satélite vence hoje.' : `A chave do satélite vence em ${n} ${n === 1 ? 'dia' : 'dias'}.`}</b> {n < 0 ? 'Os mapas estão sem foto até a troca.' : 'Gere outra na sua conta da Esri e cole aqui. Ninguém precisa atualizar o aplicativo.'}</p>
      <div className="row"><button className="primary" onClick={onOpen}>Trocar chave</button></div>
    </div>
  );
}

export function KeyDialog({ state, onSaved, onClose }: { state?: KeyState | null; onSaved: () => Promise<void>; onClose: () => void }) {
  const [done, setDone] = useState<string[] | null>(null);
  const { busy, error, act } = useAction(onSaved);
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, v = values(e);
    setDone(null);
    act(async () => {
      const { avisos } = await access({ acao: 'salvar_satelite', chave: v.chave.trim(), vence: v.vence });
      form.reset();
      setDone(avisos);
      refreshSatellite(true);
    });
  }
  return (
    <Modal title="Chave do satélite" onClose={busy ? undefined : onClose}>
      <form onSubmit={save} autoComplete="off">
        <p>{state ? `Cadastrada em ${br(state.salva_em)} por ${state.por_nome}. Vence em ${br(state.vence)}.` : 'Nenhuma chave cadastrada. Gere na sua conta da Esri, em Credenciais do desenvolvedor.'}</p>
        <label>{state ? 'Chave nova' : 'Chave'}<input name="chave" type="password" autoComplete="off" autoCapitalize="none" spellCheck={false} required minLength={20} maxLength={2000} /></label>
        <label>Vence em<input name="vence" type="date" required /></label>
        <p>Antes de salvar, o sistema pede uma imagem à Esri para testar. A chave não aparece de novo aqui.</p>
        {error && <p className="warn" role="alert">{error}</p>}
        {done && <p className="done" role="status">Chave testada e salva. Os mapas abertos trocam em até uma hora, ou ao abrir de novo.</p>}
        {done?.map((t) => <p key={t} className="warn">{t}</p>)}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Testando' : 'Testar e salvar'}</button><button type="button" disabled={busy} onClick={onClose}>Fechar</button></div>
      </form>
    </Modal>
  );
}
