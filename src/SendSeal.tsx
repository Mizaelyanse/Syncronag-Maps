import { useState } from 'react';
import { Modal, useAction } from './Access';
import { formatPhone } from './doc';
import { linkOf, type SealRow } from './Seal';
import { save, sealFile, sealPdf } from './sealPdf';
import { access } from './session';

const day = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

/** O suporte baixa o PDF, anexa no WhatsApp do cliente e só então avisa que enviou. */
export function SendSeal({ seal, phone, who, request, onSent, onClose }: { seal: SealRow; phone: string; /** Quem pediu. */ who?: string; request?: string; onSent: () => Promise<void>; onClose: () => void }) {
  const [to, setTo] = useState(formatPhone(phone.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')));
  const [saved, setSaved] = useState(false);
  const { busy, error, act } = useAction(async () => {});
  const digits = to.replace(/\D/g, ''), ok = digits.length >= 10;
  const text = `Olá${who ? `, ${who}` : ''}! Segue em PDF a auditoria de ${seal.empresa_nome}, de ${day(seal.de)} a ${day(seal.ate)}.\n\nSelo ${seal.codigo}\nPara conferir: ${linkOf(seal.codigo)}`;
  return (
    <Modal title="Enviar a auditoria" onClose={busy ? undefined : onClose}>
      <p>{seal.empresa_nome}, de {day(seal.de)} a {day(seal.ate)}. Selo {seal.codigo}.</p>
      <ol className="send-steps">
        <li><b>Baixe o PDF</b><button className={saved ? '' : 'primary'} disabled={busy} onClick={() => act(async () => { try { save(await sealPdf(seal), sealFile(seal)); } catch { throw new Error('Não consegui montar o PDF. Verifique a internet e tente de novo.'); } setSaved(true); })}>{busy && !saved ? 'Montando' : saved ? 'Baixar de novo' : 'Baixar PDF'}</button></li>
        <li><b>Anexe na conversa</b><label>WhatsApp do cliente<input type="tel" inputMode="tel" value={to} onChange={(e) => setTo(formatPhone(e.target.value))} /></label>
          {ok ? <a className={saved ? 'button primary' : 'button'} target="_blank" rel="noreferrer" href={`https://wa.me/55${digits}?text=${encodeURIComponent(text)}`}>Abrir o WhatsApp</a> : <p>Informe o número com o DDD.</p>}
          <p>A mensagem já vai escrita. Arraste o PDF para a conversa e envie.</p></li>
        <li><b>Avise o cliente</b><button disabled={busy || !ok} onClick={() => act(async () => { await access({ acao: 'avisar_selo', empresa: seal.empresa, codigo: seal.codigo, whatsapp: digits, pedido: request }); await onSent(); onClose(); })}>Já enviei</button>
          <p>A Diretoria e a Coordenadoria recebem uma notificação dizendo que o PDF foi para este número.</p></li>
      </ol>
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button disabled={busy} onClick={onClose}>Enviar depois</button></div>
    </Modal>
  );
}
