import { LEVELS, type Level } from './store';

/** Prioridade: 1 vermelho, 2 amarelo, 3 verde. O número diz o mesmo que a cor. */
export const LevelTag = ({ n, name = false }: { n: Level; name?: boolean }) => <span className={`level l${n}`} title={LEVELS[n - 1].name}><b>{n}</b>{name && LEVELS[n - 1].name}</span>;
export const LevelPick = ({ value, onChange }: { value: Level | null; onChange: (n: Level) => void }) => <div className="os-levels" role="group" aria-label="Prioridade">{LEVELS.map((l) => <button type="button" key={l.id} className={`l${l.id}`} aria-pressed={value === l.id} onClick={() => onChange(l.id)}><b>{l.id}</b>{l.name}</button>)}</div>;
