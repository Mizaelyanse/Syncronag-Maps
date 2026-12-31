import { useCallback, useEffect, useState } from 'react';
import { Confirm, useAction } from '../Access';
import { cloud } from '../cloud';
import { fetchKept, fromUrl, keep, typeOf } from '../vault';
import { br, fileText, rpc } from './store';

type Kept = { id: string; tipo: string; dono: string | null; nome: string; por_nome: string; em: string };
/** Contrato, recibo e nota anexados. Só o suporte lê. */
export function Files({ company, kinds, owner }: { company: string; kinds: { tipo: 'contrato' | 'recibo' | 'nota' | 'atendimento'; label: string }[]; owner?: string }) {
  const [list, setList] = useState<Kept[]>([]), [gone, setGone] = useState<Kept | null>(null);
  const load = useCallback(async () => { let q = cloud!.from('clientes_arquivos').select('id,tipo,dono,nome,por_nome,em').eq('empresa', company).in('tipo', kinds.map((k) => k.tipo)).order('em', { ascending: false }); if (owner) q = q.eq('dono', owner); const { data } = await q; if (data) setList(data as Kept[]); }, [company, owner]);
  const { busy, error, act } = useAction(load);
  useEffect(() => { load(); }, [load]);
  const open = (f: Kept) => act(async () => {
    const { data } = await cloud!.from('clientes_arquivos').select('dados,caminho').eq('id', f.id).single();
    if (!data) throw new Error('Não consegui abrir. Verifique a internet.');
    const blob = data.caminho ? new Blob([await fetchKept(data.caminho as string) as BlobPart], { type: typeOf(data.caminho as string) }) : await (await fetch(data.dados as string)).blob(), url = URL.createObjectURL(blob);
    Object.assign(document.createElement('a'), { href: url, download: f.nome }).click(); setTimeout(() => URL.revokeObjectURL(url), 1e4);
  });
  return <section className="cl-files">
    {list.length > 0 && <ul className="cl-rows">{list.map((f) => <li key={f.id}><div><b>{f.nome}</b><span>{kinds.find((k) => k.tipo === f.tipo)?.label}, {br(f.em)}, {f.por_nome}</span></div><div className="cl-acts"><button disabled={busy} onClick={() => open(f)}>Baixar</button><button disabled={busy} onClick={() => setGone(f)}>Tirar</button></div></li>)}</ul>}
    {error && <p className="warn" role="alert">{error}</p>}
    <div className="cl-line">{kinds.map((k) => <label key={k.tipo} className="button">Anexar {k.label.toLowerCase()}<input type="file" hidden accept="application/pdf,image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) act(async () => { const id = crypto.randomUUID(), text = await fileText(f), raw = fromUrl(text); await rpc('cliente_arquivo', { p_id: id, p_empresa: company, p_tipo: k.tipo, p_dono: owner ?? null, p_nome: f.name, p_dados: (await keep('cliente', company, id, raw.bytes, raw.type)) || text }); }, 'Arquivo guardado.'); }} /></label>)}</div>
    {gone && <Confirm title="Tirar o anexo?" text={`${gone.nome} sai da ficha e não volta.`} ok="Tirar" onClose={() => setGone(null)} onYes={() => act(async () => { await rpc('cliente_arquivo_tirar', { p_id: gone.id }); }, 'Arquivo apagado.')} />}
  </section>;
}
