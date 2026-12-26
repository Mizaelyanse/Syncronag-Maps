import { useEffect, useRef, useState } from 'react';
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Modal } from './Access';
import { isApp, SITE, VERSION } from './native';

type Updater = {
  podeInstalar(): Promise<{ pode: boolean }>;
  pedirPermissao(): Promise<void>;
  atualizar(o: { url: string; sha256: string }): Promise<void>;
  addListener(event: 'progresso', fn: (e: { porcento: number }) => void): Promise<PluginListenerHandle>;
};
const updater = registerPlugin<Updater>('Atualizador');

/** Conteúdo de versao.json, publicado no site junto com o APK. */
export type Release = { version: string; apk: string; sha256: string; news?: string[] };

const newer = (a: string, b: string) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
/** No meio de um serviço ou de uma gravação ninguém é interrompido: atualizar fecha o aplicativo. */
const recording = () => { try { return Object.keys(localStorage).some((k) => k.startsWith('syncronag-maps:gravacao:') || (k.startsWith('syncronag-maps:executando:') && !!JSON.parse(localStorage.getItem(k) ?? 'null')?.now)); } catch { return false; } };

/** A versão publicada, se for mais nova que a instalada. Lança erro sem internet. */
export async function findUpdate(): Promise<Release | null> {
  const r = await fetch(`${SITE}versao.json?t=${Date.now()}`, { cache: 'no-store' });
  const v = await r.json();
  return typeof v?.version === 'string' && typeof v.apk === 'string' && typeof v.sha256 === 'string' && newer(v.version, VERSION) ? v : null;
}

/**
 * Atualização por dentro do aplicativo: avisa ao abrir, baixa e chama o instalador do Android.
 * Tirar ao publicar na Play Store: lá quem atualiza é a loja, e ela não aceita app que se atualiza por fora.
 */
export function UpdateNotice() {
  const [release, setRelease] = useState<Release | null>(null);
  useEffect(() => {
    if (!isApp) return;
    let last = 0, later = '';
    const check = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 60e3 || recording()) return;
      try {
        const r = await findUpdate();
        last = Date.now();
        // "Depois" vale até a próxima abertura
        if (r && r.version !== later) { later = r.version; setRelease(r); }
      } catch { /* sem internet: tenta na próxima abertura */ }
    };
    check();
    // também com o aplicativo aberto: ninguém precisa fechar e abrir para receber o aviso
    const every = setInterval(check, 5 * 60e3);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(every); document.removeEventListener('visibilitychange', check); };
  }, []);
  return release && <UpdateDialog release={release} onClose={() => setRelease(null)} />;
}

export function UpdateDialog({ release, onClose }: { release: Release; onClose: () => void }) {
  const [percent, setPercent] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState(false);
  const waiting = useRef(false);
  const busy = percent !== null;

  async function update() {
    setNote('');
    if (!(await updater.podeInstalar()).pode) {
      waiting.current = true;
      setNote('Ligue "Permitir desta fonte" para o Syncronag Maps e volte. O Android pede isso só uma vez.');
      return updater.pedirPermissao();
    }
    waiting.current = false;
    setPercent(0);
    const listen = await updater.addListener('progresso', (e) => setPercent(e.porcento));
    try {
      await updater.atualizar({ url: SITE + release.apk, sha256: release.sha256 });
      setNote('Confirme a instalação na tela do Android. Depois, toque em Abrir.');
    } catch (e: any) {
      setFailed(true);
      setNote(e?.message === 'arquivo' ? 'O arquivo chegou incompleto. Toque em Atualizar de novo.' : e?.message === 'instalador' ? 'Não consegui abrir o instalador do Android.' : 'Não consegui baixar. Verifique a internet e tente de novo.');
    } finally {
      listen.remove();
      setPercent(null);
    }
  }
  // voltou da tela de permissão: segue sozinho
  useEffect(() => {
    const back = async () => {
      if (document.visibilityState === 'visible' && waiting.current && (await updater.podeInstalar()).pode) update();
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);

  return (
    <Modal title="Nova versão disponível" onClose={busy ? undefined : onClose}>
      <p>Versão {release.version}. A sua é a {VERSION}.</p>
      {!!release.news?.length && <ul className="news">{release.news.map((n) => <li key={n}>{n}</li>)}</ul>}
      {busy && <div className="progress"><p>Baixando {percent}%</p><progress max={100} value={percent} /></div>}
      {note && <p className="warn" role="status">{note}</p>}
      {failed && <p>Se não der certo, <a href={`${SITE}syncronag-maps.apk`} target="_blank" rel="noreferrer">baixe pelo navegador</a> e instale por cima.</p>}
      <p>Seus dados e seu acesso continuam.</p>
      <div className="row"><button className="primary" disabled={busy} onClick={update}>Atualizar agora</button><button disabled={busy} onClick={onClose}>Depois</button></div>
    </Modal>
  );
}
