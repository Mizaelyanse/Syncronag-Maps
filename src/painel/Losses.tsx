import { useEffect, useState } from 'react';
import { useAction } from '../Access';
import { cloud } from '../cloud';
import { Page } from '../os/Page';
import { Grid } from '../pasta/Grid';
import { lossColumns, type Loss } from './losses';

/** O que se perdeu, em uma planilha só: busca, filtros, datas, soma no rodapé e Excel. */
export function LossesPage({ onBack }: { onBack: () => void }) {
  const [again, setAgain] = useState(0), now = new Date().getFullYear(), [year, setYear] = useState(now), [rows, setRows] = useState<Loss[] | null>(null), { error, act } = useAction(async () => {});
  useEffect(() => { let on = true; setRows(null); act(async () => { const { data, error: e } = await cloud!.rpc('perdas', { p_ano: year }); if (e) throw new Error('Não consegui carregar as perdas. Verifique a internet e tente de novo.'); if (on) setRows((data as { linhas: Loss[] }).linhas ?? []); }); return () => { on = false; }; }, [year, again]);
  const years = <label className="loss-year">Ano<select value={year} onChange={(e) => setYear(+e.target.value)}>{[now, now - 1, now - 2].map((y) => <option key={y}>{y}</option>)}</select></label>;
  return (
    <Page icon="silo" title="Perdas" back="Voltar" onBack={onBack}>
      {error && <p className="warn retry" role="alert"><span>{error}</span><button type="button" onClick={() => setAgain((n) => n + 1)}>Tentar de novo</button></p>}
      {!rows && !error && <p className="solo-soft">Carregando.</p>}
      {rows && <Grid key={year} newest name={`Perdas em ${year}`} actions={years} rows={rows} id={(x) => x.id} day="data" by={['tipo', 'Todos os tipos']} find="Buscar por produto, motivo, pessoa" file={`perdas-${year}`} empty="Nenhuma perda lançada neste ano." cols={lossColumns} />}
    </Page>
  );
}
