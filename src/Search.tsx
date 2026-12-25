import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { coordinates, findPlaces, type Hit } from './find';
import { formatHa, hectares } from './geo';
import { Icon } from './Icon';
import type { Data, Field } from './types';

const MOST = 8;
/** Busca de talhões e fazendas: a lista aparece enquanto se digita. */
export function Search({ data, open, onlyHere, colorOf, onHit, onPoint, onClose }: { data: Data; /** No celular, a caixa abre pelo botão da lupa. */ open: boolean; /** Desenhando: não sai da fazenda aberta. */ onlyHere: boolean; colorOf: (f: Field) => string; onHit: (h: Hit) => void; onPoint: (at: [number, number]) => void; onClose: () => void }) {
  const [text, setText] = useState(''), [at, setAt] = useState(0), [shown, setShown] = useState(false);
  const box = useRef<HTMLInputElement>(null), form = useRef<HTMLFormElement>(null);
  const hits = useMemo(() => findPlaces(data, text, onlyHere), [data, text, onlyHere]), list = hits.slice(0, MOST), point = coordinates(text), now = Math.min(at, Math.max(0, list.length - 1));
  useEffect(() => { if (open) box.current?.focus(); }, [open]);
  useEffect(() => {
    if (!shown && !open) return;
    const out = (e: PointerEvent) => { const t = e.target as Element; if (!form.current?.contains(t) && !t.closest?.('.find')) { setShown(false); onClose(); } };
    addEventListener('pointerdown', out, true);
    return () => removeEventListener('pointerdown', out, true);
  }, [shown, open]);
  const done = () => { setText(''); setShown(false); box.current?.blur(); onClose(); };
  const pick = (h: Hit) => { onHit(h); done(); };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return done();
    if (!list.length || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    setAt((now + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length);
  };
  const many = data.farms.length > 1;
  return (
    <form ref={form} className={open ? 'search open' : 'search'} role="search" onSubmit={(e) => { e.preventDefault(); if (point) { onPoint(point); done(); } else if (list[now]) pick(list[now]); else setShown(true); }}>
      <input ref={box} aria-label="Buscar talhão ou fazenda" placeholder="Buscar talhão ou fazenda" value={text} autoComplete="off" maxLength={60} role="combobox" aria-expanded={shown && !!text.trim()} aria-controls="search-list" aria-activedescendant={shown && list[now] ? `hit-${now}` : undefined}
        onFocus={() => setShown(true)} onChange={(e) => { setText(e.target.value); setAt(0); setShown(true); }} onKeyDown={key} />
      <button aria-label="Buscar"><Icon name="search" /></button>
      {shown && !!text.trim() && !point && (
        <ul id="search-list" role="listbox" aria-label="Resultados">
          {list.map((h, i) => (
            <li key={h.kind === 'farm' ? `f-${h.farm.id}` : h.field.id} id={`hit-${i}`} role="option" aria-selected={i === now} onPointerEnter={() => setAt(i)} onClick={() => pick(h)}>
              {h.kind === 'farm' ? <><Icon name="home" /><b>{h.farm.name}</b><span>Fazenda</span></>
                : <><i style={{ background: colorOf(h.field) }} /><b>{h.field.number}</b><span>{[h.field.name, many && h.farm.name, formatHa(hectares(h.field.geometry))].filter(Boolean).join(', ')}</span></>}
            </li>
          ))}
          {hits.length > MOST && <li className="more">Mais {hits.length - MOST}. Escreva mais um pouco para achar.</li>}
          {!hits.length && <li className="more">Nenhum talhão {onlyHere ? '' : 'ou fazenda '}com este nome nesta safra.</li>}
        </ul>
      )}
    </form>
  );
}
