import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { isApp } from './native';
import { read, write } from './storage';
import blvck from './blvck-bloc.webp';

const frame = registerPlugin<{ cor(o: { cor: string }): Promise<void> }>('Janela');
const SEEN = 'syncronag-maps:abertura2';
const CREDIT = 5000, BRAND = 2600, FADE = 400;

/** Abertura do aplicativo, só na primeira vez: 5 s de "Criado por BLVCK BLOC" e depois Syncronag Maps. */
export function useIntro() {
  const [stage, setStage] = useState<'credit' | 'brand' | 'out' | null>(() => (isApp && !read(SEEN) ? 'credit' : null));
  useEffect(() => {
    if (!stage) return;
    // as barras do celular acompanham: preto no crédito, cor do aplicativo depois
    if (Capacitor.isPluginAvailable('Janela')) frame.cor({ cor: stage === 'credit' ? '#000000' : '#1f1a17' }).catch(() => {});
    const next = { credit: ['brand', CREDIT], brand: ['out', BRAND], out: [null, FADE] } as const;
    const [to, ms] = next[stage];
    const t = setTimeout(() => { if (stage === 'credit') write(SEEN, true); setStage(to); }, ms);
    return () => clearTimeout(t);
  }, [stage]);
  return stage;
}

export function Intro({ stage }: { stage: 'credit' | 'brand' | 'out' }) {
  return (
    <div className={`intro ${stage}`}>
      {stage === 'credit'
        ? <div key="credit" className="credit"><img src={blvck} alt="" width="112" height="112" /><p>Criado por<b>BLVCK BLOC</b></p></div>
        : <div key="brand" className="brand"><img src="./icon.svg" alt="" width="132" height="132" /><b>Syncronag Maps</b></div>}
    </div>
  );
}
