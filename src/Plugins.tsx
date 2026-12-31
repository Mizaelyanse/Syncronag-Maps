import { access } from './session';
import { useAction } from './Access';
import { Icon } from './Icon';
import { PAIR_NOTE, PLUGINS, type PluginId } from './pluginCatalog';

export type PluginRow = { empresa: string; plugin: PluginId; status: 'pedido' | 'ativo' | 'inativo'; pedido_por: string | null };

/** Cadeado entre dois plugins que só funcionam juntos. */
const Pair = ({ id }: { id: PluginId }) => (id === 'ordens' ? <div className="pair"><Icon name="lock" /><p>{PAIR_NOTE}</p></div> : null);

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
              {row?.status === 'pedido' && <em>Pedido por {row.pedido_por || 'cliente'}</em>}
              <button className={on ? '' : 'primary'} disabled={busy} onClick={() => act(() => access({ acao: 'definir_plugin', empresa: company, plugin: p.id, ativo: !on }), `${p.name}: ${on ? 'desativado' : 'ativado'}.`)}>{`${on ? 'Desativar' : 'Ativar'}${p.pair ? ' os dois' : ''}`}</button>
            </div>
          </li>
        );
      })}
    </ul>
    <div className="pair-foot"><Pair id="ordens" /></div>
    {error && <p className="warn" role="alert">{error}</p>}
  </>;
}
