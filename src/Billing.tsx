import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAction, values } from './Access';
import { when } from './auditLog';
import { cloud } from './cloud';
import { access } from './session';

export type Bill = { empresa: string; plano: string; valor: number | null; periodo: 'mensal' | 'anual'; vence_em: string | null; avisar: boolean; dias: number[] };
type Payment = { id: number; referente: string; valor: number | null; em: string; por_nome: string };

const br = (d: string) => d.split('-').reverse().join('/');
const money = (v: number | null) => (v === null ? '' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
/** Dias desde o vencimento: positivo é atraso. */
export const daysLate = (b?: Bill) => {
  if (!b?.vence_em) return null;
  const d = new Date(), [y, m, day] = b.vence_em.split('-').map(Number);
  return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(y, m - 1, day)) / 864e5);
};
const days = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
export function billText(b?: Bill) {
  const d = daysLate(b);
  return d === null ? '' : d > 0 ? `Pagamento atrasado há ${days(d)}` : d === 0 ? 'Vence hoje' : `Em dia, vence em ${days(-d)}`;
}
const REMIND = [[-10, '10 dias antes'], [-5, '5 dias antes'], [-1, '1 dia antes'], [0, 'No dia'], [1, '1 dia depois'], [7, '7 dias depois'], [15, '15 dias depois'], [30, '30 dias depois']] as const;

/** Plano, vencimento e lembretes de um cliente. Só o suporte vê. Nada aqui bloqueia o acesso sozinho. */
export function Billing({ company, bill, reload }: { company: string; bill?: Bill; reload: () => Promise<void> }) {
  const [paid, setPaid] = useState<Payment[]>([]);
  const [saved, setSaved] = useState('');
  const [remind, setRemind] = useState(bill?.avisar ?? false);
  const load = useCallback(async () => {
    const { data } = await cloud!.from('pagamentos').select('id,referente,valor,em,por_nome').eq('empresa', company).order('em', { ascending: false }).limit(60);
    if (data) setPaid(data as Payment[]);
  }, [company]);
  useEffect(() => { load(); }, [load]);
  const { busy, error, act } = useAction(async () => { await Promise.all([reload(), load()]); });
  const late = daysLate(bill);

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = values(e), dias = new FormData(e.currentTarget).getAll('dias').map(Number);
    setSaved('');
    act(async () => { await access({ acao: 'salvar_financeiro', empresa: company, plano: v.plano, valor: v.valor, periodo: v.periodo, vence_em: v.vence_em, avisar: remind, dias }); setSaved('Salvo'); });
  }
  const pay = () => act(async () => {
    const { proximo } = await access({ acao: 'registrar_pagamento', empresa: company, referente: bill!.vence_em });
    setSaved(`Pagamento registrado. Próximo vencimento em ${br(proximo)}`);
  });

  return <>
    {bill?.vence_em && (
      <div className={late! > 0 ? 'bill late' : 'bill'}>
        <p><b>{billText(bill)}</b><span>Vencimento em {br(bill.vence_em)}{bill.valor !== null && `, ${money(bill.valor)}`}</span></p>
        <button className="primary" disabled={busy} onClick={pay}>Registrar pagamento</button>
      </div>
    )}
    <form className="sheet" key={bill?.vence_em ?? 'novo'} onSubmit={save} onChange={() => setSaved('')}>
      <label>Plano<input name="plano" defaultValue={bill?.plano} maxLength={60} /></label>
      <label>Valor em reais<input name="valor" inputMode="decimal" placeholder="149,90" defaultValue={bill?.valor == null ? '' : Number(bill.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} /></label>
      <label>Cobrança<select name="periodo" defaultValue={bill?.periodo ?? 'mensal'}><option value="mensal">Mensal</option><option value="anual">Anual</option></select></label>
      <label>Próximo vencimento<input name="vence_em" type="date" defaultValue={bill?.vence_em ?? ''} /></label>
      <label className="check full"><input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} />Avisar a Diretoria e a Coordenadoria do cliente automaticamente</label>
      {remind && <fieldset className="full remind"><legend>Quando avisar</legend>{REMIND.map(([n, label]) => <label key={n} className="check"><input type="checkbox" name="dias" value={n} defaultChecked={(bill?.dias ?? [-5, 1, 7]).includes(n)} />{label}</label>)}</fieldset>}
      <p className="full">O aviso sai de manhã, no sininho do cliente. O sistema nunca bloqueia ninguém por atraso: isso continua sendo decisão sua.</p>
      {error && <p className="warn full" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy}>Salvar</button>{saved && !busy && <span>{saved}</span>}</div>
    </form>
    {paid.length > 0 && <><h3>Pagamentos registrados</h3><ul className="log">{paid.map((p) => <li key={p.id}><time dateTime={p.em}>{when(p.em)}</time><div><b>Vencimento {br(p.referente)}{p.valor !== null && `, ${money(p.valor)}`}</b><span>{p.por_nome}</span></div></li>)}</ul></>}
  </>;
}
