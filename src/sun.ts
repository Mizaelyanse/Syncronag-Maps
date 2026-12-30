import { useEffect, useState } from 'react';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { isApp } from './native';
import { frame } from './Intro';
import { read, write } from './storage';

const KEY = 'syncronag-maps:modo-sol';
/** A faixa do relógio e a de baixo, na cor da tela. Se o Android não trocar a cor das letras, ficam escuras como sempre. */
function paintBars(light: boolean) {
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', light ? '#ffffff' : '#1f1a17');
  if (isApp) SystemBars.setStyle({ style: light ? SystemBarsStyle.Light : SystemBarsStyle.Dark }).then(() => frame.cor({ cor: light ? '#ffffff' : '#1f1a17' })).catch(() => {});
}

/** Tela clara ou escura, no sistema inteiro: barras, botões, tabelas e janelas. No celular, que trabalha na claridade, a clara é a normal. No computador começa escura, e a clara tem cores calmas. */
export function useSun(worker = false): [boolean, (v: boolean) => void] {
  const key = worker ? `${KEY}-campo` : KEY, [sun, setSun] = useState(() => (worker ? read(key) !== false : read(key) === true));
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute('data-sun', sun);
    root.toggleAttribute('data-campo', worker);
    root.toggleAttribute('data-mesa', !worker);
    // ao girar, o Android volta a pintar a faixa com a cor de fábrica
    let t = 0;
    const again = () => { clearTimeout(t); t = window.setTimeout(() => paintBars(sun), 400); };
    if (worker) { paintBars(sun); addEventListener('resize', again); }
    return () => { clearTimeout(t); removeEventListener('resize', again); root.removeAttribute('data-sun'); root.removeAttribute('data-campo'); root.removeAttribute('data-mesa'); if (worker) paintBars(false); };
  }, [sun]);
  return [sun, (v) => { setSun(v); write(key, v); }];
}
