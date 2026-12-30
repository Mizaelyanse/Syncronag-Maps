import { useCallback, useEffect, useState } from 'react';
import { cloud } from '../cloud';

export type Seedling = { ordem: string; campo: string; quantidade: number; dia: string };
/** Mudas plantadas de verdade, ditas ao fechar a ordem do plantio. */
export function useSeedlings(on: boolean): [Seedling[], () => void] {
  const [list, setList] = useState<Seedling[]>([]);
  const load = useCallback(() => { if (on && cloud) cloud.from('mudas').select('ordem,campo,quantidade,dia').then(({ data }) => { if (data) setList(data as Seedling[]); }); }, [on]);
  useEffect(load, [load]);
  return [list, load];
}
