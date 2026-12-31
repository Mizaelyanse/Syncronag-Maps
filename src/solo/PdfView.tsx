import { useEffect, useRef, useState } from 'react';
import { Modal } from '../Access';
import { fileName, shareFile, storeFile } from '../pdfOut';
import { isApp, isMobile } from '../native';

/** Mostra o PDF dentro do app: no aplicativo Android não há outra janela para abrir. */
export function PdfView({ bytes, name, file, onClose }: { bytes: Uint8Array; name: string; /** Nome do arquivo, quando é outro. */ file?: string; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [big, setBig] = useState(false), [busy, setBusy] = useState(false), [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null), as = file ?? name;
  const send = async (job: () => Promise<string>) => { setBusy(true); setSaid(null); try { const text = await job(); if (text) setSaid({ ok: true, text }); } catch { setSaid({ ok: false, text: 'Não consegui. Tente de novo.' }); } setBusy(false); };
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { withPdf } = await import('./pdf');
        await withPdf(bytes, async (doc) => {
          for (let n = 1; live && n <= Math.min(doc.numPages, 20); n++) {
            const page = await doc.getPage(n), view = page.getViewport({ scale: 2 }), canvas = document.createElement('canvas');
            canvas.width = view.width;
            canvas.height = view.height;
            await page.render({ canvas, viewport: view }).promise;
            if (live) box.current?.append(canvas);
          }
        });
        if (live) setState('ready');
      } catch { if (live) setState('failed'); }
    })();
    return () => { live = false; };
  }, [bytes]);
  return (
    <Modal title={name || 'Laudo'} onClose={onClose}>
      {state === 'loading' && <p>Abrindo o PDF.</p>}
      {state === 'failed' && <p className="warn">Não consegui mostrar este PDF.</p>}
      {state === 'ready' && isMobile && <p>Toque na página para ampliar.</p>}
      <div className={big ? 'solo-pdf big' : 'solo-pdf'} ref={box} onClick={() => setBig(!big)} />
      {said && <p className={said.ok ? 'done' : 'warn'} role={said.ok ? 'status' : 'alert'}>{said.text}</p>}
      <div className="row pdf-acts">{isApp && <><button className="primary" disabled={busy} onClick={() => send(async () => { await shareFile(bytes, as); return ''; })}>Compartilhar</button><button disabled={busy} onClick={() => send(async () => { const where = await storeFile(bytes, as); return where && `Salvo em ${where}, com o nome ${fileName(as)}.`; })}>Salvar</button></>}<button onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}
