import { useCallback, useEffect, useState } from 'react';
import { Confirm, useAction } from './Access';
import { when } from './auditLog';
import { cloud } from './cloud';
import { access } from './session';

type Copy = { id: number; motivo: string; feita_em: string; ate: string; talhoes: number; itens: number };
const WHY: Record<string, string> = { diaria: 'Cópia da madrugada', pedida: 'Cópia feita pelo suporte', 'antes de voltar': 'Como estava antes de voltar uma cópia' };

/** Cópias dos mapas de um cliente. Só o suporte vê e só ele volta. */
export function Copies({ company }: { company: { codigo: string; nome: string; excluida: boolean } }) {
  const [list, setList] = useState<Copy[] | null>(null);
  const [chosen, setChosen] = useState<Copy | null>(null);
  const [done, setDone] = useState('');
  const load = useCallback(async () => {
    const { data, error } = await cloud!.from('copias').select('id,motivo,feita_em,ate,talhoes,itens').eq('empresa', company.codigo).order('feita_em', { ascending: false });
    if (error) throw new Error('Não consegui carregar. Verifique a internet.');
    setList(data as Copy[]);
  }, [company.codigo]);
  const { busy, error, act } = useAction(load);
  useEffect(() => { act(async () => {}); }, [load]);
  const back = (c: Copy) => act(async () => {
    await access({ acao: 'voltar_copia', empresa: company.codigo, copia: c.id });
    setDone(`Os mapas voltaram para ${when(c.ate)}. Para desfazer, use a cópia "${WHY['antes de voltar']}".`);
  });
  return <>
    <p className="hint">Toda madrugada o sistema guarda os mapas que mudaram, por 14 dias. Ordens de serviço, estoque, cadastros e análises de solo também são guardados, sem os PDFs dos laudos, mas não aparecem nesta lista nem voltam por aqui.</p>
    {error && <p className="warn" role="alert">{error}</p>}
    {done && !busy && <p className="done" role="status">{done}</p>}
    {list && (list.length ? (
      <ul className="users">
        {list.map((c) => (
          <li key={c.id}><div><b>{when(c.ate)}</b><span>{WHY[c.motivo]}. {c.talhoes} {c.talhoes === 1 ? 'talhão' : 'talhões'}{Date.parse(c.ate) - Date.parse(c.feita_em) > 36e5 && `. Sem mudanças desde ${when(c.feita_em)}`}</span></div>
            {!company.excluida && <div className="acts"><button disabled={busy} onClick={() => setChosen(c)}>Voltar para esta</button></div>}</li>
        ))}
      </ul>
    ) : <p className="empty">Nenhuma cópia ainda. A primeira sai na próxima madrugada, se houver mapas.</p>)}
    {!company.excluida && <button disabled={busy} onClick={() => act(async () => { await access({ acao: 'copiar_agora', empresa: company.codigo }); setDone('Cópia feita.'); })}>Copiar agora</button>}
    {chosen && <Confirm title={`Voltar os mapas de ${company.nome}?`} ok="Voltar os mapas" onClose={() => setChosen(null)} onYes={() => back(chosen)}
      text={`Tudo o que o cliente desenhou ou mudou depois de ${when(chosen.ate)} sai do mapa, em todos os aparelhos. O estado de agora fica guardado como outra cópia, e a Diretoria e a Coordenadoria do cliente são avisadas.`} />}
  </>;
}
