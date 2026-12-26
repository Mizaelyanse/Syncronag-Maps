import { Brand } from './Brand';
import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { isApp } from './native';
import { read, write } from './storage';

export const frame = registerPlugin<{ cor(o: { cor: string }): Promise<void> }>('Janela');
const SEEN = 'syncronag-maps:abertura2';
const BRAND = 2600, FADE = 400;

/** Abertura do aplicativo, só na primeira vez. */
export function useIntro() {
  const [stage, setStage] = useState<'brand' | 'out' | null>(() => (isApp && !read(SEEN) ? 'brand' : null));
  useEffect(() => {
    if (!stage) return;
    if (Capacitor.isPluginAvailable('Janela')) frame.cor({ cor: '#1f1a17' }).catch(() => {});
    const t = setTimeout(() => { write(SEEN, true); setStage(stage === 'brand' ? 'out' : null); }, stage === 'brand' ? BRAND : FADE);
    return () => clearTimeout(t);
  }, [stage]);
  return stage;
}

export function Intro({ stage }: { stage: 'brand' | 'out' }) {
  return <div className={`intro ${stage}`}><div className="brand"><Brand size={132} /><b>Syncronag Maps</b></div></div>;
}
