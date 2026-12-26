import { useState } from 'react';
import { plain } from '../find';
import { tidy, type Folder } from './store';

/** Pastinha azul, como as do computador. */
export const BlueFolder = () => <svg className="blue-folder" viewBox="0 0 48 40" aria-hidden="true"><path d="M2 7a4 4 0 0 1 4-4h11l5 5h20a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z" fill="#1f6fc4" /><path d="M2 15a3 3 0 0 1 3-3h38a3 3 0 0 1 3 3v18a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z" fill="#55a9f5" /></svg>;

/** Onde é o serviço, fora dos talhões: as pastas que já existem aparecem enquanto se digita. Nome novo cria uma pasta. */
export function PlacePick({ value, folders, ideas, onChange }: { value: string; folders: Folder[]; /** Silos, tonéis e locais do mapa, que ainda não têm pasta. */ ideas: string[]; onChange: (v: string) => void }) {
  const [picked, setPicked] = useState(!!value), t = plain(value), exact = folders.find((f) => plain(f.name) === t), found = folders.filter((f) => plain(f.name).includes(t)), more = [...new Set(ideas.map(tidy))].filter((x) => plain(x).includes(t) && !folders.some((f) => plain(f.name) === plain(x))).slice(0, 5);
  const pick = (v: string) => { onChange(v); setPicked(true); };
  return (
    <div className="os-wide place-pick">
      <label>Onde é o serviço<input id="os-local" value={value} maxLength={60} autoComplete="off" placeholder="Curral, sede, silo 2" onChange={(e) => { onChange(e.target.value); setPicked(false); }} /></label>
      {!picked && (found.length > 0 || more.length > 0) && <ul>
        {found.slice(0, 8).filter((f) => f !== exact).map((f) => <li key={f.id}><button type="button" onClick={() => pick(f.name)}><BlueFolder /><b>{f.name}</b><span>{f.n + f.open === 1 ? '1 ordem' : `${f.n + f.open} ordens`}</span></button></li>)}
        {more.map((x) => <li key={x}><button type="button" onClick={() => pick(x)}><i aria-hidden="true">+</i><b>{x}</b><span>pasta nova</span></button></li>)}
      </ul>}
      {t && <p className={exact ? 'place-note' : 'place-note new'} role="status"><BlueFolder />{exact ? <span>Vai para a pasta <b>{exact.name}</b>, que já existe no Histórico.</span> : <span>{!picked && found.length > 0 && 'Escolha uma pasta acima, ou continue: '}{!picked && found.length > 0 ? 'será' : 'Será'} criada a pasta <b>{tidy(value)}</b> no Histórico de OS.</span>}</p>}
    </div>
  );
}
