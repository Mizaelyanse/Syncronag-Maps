import { truth } from './blame';
import { Brand } from './Brand';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Confirm, Modal, values } from './Access';
import { cloud } from './cloud';
import { Icon } from './Icon';
import { whats } from './contact';
import { isApp, isMobile } from './native';
import { qr } from './Seal';
import { access, type User } from './session';
import { read, write } from './storage';

/** Um celular com aplicativo autenticador, cadastrado na conta. */
type Phone = { id: string; friendly_name?: string; status: string; created_at: string };

const reason = (e: { code?: string }) =>
  e.code === 'mfa_verification_failed' ? 'Código incorreto. Use o que está aparecendo agora e confira se a hora do celular está automática.'
    : e.code === 'mfa_ip_address_mismatch' ? 'A rede deste aparelho mudou no meio do caminho. Tente de novo.'
      : e.code === 'over_request_rate_limit' ? 'Muitas tentativas. Espere alguns minutos.'
      : e.code === 'mfa_factor_name_conflict' ? 'Já existe um celular com este nome. Use outro.'
        : 'Não consegui conectar. Verifique a internet e tente de novo.';

/** Confere o código. O servidor recusa se a rede trocar de endereço entre pedir e conferir, comum em 4G: tenta de novo. */
async function verify(factorId: string, code: string) {
  for (let i = 0; ; i++) {
    const { error } = await cloud!.auth.mfa.challengeAndVerify({ factorId, code });
    if (error?.code !== 'mfa_ip_address_mismatch' || i === 5) return error;
  }
}

const CodeInput = () => <label>Código de 6 números<input name="codigo" className="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus /></label>;
const digits = (v: string) => v.replace(/\D/g, '');

/** Senha certa em conta com código ativado: falta o código do celular. */
export function CodeScreen({ onDone, onExit }: { onDone: () => Promise<void>; onExit: () => void }) {
  const [backup, setBackup] = useState(false), [lost, setLost] = useState(false);
  /** Passou do prazo, ou o código foi zerado: não há o que digitar, e sim o que ativar. */
  const { phones, load } = usePhones(), [fresh, setFresh] = useState(false);
  useEffect(() => { if (phones && !phones.length) setFresh(true); }, [phones]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  /** Tenta em cada celular da conta: a pessoa não precisa dizer qual é o dela. */
  async function check(code: string): Promise<string> {
    const { data, error } = await cloud!.auth.mfa.listFactors();
    if (error) return reason(error);
    let last: { code?: string } = {};
    for (const f of data.totp) {
      const error = await verify(f.id, code);
      if (!error) return '';
      last = error;
      if (error.code !== 'mfa_verification_failed') break;
    }
    return reason(last);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = values(e);
    setBusy(true);
    setError('');
    try {
      const wrong = backup ? (await access({ acao: 'usar_codigo_reserva', codigo: v.reserva }), '') : await check(digits(v.codigo));
      if (wrong) return setError(wrong);
      cloud!.rpc('registrar_entrada', { aplicativo: isApp }).then(() => {});
      await onDone();
    } catch (err: any) {
      setError(err.message);
    } finally { setBusy(false); }
  }
  if (fresh && phones) return (
    <div className="login"><form onSubmit={(e) => e.preventDefault()}><Brand size={56} /><h1>Ative o código no celular</h1><p>A sua conta cuida da fazenda, e por isso precisa dele. Leva um minuto.</p><button type="button" className="link" onClick={onExit}>Sair</button></form>
      <PhonesDialog me={{ nome: '', login: '' }} phones={phones} onChange={load} onClose={() => { if (phones.length) onDone(); else onExit(); }} forced /></div>
  );
  return (
    <div className="login">
      <form onSubmit={submit} key={String(backup)}>
        <Brand size={56} />
        <h1>Código do celular</h1>
        <p>{backup ? 'Digite um dos códigos reserva que você guardou. Ele vale uma vez e desliga o código no celular, para você ativar de novo.' : 'Só ao entrar em um aparelho novo, ou depois de sair da conta. Abra o autenticador e digite o código do Syncronag Maps.'}</p>
        {error && <p className="warn" role="alert">{error}</p>}
        {backup ? <label>Código reserva<input name="reserva" className="code" autoCapitalize="characters" autoComplete="off" maxLength={12} required autoFocus /></label> : <CodeInput />}
        <button className="primary" disabled={busy}>{busy ? 'Conferindo' : 'Entrar'}</button>
        <button type="button" className="link" onClick={() => { setBackup(!backup); setError(''); }}>{backup ? 'Usar o código do celular' : 'Usar um código reserva'}</button>
        <button type="button" className="link" onClick={() => setLost(!lost)}>Perdi o celular</button>
        {lost && <div className="lost"><p><b>Sem o celular e sem o código reserva?</b> Quem é do Escritório pede para a Diretoria ou Coordenadoria zerar, em Usuários. Diretoria e Coordenadoria falam com o suporte: a gente liga para o telefone do cadastro, confirma que é você e zera.</p><a className="button" href={whats('Olá! Perdi o celular do código do Syncronag Maps e preciso zerar.')} target="_blank" rel="noreferrer">Falar com o suporte</a></div>}
        <button type="button" className="link" onClick={onExit}>Voltar</button>
      </form>
    </div>
  );
}

/** Celulares que geram código para esta conta. `null` enquanto carrega. */
export function usePhones() {
  const [phones, setPhones] = useState<Phone[] | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await cloud!.auth.mfa.listFactors();
    if (!error) setPhones(data.totp as Phone[]);
  }, []);
  useEffect(() => { load(); }, []);
  return { phones, load };
}

