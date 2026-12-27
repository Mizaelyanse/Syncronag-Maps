import { useEffect, useRef, useState } from 'react';
import { plain } from '../find';
import { Icon } from '../Icon';

export type Option = { id: string; name: string; hint?: string; /** Também acha por aqui: número da frota, placa, cidade. */ also?: string; /** Lote ou curral da Pecuária. */ pen?: { curral: string; lote: string | null } };
/** Procura por qualquer pedaço do nome, do número ou do tipo. Quem começa com o que foi escrito vem primeiro. */
export function matches(list: Option[], text: string): Option[] {
  const words = plain(text).split(/\s+/).filter(Boolean), t = plain(text);
  if (!words.length) return [];
  const all = (o: Option) => plain(`${o.name} ${o.hint ?? ''} ${o.also ?? ''}`), first = (o: Option) => (plain(o.name).startsWith(t) || plain(o.also ?? '').startsWith(t) ? 0 : 1);
  return list.filter((o) => words.every((w) => all(o).includes(w))).sort((a, b) => first(a) - first(b) || a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
}

/** Campo de escrever em que só aparece o que está cadastrado. Com `free`, o que não está na lista também vale. */
export function Pick({ id, label, list, value, onChange, placeholder, none, free = false, eager = false }: { /** Mostra as primeiras ao tocar, antes de escrever. */ eager?: boolean; id: string; label: string; list: Option[] | null; /** Id do escolhido ou, com `free`, o texto. */ value: string; onChange: (v: string) => void; placeholder: string; /** O que dizer quando nada combina. */ none: string; free?: boolean }) {
  const chosen = free ? undefined : list?.find((o) => o.id === value), [text, setText] = useState(chosen?.name ?? (free ? value : '')), [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null);
  // limpou por fora, depois de lançar
  useEffect(() => { if (!value) setText(''); }, [value]);
  // escolhido por fora: acabou de ser cadastrado
  useEffect(() => { if (chosen) setText((t) => t || chosen.name); }, [chosen?.id]);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener('pointerdown', out, true);
    return () => removeEventListener('pointerdown', out, true);
  }, [open]);
  const found = eager && !text.trim() ? list ?? [] : matches(list ?? [], text), shown = found.slice(0, 7), take = (o: Option) => { setText(o.name); onChange(free ? o.name : o.id); setOpen(false); (document.activeElement as HTMLElement | null)?.blur(); };
  const write = (v: string) => { setText(v); setOpen(true); if (free) return onChange(v); const t = plain(v), same = (list ?? []).filter((o) => plain(o.name) === t || (!!t && plain(o.also ?? '') === t)); onChange(same.length === 1 ? same[0].id : ''); };
  return (
    <div className="pick-box" ref={box}>
      <label htmlFor={id}>{label}</label>
      <div className={chosen ? 'pick-in ok' : 'pick-in'}><input id={id} value={text} maxLength={80} autoComplete="off" autoCorrect="off" enterKeyHint="done" placeholder={list ? placeholder : 'Carregando'} role="combobox" aria-expanded={open && (eager || !!text.trim())} aria-controls={`${id}-list`} onFocus={() => setOpen(true)} onChange={(e) => write(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && open && shown.length && !(free && text.trim())) { e.preventDefault(); take(shown[0]); } if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }} />
        {chosen && <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l5 5L19.500 7" /></svg>}
        {text && <button type="button" aria-label="Limpar" onClick={() => { setText(''); onChange(''); }}><Icon name="close" /></button>}</div>
      {/* por cima do que vem depois: se empurrasse, o botão sairia do lugar no meio do toque */}
      {open && (eager || !!text.trim()) && !chosen && shown.length > 0 && <ul id={`${id}-list`} role="listbox" aria-label={label}>{shown.map((o) => <li key={o.id} role="option" aria-selected={false}><button type="button" onClick={() => take(o)}><b>{o.name}</b>{o.hint && <span>{o.hint}</span>}</button></li>)}{found.length > shown.length && <li className="more">Mais {found.length - shown.length}. Escreva mais um pouco.</li>}</ul>}
      {!!text.trim() && !chosen && list && !shown.length && <p className="pick-none">{none}</p>}
    </div>
  );
}
