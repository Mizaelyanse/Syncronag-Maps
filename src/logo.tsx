import { useEffect, useState } from 'react';
import { cloud } from './cloud';
import { access, type User } from './session';
import { drop, read, write } from './storage';

/** Cópia no aparelho, para aparecer sem internet. Trocada quando muda a empresa ou a versão. */
const KEY = 'syncronag-maps:logo';
type Copy = { of: string; image: string };

export async function fetchLogo(company: string): Promise<string | null> {
  const { data } = await cloud!.from('empresas_logo').select('imagem').eq('empresa', company).maybeSingle();
  return data?.imagem ?? null;
}

export function useLogo(user: User | null): string | null {
  const of = user?.logo ? `${user.empresa}:${user.logo}` : '';
  const [copy, setCopy] = useState<Copy | null>(() => read(KEY));
  useEffect(() => {
    if (!of) { drop(KEY); return setCopy(null); }
    if (copy?.of === of) return;
    let on = true;
    fetchLogo(user!.empresa).then((image) => {
      if (!on || !image) return;
      write(KEY, { of, image });
      setCopy({ of, image });
    }, () => {});
    return () => { on = false; };
  }, [of]);
  return of && copy?.of.startsWith(`${user!.empresa}:`) ? copy.image : null;
}

/** Reduz a imagem escolhida. Passar pela tela de desenho também descarta tudo o que não é imagem. */
export async function shrink(file: File, /** Foto não precisa de fundo transparente: cabe maior. */ photo = false): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('Este arquivo não é uma imagem que dê para usar. Tente PNG ou JPG.'); });
  for (const size of photo ? [720, 540, 360] : [360, 240, 160]) {
    const k = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bitmap.width * k));
    c.height = Math.max(1, Math.round(bitmap.height * k));
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(bitmap, 0, 0, c.width, c.height);
    for (const url of photo ? [c.toDataURL('image/jpeg', 0.82)] : [c.toDataURL('image/png'), c.toDataURL('image/webp', 0.88)]) if (url.length <= 110000) return url;
  }
  throw new Error('A imagem é grande demais. Tente outra.');
}

/** Escolher ou tirar o logo da empresa. */
export function LogoField({ company, image, onChange }: { /** Só o suporte informa; o ADM cuida da própria. */ company?: string; image: string | null; onChange: (image: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(work: () => Promise<string | null>) {
    setBusy(true);
    setError('');
    try {
      const imagem = await work();
      await access({ acao: 'definir_logo', empresa: company, imagem });
      onChange(imagem);
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }
  return (
    <div className="logo-field">
      <h3>Logo da empresa</h3>
      <div>
        {image ? <img src={image} alt="Logo da empresa" /> : <span>Sem logo</span>}
        <label className="button">{busy ? 'Enviando' : image ? 'Trocar' : 'Escolher imagem'}
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(() => shrink(f)); }} />
        </label>
        {image && <button type="button" disabled={busy} onClick={() => run(async () => null)}>Tirar</button>}
      </div>
      <p>Aparece no menu, no mapa impresso e na auditoria.</p>
      {error && <p className="warn" role="alert">{error}</p>}
    </div>
  );
}
