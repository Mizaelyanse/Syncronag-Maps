import { useEffect, useRef, useState } from 'react';
import { useAction } from './Access';
import { Icon } from './Icon';
import { cloud } from './cloud';
import { isApp } from './native';
import { save } from './sealPdf';
import './servico/report.css';

/** Recorta no meio e reduz: a foto da TV cabe em poucos quilobytes. */
async function face(file: File): Promise<string> {
  const b = await createImageBitmap(file).catch(() => { throw new Error('Este arquivo não é uma foto que dê para usar. Tente JPG ou PNG.'); });
  const side = Math.min(b.width, b.height), c = document.createElement('canvas');
  for (const [size, q] of [[320, 0.85], [320, 0.7], [240, 0.7], [160, 0.6]]) {
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    // o rosto costuma ficar na parte de cima da foto em pé
    g.drawImage(b, (b.width - side) / 2, (b.height - side) * 0.3, side, side, 0, 0, size, size);
    const url = c.toDataURL('image/jpeg', q);
    if (url.length < 88000) return url;
  }
  throw new Error('A foto é grande demais. Tente outra.');
}
/** Foto da pessoa, para a TV. Só aparece com a autorização assinada. */
export function PhotoField({ id, name, company }: { id: string; name: string; company: string }) {
  const [at, setAt] = useState<{ foto: string; autorizada: boolean } | null | undefined>(undefined), box = useRef<HTMLInputElement>(null), [note, setNote] = useState('');
  const load = async () => { const { data } = await cloud!.from('pessoas_fotos').select('foto,autorizada').eq('perfil', id).maybeSingle(); setAt((data as { foto: string; autorizada: boolean } | null) ?? null); };
  const { busy, error, act } = useAction(load);
  useEffect(() => { load().catch(() => setAt(null)); }, [id]);
  const send = (foto: string | null, ok: boolean, text: string) => act(async () => { const { error: e } = await cloud!.rpc('foto_salvar', { p_pessoa: id, p_foto: foto, p_autorizada: ok }); if (e) throw new Error('Não consegui salvar a foto. Verifique a internet e tente de novo.'); setNote(text); });
  if (at === undefined) return null;
  return (
    <div className="photo-field">
      {at ? <img src={at.foto} alt={`Foto de ${name}`} /> : <span className="blank"><Icon name="user" /></span>}
      <b>Foto para a TV</b>
      <div className="row"><button type="button" disabled={busy} onClick={() => box.current?.click()}>{at ? 'Trocar foto' : 'Escolher foto'}</button>{at && <button type="button" className="danger" disabled={busy} onClick={() => send(null, false, 'Foto retirada.')}>Tirar</button>}
        {!isApp && <button type="button" disabled={busy} onClick={() => act(async () => save(await (await import('./servico/workPdf')).consentPdf(company, name), `autorizacao-de-foto-${name.normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase()}.pdf`))}>Papel para assinar</button>}</div>
      <input ref={box} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) act(async () => { const url = await face(f); const { error: er } = await cloud!.rpc('foto_salvar', { p_pessoa: id, p_foto: url, p_autorizada: at?.autorizada ?? false }); if (er) throw new Error('Não consegui salvar a foto. Verifique a internet e tente de novo.'); setNote('Foto salva.'); }); }} />
      {at && <label className="check"><input type="checkbox" checked={at.autorizada} disabled={busy} onChange={(e) => send(at.foto, e.target.checked, e.target.checked ? 'Autorizada. Aparece nas TVs com a opção de foto ligada.' : 'Sem autorização, a foto sai da TV.')} />Tenho a autorização assinada por {name.split(' ')[0]}</label>}
      <small role="status">{error || note || (at && !at.autorizada ? 'Sem a autorização, a foto não aparece na TV.' : 'Na TV aparece só a foto, sem o nome.')}</small>
    </div>
  );
}
