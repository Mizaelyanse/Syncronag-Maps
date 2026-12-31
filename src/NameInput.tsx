import { useRef, useState, type InputHTMLAttributes } from 'react';

/** Nome que não pode ficar vazio nem repetido. Salva enquanto digita; se o que foi escrito não serve, avisa e volta ao nome de antes. */
export function NameInput({ value, empty, taken, onSave, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string; /** O que dizer quando fica vazio. Recebe o nome que continua valendo. */ empty: (old: string) => string; taken?: (v: string) => string; onSave: (v: string) => void }) {
  const start = useRef(value), [draft, setDraft] = useState<string | null>(null);
  const wrong = (v: string) => (!v.trim() ? empty(start.current) : taken?.(v) ?? ''), bad = draft === null ? '' : wrong(draft);
  return <>
    <input {...rest} value={draft ?? value} aria-invalid={!!bad || undefined} onFocus={() => { start.current = value; }} onBlur={() => setDraft(null)}
      onChange={(e) => { const v = e.target.value, no = wrong(v); setDraft(no ? v : null); if (!no) onSave(v); else if (value !== start.current) onSave(start.current); }} />
    {bad && <p className="warn name-bad" role="alert">{bad}</p>}
  </>;
}
