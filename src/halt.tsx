import { useEffect, useState } from 'react';
import { Modal } from './Access';
import { Brand } from './Brand';
import { cloud } from './cloud';
import { PHONE, whats } from './contact';
import { deny, setHalted } from './halted';
import { Icon } from './Icon';
import { OpenOccurrence } from './ocorrencia/Operator';
import { overText, until } from './limits';
import type { User } from './session';

const day = (d: string) => d.slice(0, 10).split('-').reverse().join('/');
/** O contrato venceu. A chefia sabe o motivo; o operador, nunca: isso não é assunto dele. */
export function Halt({ user }: { user: User }) {
  const [told, setTold] = useState(false), [quiet, setQuiet] = useState(false), chief = user.papel === 'ADM', stopped = user.parada === 'consulta', over = user.excesso, byLimit = !!over?.travado && !user.planoAte;
  setHalted(stopped);
  useEffect(() => { const f = () => setTold(true); addEventListener(deny, f); return () => { removeEventListener(deny, f); setHalted(false); }; }, []);
  const call = <a className="button primary" href={whats('Olá! Quero falar sobre o plano da nossa fazenda.')} target="_blank" rel="noreferrer">Falar com a Syncronag</a>;
  return <>
    {(stopped || over || (chief && user.planoAte)) && !quiet && <div className={`plan-halt ${stopped ? 'stopped' : ''}`} role="status"><Icon name={stopped ? 'lock' : 'alert'} /><p><b>{over && !stopped ? 'A fazenda passou do contrato' : stopped ? 'Só consulta' : `O plano venceu em ${day(user.planoAte!)}`}</b><span>{over && !stopped ? `${overText(over.itens)}. Ajuste até ${until(over.prazo)}, ou fale com a gente.` : byLimit ? (user.papel === 'TECNICO' ? 'Dá para ver tudo, mas não lançar. O serviço que já começou termina normalmente.' : `${overText(over!.itens)}. Tire o que passou, e tudo volta sozinho. Nada foi apagado.`) : stopped ? (chief ? `O plano venceu em ${day(user.planoAte!)}. Dá para ver tudo, mas não lançar. Nada foi apagado.` : 'Dá para ver tudo, mas não lançar. O serviço que já começou termina normalmente.') : 'Tudo continua funcionando por 7 dias. Se já pagou, desconsidere.'}</span></p>{(chief || (over && user.papel === 'EDITOR')) && call}<button aria-label="Fechar o aviso" onClick={() => setQuiet(true)}><Icon name="close" /></button></div>}
    {told && <Modal title="Só consulta no momento" onClose={() => setTold(false)}><p>{byLimit && user.papel !== 'TECNICO' ? `A fazenda passou do contrato: ${overText(over!.itens)}. Tire o que passou, e tudo volta sozinho. Nada foi apagado.` : chief ? 'O plano da fazenda venceu. Vocês continuam vendo tudo, mas não dá para lançar. Nada foi apagado.' : 'Dá para ver tudo, mas não lançar. Fale com a Diretoria ou a Coordenadoria da fazenda.'}</p><p>Ocorrência e serviço que já começou continuam funcionando.</p><div className="row">{chief && call}<button onClick={() => setTold(false)}>Entendi</button></div></Modal>}
  </>;
}

/** Bloqueada pelo contrato: os dados estão guardados, e a ocorrência continua entrando. */
export function BlockedScreen({ chief, company, onExit, onCheck }: { chief: boolean; company: string; onExit: () => void; onCheck: () => Promise<void> }) {
  const [open, setOpen] = useState(false), [note, setNote] = useState('');
  return <div className="login"><form onSubmit={(e) => e.preventDefault()}>
    <Brand size={56} /><h1>{chief ? 'O plano da fazenda venceu' : 'O sistema está parado'}</h1>
    <p>{chief ? `O acesso de ${company} está bloqueado até renovar. Tudo está guardado, e nada foi apagado.` : 'Fale com a Diretoria ou a Coordenadoria da fazenda. O que você já tinha feito está guardado e continua sendo enviado.'}</p>
    {chief && <><a className="button primary" href={whats('Olá! Quero renovar o plano da nossa fazenda.')} target="_blank" rel="noreferrer">Falar com a Syncronag</a><p><a href={`tel:${PHONE.replace(/\D/g, '')}`}>{PHONE}</a></p></>}
    <button type="button" onClick={() => setOpen(true)}>Registrar ocorrência</button>
    {note && <p role="status">{note}</p>}
    <button type="button" className="link" onClick={onCheck}>Já resolveram, tentar de novo</button><button type="button" className="link" onClick={onExit}>Sair</button>
  </form>
  {open && <OpenOccurrence about="" machines={[]} machine={null} phones={[]} onClose={() => setOpen(false)} onSend={async (o) => { setOpen(false); const { error } = await cloud!.rpc('ocorrencia_abrir', { p_id: crypto.randomUUID(), p: { ...o, em: new Date().toISOString() } }); setNote(error ? 'Não consegui mandar. Verifique a internet e tente de novo.' : 'Ocorrência registrada. A fazenda vai ver.'); }} />}
  </div>;
}
