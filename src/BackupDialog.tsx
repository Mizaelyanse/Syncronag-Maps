import { useEffect, useState } from 'react';
import { Modal, useAction } from './Access';
import { makeBackup, openBackup, rehearse, restore, summary, type Opened, type Result, type Step } from './backup';
import { cloud } from './cloud';
import { isApp } from './native';

export const saveZip = (bytes: Uint8Array, name: string) => { const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/zip' })); Object.assign(document.createElement('a'), { href: url, download: name }).click(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
const useSteps = () => { const [at, setAt] = useState<[number, number, string] | null>(null); const step: Step = (a, b, c) => setAt([a, b, c]); return { at, step, clear: () => setAt(null) }; };
const Steps = ({ at }: { at: [number, number, string] | null }) => at && <div className="progress" role="status"><p>{at[2]}</p><progress max={at[1]} value={at[0]} aria-label={at[2]} /></div>;
export const size = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`), br = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

/** A chefia e o Escritório levam a cópia da fazenda para o pen drive. */
export function BackupDialog({ map, onClose }: { map?: string; onClose: () => void }) {
  const { busy, error, act } = useAction(async () => {}), { at, step, clear } = useSteps(), [done, setDone] = useState<{ name: string; bytes: Uint8Array; missed: number } | null>(null), [last, setLast] = useState<string | null>();
  useEffect(() => { cloud!.rpc('backup_ultimo').then(({ data, error: e }) => { if (!e) setLast(data as string | null); }); }, []);
  const go = () => act(async () => { try { const b = await makeBackup(null, step, map); setDone(b); saveZip(b.bytes, b.name); } finally { clear(); } });
  return <Modal title="Guardar cópia completa" onClose={busy ? undefined : onClose}>
    {done ? <>
      <p className="done" role="status">Cópia pronta: {size(done.bytes.length)}.</p>
      {done.missed > 0 && <p className="warn" role="alert">{done.missed === 1 ? 'Um PDF ou foto não veio' : `${done.missed} PDFs ou fotos não vieram`}. Os dados estão completos. Faça outra cópia mais tarde.</p>}
      <p>O arquivo está na pasta Downloads do computador. Copie para o pen drive sem abrir e salvar de novo. O ideal é ter duas cópias, em lugares diferentes.</p>
      <p className="hint">Tem custos e salários dentro: guarde em lugar seguro. Para devolver ao sistema, mande o arquivo ao suporte.</p>
      <div className="row"><button className="primary" onClick={onClose}>Fechar</button><button onClick={() => saveZip(done.bytes, done.name)}>Baixar de novo</button></div>
    </> : <>
      <p>Um arquivo só, com talhões, ordens, estoque, análises, colheitas, contas, tonéis e animais. Leva planilhas do Excel e os PDFs dos laudos. Se um dia precisar, o suporte devolve tudo ao sistema com ele.</p>
      {last !== undefined && <p className="hint">{last ? `Última cópia: ${br(last)}.` : 'Nenhuma cópia foi guardada ainda.'} O bom é guardar uma por ano e no fim de cada safra.</p>}
      <Steps at={at} />
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy} onClick={go}>{busy ? 'Juntando' : 'Baixar a cópia'}</button><button disabled={busy} onClick={onClose}>Agora não</button></div>
    </>}
  </Modal>;
}

/** Na ficha do cliente, só para o Desenvolvedor: levar tudo e trazer de volta. */
export function ClientBackup({ company, name, gone }: { company: string; name: string; gone: boolean }) {
  const { busy, error, act } = useAction(async () => {}), { at, step, clear } = useSteps(), [done, setDone] = useState(''), [ready, setReady] = useState<{ id: string; opened: Opened; result: Result } | null>(null), [end, setEnd] = useState<{ result: Result; files: number } | null>(null);
  const run = (f: () => Promise<void>) => act(async () => { try { await f(); } finally { clear(); } });
  const pick = (f: File) => run(async () => { setDone(''); setEnd(null); const opened = await openBackup(new Uint8Array(await f.arrayBuffer())), r = await rehearse(opened, company, step); setReady({ ...r, opened }); });
  const list = summary((end ?? ready)?.result ?? { ensaio: true, tabelas: {} }), back = list.reduce((s, x) => s + x.back, 0);
  return <section className="cl-backup"><h3>Cópia completa e volta</h3>
    <p className="cl-note">Um arquivo com mapas, ordens, estoque, tonéis, animais, contas, análises e os PDFs. É o mesmo que o cliente guarda no computador dele. Na volta, entra só o que estiver faltando: o que já existe não muda.</p>
    <Steps at={at} />{error && <p className="warn" role="alert">{error}</p>}{done && !busy && <p className="done" role="status">{done}</p>}
    <div className="cl-line">{!isApp && <button disabled={busy} onClick={() => run(async () => { setDone(''); const b = await makeBackup(company, step); saveZip(b.bytes, b.name); setDone(`Cópia baixada: ${size(b.bytes.length)}.${b.missed ? ` Não vieram ${b.missed} PDFs ou fotos: faça outra mais tarde.` : ''}`); })}>{busy ? 'Aguarde' : 'Baixar cópia completa'}</button>}
      {!gone && <label className="button">Restaurar de um arquivo<input type="file" hidden accept=".zip,application/zip" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) pick(f); }} /></label>}</div>
    {ready && <Modal title={end ? 'Cópia restaurada' : `Restaurar em ${name}?`} onClose={busy ? undefined : () => { setReady(null); setEnd(null); }}>
      <p>{end ? `${back ? `Voltaram ${back.toLocaleString('pt-BR')} registros` : 'Nenhum registro precisou voltar'}${end.files ? ` e ${end.files} ${end.files === 1 ? 'arquivo' : 'arquivos'}` : ''}. O que já estava no sistema não mudou.` : `Cópia de ${ready.opened.cover.nome}, feita em ${br(ready.opened.cover.feito_em)} por ${ready.opened.cover.por}. O arquivo está inteiro e não foi alterado.`}</p>
      <div className="backup-list"><table><thead><tr><th>Assunto</th><th>No arquivo</th><th>{end ? 'Voltou' : 'Vai voltar'}</th></tr></thead><tbody>{list.map((x) => <tr key={x.name}><td>{x.name}</td><td>{x.all.toLocaleString('pt-BR')}</td><td>{x.back ? <b>{x.back.toLocaleString('pt-BR')}</b> : 'nada falta'}</td></tr>)}</tbody></table></div>
      {!end && (back || ready.opened.files.length ? <p className="hint">Acessos e senhas não vêm na cópia: crie as pessoas de novo, se for uma fazenda nova.{back ? ' A chefia é avisada.' : ' Falta só conferir os PDFs e as fotos.'}</p> : <p className="hint">Não falta nada nesta fazenda.</p>)}
      <Steps at={at} />{error && <p className="warn" role="alert">{error}</p>}
      <div className="row">{end ? <button className="primary" onClick={() => { setReady(null); setEnd(null); }}>Fechar</button> : <><button className="primary" disabled={busy || (!back && !ready.opened.files.length)} onClick={() => run(async () => { setEnd(await restore(ready.id, ready.opened, company, step)); })}>{busy ? 'Devolvendo' : 'Restaurar'}</button><button disabled={busy} onClick={() => setReady(null)}>Cancelar</button></>}</div>
    </Modal>}
  </section>;
}
