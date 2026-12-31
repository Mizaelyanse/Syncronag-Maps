import { Failed } from './Failed';
import { useCallback, useEffect, useState } from 'react';
import { Modal } from './Access';
import { when } from './auditLog';
import { cloud } from './cloud';

type Device = { id: string; desde: string; visto: string; agente: string; atual: boolean };

/** "Chrome no Windows", a partir do que o navegador informa. */
export function deviceName(agent: string) {
  const os = /Android/i.test(agent) ? 'Android' : /iPhone|iPad/i.test(agent) ? 'iPhone ou iPad' : /Windows/i.test(agent) ? 'Windows' : /Mac OS/i.test(agent) ? 'Mac' : /Linux|X11/i.test(agent) ? 'Linux' : '';
  if (/SyncronagMapsApp|; wv\)/.test(agent)) return 'Aplicativo no Android';
  const browser = /Edg\//.test(agent) ? 'Edge' : /OPR\//.test(agent) ? 'Opera' : /SamsungBrowser/.test(agent) ? 'Samsung Internet' : /Firefox\//.test(agent) ? 'Firefox' : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : '';
  return browser && os ? `${browser} no ${os}` : browser || os || 'Aparelho não identificado';
}

/** Onde a conta está aberta. Encerrar corta o acesso do outro aparelho na hora. */
export function DevicesDialog({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<Device[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await cloud!.rpc('meus_aparelhos');
    setFailed(!!error);
    if (data) setList(data as Device[]);
  }, []);
  useEffect(() => { load(); }, []);
  async function run(work: () => PromiseLike<{ error: unknown }>) {
    setBusy(true);
    const { error } = await work();
    setBusy(false);
    if (error) return setFailed(true);
    load();
  }
  const others = (list ?? []).filter((d) => !d.atual);
  return (
    <Modal title="Aparelhos conectados" onClose={onClose}>
      <p>Perdeu um celular ou usou um computador de outra pessoa? Encerre o acesso aqui.</p>
      {list && (
        <ul className="users devices">
          {list.map((d) => (
            <li key={d.id}><div><b>{deviceName(d.agente)}</b><span>{d.atual ? 'Este aparelho' : `Usado em ${when(d.visto)}`}</span></div>
              {!d.atual && <div className="acts"><button disabled={busy} onClick={() => run(() => cloud!.rpc('encerrar_aparelho', { p_id: d.id }))}>Encerrar</button></div>}</li>
          ))}
        </ul>
      )}
      {failed && <Failed text="Não consegui concluir. Verifique a internet." onRetry={load} />}
      <div className="row">
        {others.length > 1 && <button className="danger" disabled={busy} onClick={() => run(() => cloud!.auth.signOut({ scope: 'others' }))}>Encerrar todos os outros</button>}
        <button onClick={onClose}>Fechar</button>
      </div>
    </Modal>
  );
}
