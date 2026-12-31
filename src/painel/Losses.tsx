import { useEffect, useMemo, useState } from 'react';
import { useAction } from '../Access';
import { cloud } from '../cloud';
import { Page } from '../os/Page';
import { Grid, type Col } from '../pasta/Grid';
import { lossBy, sizes, SOURCE, type Loss, type Sum } from './losses';
import { reais } from './tanks';

const columns: Col<Loss>[] = [{ key: 'data', name: 'Data', v: (x) => x.data, date: true }, { key: 'tipo', name: 'Tipo', v: (x) => SOURCE[x.fonte].split(':')[0], pick: true }, { key: 'lugar', name: 'Tonel ou produto', v: (x) => x.lugar, pick: true }, { key: 'qtd', name: 'Quantidade', right: true, v: (x) => Number(x.qtd), text: (x) => sizes({ [x.unidade]: Number(x.qtd) }) }, { key: 'motivo', name: 'Motivo', v: (x) => x.motivo, pick: true }, { key: 'valor', name: 'Valor', right: true, v: (x) => (x.valor === null ? null : Number(x.valor)), text: (x) => (x.valor === null ? (x.antiga ? '' : 'sem preço') : reais(Number(x.valor))), sum: (n) => (n ? reais(n) : '') }, { key: 'obs', name: 'Observação', v: (x) => x.observacao }, { key: 'por', name: 'Lançado por', v: (x) => x.por_nome, pick: true }];
const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
/** O que se perdeu, em quantidade e dinheiro: por tonel, por motivo e por mês. */
export function LossesPage({ onBack }: { onBack: () => void }) {
  const [again, setAgain] = useState(0), now = new Date().getFullYear(), [year, setYear] = useState(now), [month, setMonth] = useState(''), [got, setGot] = useState<{ linhas: Loss[]; leite_medio: number | null } | null>(null), { error, act } = useAction(async () => {});
  useEffect(() => { let on = true; setGot(null); act(async () => { const { data, error: e } = await cloud!.rpc('perdas', { p_ano: year }); if (e) throw new Error('Não consegui carregar as perdas. Verifique a internet e tente de novo.'); if (on) setGot(data as typeof got); }); return () => { on = false; }; }, [year, again]);
  const list = useMemo(() => (got?.linhas ?? []).filter((x) => !month || x.data.slice(5, 7) === month), [got, month]), real = list.filter((x) => !x.antiga), old = list.filter((x) => x.antiga);
  const total = real.reduce((n, x) => n + Number(x.valor ?? 0), 0), missing = lossBy(real.filter((x) => x.valor === null), (x) => SOURCE[x.fonte]);
  const kinds = lossBy(real, (x) => x.fonte), months = MONTHS.map((name, i) => ({ name, of: (got?.linhas ?? []).filter((x) => !x.antiga && +x.data.slice(5, 7) === i + 1) })).filter((m) => m.of.length);
  const line = (s: Sum, name = s.name) => <li key={s.name}><div><b>{name}</b><span>{sizes(s.qtd)}</span></div><strong>{s.valor ? reais(s.valor) : 'sem preço'}{s.valor > 0 && Object.keys(s.sem).length > 0 && <small>{sizes(s.sem)} sem preço</small>}</strong></li>;
  return (
    <Page icon="silo" title="Perdas" back="Voltar" onBack={onBack}>
      <div className="solo-title"><div><h2>Perdas em {month ? `${MONTHS[+month - 1].toLowerCase()} de ` : ''}{year}</h2><p className="solo-soft">O que foi descartado, com o motivo. Acerto de contagem não entra.</p></div>{got && <strong className="loss-total">{reais(total)}</strong>}</div>
      <div className="herd-dates"><label>Ano<select value={year} onChange={(e) => { setYear(+e.target.value); setMonth(''); }}>{[now, now - 1, now - 2].map((y) => <option key={y}>{y}</option>)}</select></label><label>Mês<select value={month} onChange={(e) => setMonth(e.target.value)}><option value="">Ano inteiro</option>{MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}</select></label></div>
      {error && <p className="warn retry" role="alert"><span>{error}</span><button type="button" onClick={() => setAgain((n) => n + 1)}>Tentar de novo</button></p>}
      {!got && !error && <p className="solo-soft">Carregando.</p>}
      {got && !real.length && <p className="empty">Nenhuma perda lançada {month ? 'neste mês' : 'neste ano'}.</p>}
      {missing.length > 0 && <p className="warn">Falta o preço de {missing.map((m) => `${sizes(m.sem)} de ${m.name.split(':')[0].toLowerCase()}`).join(', ')}. {missing.some((m) => m.name === 'Leite') && 'O do leite vem do preço de venda, na saída para o laticínio.'}</p>}
      {real.length > 0 && <>
        <section><h3>Por tipo</h3><ul className="loss-list">{kinds.map((s) => line(s, SOURCE[s.name as Loss['fonte']]))}</ul></section>
        <div className="loss-two">
          <section><h3>Por motivo</h3>{kinds.map((k) => <div key={k.name} className="loss-why"><b>{SOURCE[k.name as Loss['fonte']].split(':')[0]}</b><ul className="loss-list">{lossBy(real.filter((x) => x.fonte === k.name), (x) => x.motivo).map((s) => line(s))}</ul></div>)}</section>
          <section><h3>Por tonel ou produto</h3><ul className="loss-list">{lossBy(real, (x) => x.lugar).map((s) => line(s))}</ul></section>
        </div>
        {!month && months.length > 0 && <section><h3>Mês a mês</h3><ul className="loss-list">{months.map((m) => line({ ...lossBy(m.of, () => m.name)[0] }))}</ul></section>}
        <section><Grid inline newest name="Lançamentos" rows={real} id={(x) => x.id} day="data" by={['tipo', 'Todos os tipos']} find="Buscar por produto, motivo, pessoa" file={`perdas-${year}`} empty="Nenhuma perda." cols={columns} /></section></>}
      {old.length > 0 && <section><h3>Lançadas antes como "perda ou acerto"</h3><p className="solo-soft">Não dá para saber qual era perda e qual era acerto. Ficam aqui, fora da soma.</p><Grid inline newest name="Sem separar perda de acerto" rows={old} id={(x) => x.id} day="data" find="Buscar" file={`perdas-antigas-${year}`} empty="" cols={columns} /></section>}
    </Page>
  );
}
