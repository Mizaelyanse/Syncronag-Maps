import { useState, type FormEvent } from 'react';
import { visitIn } from './session';

/** "27/12 às 10:30" */
export const until = (iso: string) => { const d = new Date(iso); return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`; };
export const spaced = (n: string) => n.replace(/\D/g, '').slice(0, 8).replace(/^(\d{4})(\d)/, '$1 $2');

/** O link já leva a empresa, sem acento nem %20. */
export const visitLink = (site: string, empresa: string) => `${site}?visita=${encodeURIComponent(empresa.normalize('NFD').replace(/[\u0300-\u036f]/g, '')).replace(/%20/g, '+')}`;

/** Entrada do visitante: só a empresa e o número que o administrador mandou. */
export function VisitForm({ company, notice, onBack }: { company: string; /** Por que o acesso anterior acabou. */ notice: string; onBack: () => void }) {
  const [empresa, setEmpresa] = useState(company);
  const [numero, setNumero] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError((await visitIn(empresa, numero)) ?? '');
    setBusy(false);
  }
  return (
    <div className="login">
      <form onSubmit={submit}>
        <img src="./icon.svg" alt="" width="56" height="56" />
        <h1>Entrar como visitante</h1>
        {(error || notice) && <p className="warn" role="alert">{error || notice}</p>}
        <label>Empresa<input value={empresa} required autoFocus={!company} autoComplete="organization" onChange={(e) => setEmpresa(e.target.value)} /></label>
        <label>Número de visitante<input className="code" value={numero} required autoFocus={!!company} inputMode="numeric" autoComplete="off" pattern="\d{4} \d{4}" title="São 8 números" placeholder="0000 0000" onChange={(e) => setNumero(spaced(e.target.value))} /></label>
        <button className="primary" disabled={busy}>{busy ? 'Entrando' : 'Entrar'}</button>
        <button type="button" className="link" onClick={onBack}>Tenho usuário e senha</button>
      </form>
      <small>Imagem: INPE, CBERS-4A, CC BY 4.0, modificada</small>
    </div>
  );
}
