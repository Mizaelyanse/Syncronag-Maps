import { useEffect, useState } from 'react';
import { Modal, useAction } from './Access';
import type { Profile } from './Access';
import { cloud } from './cloud';
import { deviceName } from './Devices';
import { formatPhone } from './doc';
import { access, ROLE } from './session';

type State = { precisa: boolean; ate: string | null; desde: string | null; aparelhos: { agente: string; visto: string }[] };
/** O código e os aparelhos de uma pessoa. A senha ninguém vê. */
export function Safety({ person: p, version }: { person: Profile; version: number }) {
  const [s, setS] = useState<State | null>(null);
  useEffect(() => { let on = true; cloud!.rpc('pessoa_seguranca', { p_pessoa: p.id }).then(({ data }) => { if (on && Array.isArray((data as State | null)?.aparelhos)) setS(data as State); }); return () => { on = false; }; }, [p.id, version]);
  if (!s) return null;
  const names = [...new Set(s.aparelhos.map((d) => deviceName(d.agente)))];
  return (
    <div className="safety">
      {s.precisa && <div><b>Código no celular {s.desde ? <em className="ok">Protegido</em> : <em>Falta ativar</em>}</b><span>{s.desde ? `Ligado desde ${new Date(s.desde).toLocaleDateString('pt-BR')}` : s.ate ? (Date.parse(s.ate) <= Date.now() ? (p.papel === 'SUPORTE' ? 'Vai ativar assim que entrar' : 'Continua entrando, e a tela lembra') : `Tem até ${new Date(s.ate).toLocaleDateString('pt-BR')}`) : 'Ainda não abriu a versão que pede'}</span></div>}
      <div><b>{s.aparelhos.length === 0 ? 'Nenhum aparelho conectado' : s.aparelhos.length === 1 ? '1 aparelho conectado' : `${s.aparelhos.length} aparelhos conectados`}</b>{names.length > 0 && <span>{names.join(', ')}</span>}</div>
    </div>
  );
}
/** Antes de zerar: é a pessoa mesmo? O que foi conferido fica registrado. */
export function ResetCode({ person: p, phone, support, onDone, onClose }: { person: Profile; /** O do cadastro. Nunca o de quem pediu. */ phone?: string; support: boolean; onDone: () => Promise<void>; onClose: () => void }) {
  const [called, setCalled] = useState(false), [knew, setKnew] = useState(false), [why, setWhy] = useState(''), { busy, error, act } = useAction(onDone), ready = !!why.trim() && (!support || (called && knew));
  return (
    <Modal title={support ? `É ${p.nome.split(' ')[0]} mesmo?` : `Zerar o código de ${p.nome}?`} onClose={busy ? undefined : onClose}>
      <p>{ROLE[p.funcao]}. {support ? 'Marque o que você conferiu.' : 'Confirme com a pessoa, de preferência ao vivo, antes de zerar.'}</p>
      {support && <>
        <label className="check safe-check"><input type="checkbox" checked={called} onChange={(e) => setCalled(e.target.checked)} /><span><b>Liguei para o telefone do cadastro</b><small>{phone ? `${formatPhone(phone)}. ` : 'Sem telefone cadastrado: use o da empresa, na ficha. '}Nunca para o número que pediu.</small></span></label>
        <label className="check safe-check"><input type="checkbox" checked={knew} onChange={(e) => setKnew(e.target.checked)} /><span><b>Confirmou dados da fazenda</b><small>Nomes de talhões, de pessoas ou do último serviço.</small></span></label></>}
      <label>Motivo<input value={why} maxLength={200} placeholder="Trocou de celular" onChange={(e) => setWhy(e.target.value)} /></label>
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy || !ready} onClick={() => act(async () => { await access({ acao: 'zerar_codigo', id: p.id, telefone: called, dados: knew, motivo: why.trim() }); onClose(); })}>{busy ? 'Zerando' : 'Zerar e avisar a Diretoria'}</button><button disabled={busy} onClick={onClose}>Cancelar</button></div>
      <p className="solo-soft">Fica registrado quem fez e quando. A pessoa sai de todos os aparelhos e, ao entrar, o sistema pede para ativar outro.</p>
    </Modal>
  );
}
