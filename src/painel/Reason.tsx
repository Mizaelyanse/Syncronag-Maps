import { REASONS } from './losses';

/** O motivo é obrigatório. "Outro" pede a explicação na observação. */
export const Reason = ({ kind, value, onChange }: { kind: keyof typeof REASONS; value: string; onChange: (v: string) => void }) => (
  <div className="os-wide"><span className="os-label">Por que</span><div className="reason-pick" role="group" aria-label="Motivo do descarte">{REASONS[kind].map((r) => <button type="button" key={r} aria-pressed={value === r} onClick={() => onChange(r)}>{r}</button>)}</div></div>
);
export const reasonProblem = (value: string, note: string) => (!value ? 'Escolha o motivo do descarte.' : value === 'Outro' && !note.trim() ? 'Na observação, diga o que aconteceu.' : '');
