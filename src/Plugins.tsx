import { useCallback, useEffect, useState } from 'react';
import { cloud } from './cloud';
import { access, type User } from './session';
import { Modal, useAction } from './Access';
import { Icon } from './Icon';
import { PAIR_NOTE, PLUGINS, type PluginId } from './pluginCatalog';

export type PluginRow = { empresa: string; plugin: PluginId; status: 'pedido' | 'ativo' | 'inativo'; pedido_por: string | null };

/** Cadeado entre dois plugins que só funcionam juntos. */
const Pair = ({ id }: { id: PluginId }) => (id === 'ordens' ? <div className="pair"><Icon name="lock" /><p>{PAIR_NOTE}</p></div> : null);

/** O Escritório usa os plugins ativos e pede os outros ao suporte. */
export function PluginsDialog({ user, canAsk, canUse, uses, phone, onChange, onClose }: { user: User; canAsk: boolean; canUse: boolean; phone: boolean; uses: Partial<Record<PluginId, { label: string; run: () => void } | string>>; onChange: () => void; onClose: () => void }) {
  const [rows, setRows] = useState<PluginRow[] | null>(null);
  const load = useCallback(async () => {
    const { data } = await cloud!.from('plugins').select('empresa,plugin,status,pedido_por');
    if (data) setRows(data as PluginRow[]);
    onChange();
  }, []);
  useEffect(() => { load(); }, []);
  const { busy, error, act } = useAction(load);
  return (
    <Modal title="Plugins" wide onClose={onClose}>
      <ul className="plugins">
        {PLUGINS.filter((p) => p.phone || !phone).map((p) => {
          const active = user.plugins?.includes(p.id), asked = rows?.find((r) => r.plugin === p.id)?.status === 'pedido', use = uses[p.id];
          return (
            <li key={p.id} className={active ? 'active' : ''}>
              <Icon name={p.icon} />
              <div>
                <b>{p.name}</b><span>{p.where}</span><p>{p.text}<small>{p.mix}</small></p><Pair id={p.id} />
                {!active && !canAsk ? <em>Não liberado. Quem pede é o Escritório.</em> : !active ? <button disabled={busy || asked || !rows} onClick={() => act(() => access({ acao: 'pedir_plugin', plugin: p.id }))}>{asked ? 'Pedido enviado ao suporte' : p.pair ? 'Pedir os dois' : 'Pedir ativação'}</button>
                  : !(p.both ? canAsk || canUse : p.adm ? canAsk : canUse) ? <em>Ativo. Quem usa é o Escritório.</em> : typeof use === 'string' ? <em>{use}</em> : use && <button className="primary" onClick={() => { onClose(); use.run(); }}>{use.label}</button>}
              </div>
            </li>
          );
        })}
      </ul>
      {/* no computador o aviso fica embaixo, para os cartões terem a mesma altura */}
      <div className="pair-foot"><Pair id="ordens" /></div>
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}

/** Aba da pasta da empresa, onde o suporte libera cada plugin. */
export function CompanyPlugins({ company, rows, reload }: { company: string; rows: PluginRow[]; reload: () => Promise<void> }) {
  const { busy, error, act } = useAction(reload);
  return <>
    <ul className="plugins">
      {PLUGINS.map((p) => {
        const row = rows.find((r) => r.plugin === p.id), on = row?.status === 'ativo';
        return (
          <li key={p.id} className={on ? 'active' : ''}>
            <Icon name={p.icon} />
            <div>
              <b>{p.name}</b><span>{p.where}</span><p>{p.text}<small>{p.mix}</small></p><Pair id={p.id} />
              {row?.status === 'pedido' && <em>Pedido por {row.pedido_por || 'administrador'}</em>}
              <button className={on ? '' : 'primary'} disabled={busy} onClick={() => act(() => access({ acao: 'definir_plugin', empresa: company, plugin: p.id, ativo: !on }))}>{`${on ? 'Desativar' : 'Ativar'}${p.pair ? ' os dois' : ''}`}</button>
            </div>
          </li>
        );
      })}
    </ul>
    <div className="pair-foot"><Pair id="ordens" /></div>
    {error && <p className="warn" role="alert">{error}</p>}
  </>;
}
