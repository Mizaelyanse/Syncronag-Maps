import { useEffect, useState } from 'react';
import { cloud } from './cloud';

/** Antes de excluir: quantas televisões vão parar. */
export function TvsOf({ company }: { company: string }) {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => { cloud!.rpc('tvs_da_empresa', { p_empresa: company }).then(({ data }) => { if (typeof data === 'number') setN(data); }); }, [company]);
  return n ? <p className="notice"><b>{n === 1 ? '1 TV ligada vai parar' : `${n} TVs ligadas vão parar`}.</b> {n === 1 ? 'Ela mostra' : 'Elas mostram'} que a empresa foi encerrada, com um botão para ligar em outra.</p> : null;
}
