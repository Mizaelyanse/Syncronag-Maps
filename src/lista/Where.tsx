import { useRef, useState } from 'react';
import { plain } from '../find';
import { formatHa, hectares } from '../geo';
import { Icon } from '../Icon';
import type { Field } from '../types';

export type Place = { campo: string } | { local: string };
type Hit = { key: string; name: string; hint: string; at: Place };
const natural = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { numeric: true });
/** O que combina com o que ele escreveu: talhão pelo número ou nome, e os lugares que já apareceram. "26" traz o 26 antes do 126. */
export function placesFor(text: string, fields: Pick<Field, 'id' | 'number' | 'name' | 'geometry'>[], places: string[]): Hit[] {
  const t = plain(text).replace(/^talh(a|ã)?o?\s*/, '').trim(), words = t.split(/\s+/).filter(Boolean);
  if (!plain(text).trim()) return [];
  const rank = (s: string) => (s === t ? 0 : s.startsWith(t) ? 1 : 2), fits = (s: string) => words.every((w) => s.includes(w));
  const hits = [...fields.map((f) => ({ key: f.id, name: `Talhão ${f.number}`, hint: [f.name, formatHa(hectares(f.geometry))].filter(Boolean).join(', '), at: { campo: f.id } as Place, on: plain(`${f.number} ${f.name}`), first: plain(f.number) })),
    ...places.map((p) => ({ key: `lugar:${p}`, name: p, hint: 'Outro lugar', at: { local: p } as Place, on: plain(p), first: plain(p) }))];
  return hits.filter((h) => fits(h.on)).sort((a, b) => rank(a.first) - rank(b.first) || natural(a.name, b.name)).map(({ key, name, hint, at }) => ({ key, name, hint, at }));
}
/** Onde foi: ele escreve, vê o talhão aparecer e toca para prender. Nada abre sozinho. O que não é talhão vale como outro lugar. */
export function WhereField({ fields, places, value, onChange }: { fields: Field[]; /** Lugares que já apareceram em outras ordens. */ places: string[]; value: Place | null; onChange: (p: Place | null) => void }) {
  const [text, setText] = useState(''), input = useRef<HTMLInputElement>(null), found = placesFor(text, fields, places), shown = found.slice(0, 5), free = text.trim().slice(0, 60), /** Já é o número de um talhão, ou um lugar conhecido: não oferece criar outro com o mesmo nome. */ same = found.some((h) => [plain(h.name), plain(h.name).replace(/^talhao /, '')].includes(plain(free)));
  const field = value && 'campo' in value ? fields.find((f) => f.id === value.campo) : undefined, take = (p: Place) => { onChange(p); setText(''); input.current?.blur(); };
  if (value) return (
    <div className="where"><span className="os-label">Onde</span>
      <div className="where-on"><Icon name="check" /><span><b>{field ? `Talhão ${field.number}` : 'local' in value ? value.local : ''}</b><small>{field ? [field.name, formatHa(hectares(field.geometry))].filter(Boolean).join(', ') : 'Outro lugar'}</small></span><button type="button" onClick={() => { onChange(null); setTimeout(() => input.current?.focus(), 30); }}>Trocar</button></div>
    </div>
  );
  return (
    <div className="where"><label htmlFor="open-where">Onde</label>
      <div className="where-in"><Icon name="search" /><input id="open-where" ref={input} type="search" value={text} maxLength={60} autoComplete="off" autoCorrect="off" enterKeyHint="search" placeholder="Escreva o talhão ou o lugar" role="combobox" aria-expanded={!!free} aria-controls="open-where-list" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key !== 'Enter') return; e.preventDefault(); if (shown.length) take(shown[0].at); else if (free) take({ local: free }); }} /></div>
      {free && <ul id="open-where-list" role="listbox" aria-label="Onde">{shown.map((h) => <li key={h.key} role="option" aria-selected={false}><button type="button" onClick={() => take(h.at)}><b>{h.name}</b><small>{h.hint}</small></button></li>)}{found.length > shown.length && <li className="more">Mais {found.length - shown.length}. Escreva mais um pouco.</li>}{!same && <li role="option" aria-selected={false}><button type="button" className="free" onClick={() => take({ local: free })}><b>Usar “{free}”</b><small>como outro lugar: curral, sede, estrada</small></button></li>}</ul>}
      {!free && places.length > 0 && <div className="chips">{places.slice(0, 4).map((p) => <button type="button" key={p} onClick={() => take({ local: p })}>{p}</button>)}</div>}
    </div>
  );
}
