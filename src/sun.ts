import { useEffect, useState } from 'react';
import { read, write } from './storage';

const KEY = 'syncronag-maps:modo-sol';

/** Modo sol: fundo branco, letras maiores e cores vivas, para ler o celular sob sol forte. Só na tela do mapa. */
export function useSun(): [boolean, (v: boolean) => void] {
  const [sun, setSun] = useState(() => read(KEY) === true);
  useEffect(() => {
    document.documentElement.toggleAttribute('data-sun', sun);
    return () => { document.documentElement.removeAttribute('data-sun'); };
  }, [sun]);
  return [sun, (v) => { setSun(v); write(KEY, v); }];
}
