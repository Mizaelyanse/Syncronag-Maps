import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Confirm, Modal, useAction } from '../Access';
import { cloud } from '../cloud';
import { parseNum } from '../num';
import type { User } from '../session';
import type { Crop, Data } from '../types';
import { kiloOf, kilos, TANKS, type Stocked, type Tank, type TankKind } from './tanks';
import { Vessel } from './Vessel';

/** Os silos e tonéis do administrador, e o saldo do estoque que enche alguns deles. Só ele recebe. */
export function useTanks(user: User | null, on: boolean) {
  const [list, setList] = useState<Tank[]>([]), [stock, setStock] = useState<Stocked[]>([]);
  const load = useCallback(async () => {
    if (!on || !cloud) return;
    const [t, s] = await Promise.all([cloud.from('toneis').select('id,nome,tipo,capacidade,origem,ref,quantidade,oculto,criado_em').order('criado_em'), cloud.from('estoque_itens').select('id,nome,categoria,unidade,saldo').eq('ativo', true).order('nome')]);
    if (t.data) setList(t.data as Tank[]);
    if (s.data) setStock(s.data as Stocked[]);
  }, [on]);
  useEffect(() => {
    if (!on || !cloud) return;
    load();
    const live = cloud.channel(`toneis:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'toneis', filter: `empresa=eq.${user!.empresa}` }, () => { load(); }).subscribe();
    // o estoque muda por outras telas: confere de minuto em minuto
    const wake = () => { if (document.visibilityState === 'visible') load(); }, every = setInterval(wake, 60000);
    document.addEventListener('visibilitychange', wake);
    return () => { cloud!.removeChannel(live); clearInterval(every); document.removeEventListener('visibilitychange', wake); };
  }, [on, load]);
  return { list, stock, load };
}

const check = (e: { message: string } | null) => { if (e) throw new Error(e.message.includes('TONEL_LIMITE') ? 'O painel comporta até 24 silos e tonéis. Exclua um antes.' : 'Não consegui gravar. Verifique a internet e tente de novo.'); };
const show = (n: number | null | undefined) => (n ? Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1, useGrouping: false }) : '');

/** Criar, mudar e excluir um silo ou tonel. `auto` é o silo que aparece sozinho por causa de uma cultura. */
export function TankDialog({ tank, auto, tanks, data, crops, stock, reload, onClose }: { tank?: Tank; auto?: Crop; tanks: Tank[]; data: Data; /** Culturas que existem nos talhões. */ crops: Crop[]; stock: Stocked[]; reload: () => Promise<void>; onClose: () => void }) {
  const [nome, setNome] = useState(tank?.nome ?? auto?.name ?? ''), [tipo, setTipo] = useState<TankKind>(tank?.tipo ?? 'colheita'), [cap, setCap] = useState(show(tank?.capacidade)), [from, setFrom] = useState(tank ? (tank.origem === 'manual' ? 'manual' : `${tank.origem}:${tank.ref}`) : auto ? `cultura:${auto.id}` : 'manual'), [amount, setAmount] = useState(show(tank?.quantidade)), [tried, setTried] = useState(false), [removing, setRemoving] = useState(false);
  const { busy, error, act } = useAction(reload), manual = from === 'manual', c = parseNum(cap), q = amount.trim() ? parseNum(amount) : 0;
  const weighed = stock.filter((s) => kiloOf(s.unidade)), kept = tank?.origem === 'cultura' ? data.crops.filter((x) => x.id === tank.ref) : [], list = [...new Map([...crops, ...kept].map((x) => [x.id, x])).values()];
  const wrong = !nome.trim() ? 'Dê um nome.' : !((c ?? 0) > 0) ? 'Informe quantos quilos cabem.' : manual && !((q ?? -1) >= 0) ? 'Confira a quantidade que tem agora.' : manual && q! > c! ? `Cabem ${kilos(c!)}, e você informou ${kilos(q!)}.` : '';
  const color = from.startsWith('cultura:') ? crops.find((x) => `cultura:${x.id}` === from)?.color : undefined;
  function save(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (wrong) return;
    act(async () => {
      const [origem, ...ref] = from.split(':'), row = { nome: nome.trim(), tipo, capacidade: c, origem, ref: manual ? null : ref.join(':'), quantidade: manual ? q : 0, oculto: false };
      check((tank ? await cloud!.from('toneis').update(row).eq('id', tank.id) : await cloud!.from('toneis').insert(row)).error);
      // o silo automático desta cultura tinha sido tirado: agora existe um de verdade
      const old = tanks.find((t) => t.oculto && t.ref === row.ref && t.id !== tank?.id);
      if (old) check((await cloud!.from('toneis').delete().eq('id', old.id)).error);
      onClose();
    });
  }
  const remove = () => act(async () => { check((tank ? await cloud!.from('toneis').delete().eq('id', tank.id) : await cloud!.from('toneis').insert({ nome: auto!.name, tipo: 'colheita', origem: 'cultura', ref: auto!.id, oculto: true })).error); onClose(); });
  return (
    <Modal title={tank ? 'Mudar silo ou tonel' : auto ? `Silo de ${auto.name.toLowerCase()}` : 'Novo silo ou tonel'} onClose={busy ? undefined : onClose}>
      <form className="tank-form" onSubmit={save} noValidate>
        {auto && <p>Este silo aparece sozinho e enche pela área colhida. Dizendo quanto cabe, ele passa a encher pelos quilos.</p>}
        <div className="tank-kinds" role="group" aria-label="Tipo">{TANKS.map((k) => <button type="button" key={k.id} aria-pressed={tipo === k.id} onClick={() => setTipo(k.id)}><Vessel kind={k.id} color={tipo === k.id && color ? color : k.color} level={0.6} filling={false} label={k.name} /><b>{k.name}</b><small>{k.hint}</small></button>)}</div>
        <label>Nome<input id="tank-name" value={nome} maxLength={40} autoComplete="off" placeholder="Silo 1" onChange={(e) => setNome(e.target.value)} /></label>
        <label>Quanto cabe (kg)<input id="tank-cap" inputMode="decimal" maxLength={14} value={cap} onChange={(e) => setCap(e.target.value)} /></label>
        <label>O que está dentro<select id="tank-from" value={from} onChange={(e) => setFrom(e.target.value)}>
          <option value="manual">Eu informo a quantidade</option>
          {list.length > 0 && <optgroup label="Enche com a entrada da colheita">{list.map((x) => <option key={x.id} value={`cultura:${x.id}`}>{x.name}</option>)}</optgroup>}
          {weighed.length > 0 && <optgroup label="Acompanha o estoque">{weighed.map((s) => <option key={s.id} value={`estoque:${s.id}`}>{s.nome}, tem {Number(s.saldo).toLocaleString('pt-BR')} {s.unidade}</option>)}</optgroup>}
        </select></label>
        {manual ? <label>Quanto tem agora (kg)<input id="tank-now" inputMode="decimal" maxLength={14} value={amount} placeholder="0" onChange={(e) => setAmount(e.target.value)} /></label> : <p>{from.startsWith('cultura:') ? 'Cada entrada da colheita desta safra soma aqui. A saca conta 60 kg.' : 'Sobe e desce sozinho com o estoque. O diesel conta 0,84 kg por litro.'}</p>}
        {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button>{(tank || auto) && <button type="button" className="danger" disabled={busy} onClick={() => setRemoving(true)}>{tank ? 'Excluir' : 'Tirar do painel'}</button>}</div>
      </form>
      {removing && <Confirm title={tank ? `Excluir ${tank.nome}?` : `Tirar o silo de ${auto!.name.toLowerCase()}?`} text={tank ? 'Ele sai do seu painel. As entradas de colheita e o estoque não mudam.' : 'Ele sai do seu painel. Para voltar, adicione um silo e escolha esta cultura.'} ok={tank ? 'Excluir' : 'Tirar'} onYes={remove} onClose={() => setRemoving(false)} />}
    </Modal>
  );
}
