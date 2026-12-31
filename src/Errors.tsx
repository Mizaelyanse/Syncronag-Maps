import { useCallback, useEffect, useState } from 'react';
import { Modal } from './Access';
import { when } from './auditLog';
import { cloud } from './cloud';

type Failure = { id: number; empresa: string; mensagem: string; onde: string; versao: string; aplicativo: boolean; agente: string; vezes: number; ultimo: string; perfis: { nome: string } | null };

/** As falhas conhecidas, em palavras de gente. O texto original fica em Texto técnico. */
const plain = (e: Failure) => (/WebGL/i.test(e.mensagem) ? `O mapa não abriu no ${/OPR\//.test(e.agente) ? 'Opera' : /Edg\//.test(e.agente) ? 'Edge' : /Firefox\//.test(e.agente) ? 'Firefox' : 'navegador'}: a aceleração de vídeo está desligada neste computador. Não é falha do sistema.` : e.mensagem);

/** Falhas do sistema nos aparelhos dos clientes. Saem sozinhas depois de 30 dias. */
export function ErrorsDialog({ names, onClose }: { names: Record<string, string>; onClose: () => void }) {
  const [list, setList] = useState<Failure[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await cloud!.from('erros').select('id,empresa,mensagem,onde,versao,aplicativo,agente,vezes,ultimo,perfis(nome)').order('ultimo', { ascending: false }).limit(100);
    setFailed(!!error);
    if (data) setList(data as unknown as Failure[]);
  }, []);
  useEffect(() => { load(); }, []);
  const clear = async () => { const { error } = await cloud!.from('erros').delete().lte('ultimo', list![0].ultimo); setFailed(!!error); load(); };
  return (
    <Modal title="Erros do sistema" onClose={onClose}>
      <p>Falhas nos aparelhos dos clientes, sem dados da fazenda. Ao pedir uma correção, copie o texto técnico.</p>
      {failed && <p className="warn" role="alert">Não consegui carregar. Verifique a internet.</p>}
      {list && (list.length ? (
        <ul className="log errors">
          {list.map((e) => (
            <li key={e.id}><time dateTime={e.ultimo}>{when(e.ultimo)}</time><div><b>{plain(e)}</b><span>{names[e.empresa] ?? 'Suporte'}, {e.perfis?.nome}. {e.aplicativo ? 'Aplicativo' : 'Site'} {e.versao}{e.vezes > 1 && `, ${e.vezes} vezes`}</span>
              <details><summary>Texto técnico</summary><pre>{`${e.mensagem}\n${e.onde}\n${e.agente}`}</pre></details></div></li>
          ))}
        </ul>
      ) : <p className="empty">Nenhum erro nos últimos 30 dias.</p>)}
      <div className="row">{!!list?.length && <button onClick={clear}>Limpar lista</button>}<button onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}