const HIDDEN = 'syncronag-maps:dica-codigo';
/** Convite para ativar, no início do suporte. Some ao ativar ou ao dispensar. */
export function PhoneTip({ phones, onOpen }: { phones: Phone[] | null; onOpen: () => void }) {
  const [hidden, setHidden] = useState(() => !!read(HIDDEN));
  if (hidden || !phones || phones.length) return null;
  return (
    <div className="tip-row">
      <Icon name="phone" />
      <p><b>Proteja a conta de suporte.</b> Com o código no celular, ninguém entra só com a senha.</p>
      <div className="row"><button className="primary" onClick={onOpen}>Ativar</button><button onClick={() => { write(HIDDEN, true); setHidden(true); }}>Agora não</button></div>
    </div>
  );
}

function Qr({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.replaceChildren(qr(text)); }, [text]);
  return <div className="phone-qr" ref={ref} role="img" aria-label="QR para o aplicativo autenticador" />;
}

export function PhonesDialog({ me, phones, forced, onChange, onClose }: { me: Pick<User, 'nome' | 'login'>; /** Não dá para deixar para depois. */ forced?: boolean; phones: Phone[]; onChange: () => Promise<void>; onClose: () => void }) {
  const [step, setStep] = useState<'list' | 'name' | { id: string; uri: string; secret: string } | { codes: string[] }>(phones.length ? 'list' : 'name');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [removing, setRemoving] = useState<Phone | null>(null);

  const run = async (work: () => Promise<string | void>) => {
    setBusy(true);
    setError('');
    try { setError((await work()) || ''); } catch (e: any) { setError(truth(e.message)); } finally { setBusy(false); }
  };
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {});

  const start = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { nome } = values(e);
    run(async () => {
      // cadastro que ficou pela metade ocupa o nome
      const { data } = await cloud!.auth.mfa.listFactors();
      for (const f of data?.all ?? []) if (f.status !== 'verified') await cloud!.auth.mfa.unenroll({ factorId: f.id });
      const { data: made, error } = await cloud!.auth.mfa.enroll({ factorType: 'totp', friendlyName: nome.trim(), issuer: 'Syncronag Maps' });
      if (error) return reason(error);
      setStep({ id: made.id, uri: made.totp.uri, secret: made.totp.secret });
    });
  };
  const confirm = (id: string) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = digits(values(e).codigo);
    run(async () => {
      const error = await verify(id, code);
      if (error) return reason(error);
      const r = await access({ acao: 'ativar_celular', id });
      await onChange();
      setCopied(false);
      setStep(r.codigos ? { codes: r.codigos } : 'list');
    });
  };

  if (typeof step === 'object' && 'codes' in step) return (
    <Modal title="Guarde os códigos reserva">
      <p>Se você perder o celular, um deles libera a entrada. Guarde fora do celular, como num papel ou num gerenciador de senhas. Eles não aparecem de novo.</p>
      <pre className="codes">{step.codes.join('\n')}</pre>
      <div className="row"><button onClick={() => copy(step.codes.join('\n'))}>{copied ? 'Copiado' : 'Copiar'}</button><button className="primary" onClick={() => (forced ? onClose() : setStep('list'))}>Já guardei</button></div>
    </Modal>
  );
  if (typeof step === 'object') return (
    <Modal title="Ligue o celular à conta" onClose={onClose}>
      <form onSubmit={confirm(step.id)}>
        <p>1. No celular, abra seu aplicativo autenticador. Serve o Duo Mobile, o Google Authenticator ou outro.</p>
        <p>2. {isMobile ? 'Toque em Abrir no autenticador, ou leia este QR com outro celular.' : 'Nele, toque em + e leia este QR.'}</p>
        <Qr text={step.uri} />
        {isMobile && <div className="row"><a className="button" href={step.uri}>Abrir no autenticador</a></div>}
        <details><summary>Não consigo ler o QR</summary>
          <p>No autenticador, escolha "inserir chave" e cole:</p>
          <pre>{step.secret}</pre>
          <div className="row"><button type="button" onClick={() => copy(step.secret)}>{copied ? 'Copiado' : 'Copiar chave'}</button></div>
        </details>
        <p>3. Digite o código que apareceu.</p>
        <CodeInput />
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>Ativar</button><button type="button" onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
  if (step === 'name') return (
    <Modal title="Código no celular" onClose={onClose}>
      <form onSubmit={start}>
        <p>Além da senha, a entrada vai pedir um código que muda a cada 30 segundos. É grátis e funciona sem internet no celular.</p>
        <label>Nome deste celular<input name="nome" defaultValue={(me.nome ? `Celular de ${me.nome}` : 'Meu celular').slice(0, 40)} maxLength={40} required /></label>
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>Continuar</button><button type="button" onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
  return (
    <Modal title="Código no celular" onClose={onClose}>
      <p>Qualquer um destes celulares gera o código para entrar{me.login && ` com o usuário ${me.login}`}.</p>
      <ul className="users phones">
        {phones.map((f) => (
          <li key={f.id}><div><b>{f.friendly_name}</b><span>Desde {new Date(f.created_at).toLocaleDateString('pt-BR')}</span></div>
            <div className="acts">{phones.length > 1 && <button className="danger" disabled={busy} onClick={() => setRemoving(f)}>Remover</button>}</div></li>
        ))}
      </ul>
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row">
        <button onClick={() => { setError(''); setStep('name'); }}>Adicionar outro celular</button>
        <button disabled={busy} onClick={() => run(async () => { const r = await access({ acao: 'novos_codigos' }); setCopied(false); setStep({ codes: r.codigos }); })}>Gerar novos códigos reserva</button>
        <button onClick={onClose}>Fechar</button>
      </div>
      {removing && <Confirm title={`Remover ${removing.friendly_name}?`} ok="Remover" onClose={() => setRemoving(null)}
        text="Ele deixa de gerar código para esta conta. Os outros continuam valendo."
        onYes={() => { const { id } = removing; setRemoving(null); run(async () => { await access({ acao: 'remover_celular', id }); await onChange(); }); }} />}
    </Modal>
  );
}
