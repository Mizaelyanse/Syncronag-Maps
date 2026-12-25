import type { Kind } from './store';

/** Desenhos dos serviços: precisam ser entendidos por quem não lê. */
const ART: Record<Kind | 'outro', string> = {
  outro: '<path d="M44 8a14 14 0 0 0-17 18L8 45a7 7 0 0 0 10 10l19-19a14 14 0 0 0 18-17l-9 9-8-2-2-8z" fill="#fff" stroke="none"/>',
  preparo: '<path d="M6 14h52M14 14v10M32 14v10M50 14v10" stroke-width="5"/><path d="M14 24c-7 3-7 13 0 17M32 24c-7 3-7 13 0 17M50 24c-7 3-7 13 0 17" stroke-width="5"/><path d="M4 53c5-6 9-6 14 0s9 6 14 0 9-6 14 0 9 6 14 0" stroke-width="5"/>',
  plantio: '<path d="M32 58V30" stroke-width="5"/><path d="M32 34C32 20 22 12 8 12c0 14 9 23 24 22z" fill="#fff" stroke="none"/><path d="M32 40c0-11 8-18 23-18 0 12-9 19-23 18z" fill="#fff" stroke="none"/><path d="M10 58h44" stroke-width="5"/>',
  adubacao: '<path d="M18 8h28l-5 9c8 5 12 14 12 24 0 11-7 17-21 17S11 52 11 41c0-10 4-19 12-24z" fill="#fff" stroke="none"/><path d="M23 42h.1M32 34h.1M41 42h.1M32 48h.1" stroke="@" stroke-width="7"/>',
  pulverizacao: '<path d="M4 14h56M12 14v7M32 14v7M52 14v7" stroke-width="5"/><path d="M12 28l-6 26M12 28v26M12 28l6 26M32 28l-6 26M32 28v26M32 28l6 26M52 28l-6 26M52 28v26M52 28l6 26" stroke-width="3" stroke-dasharray="2 6"/>',
  colheita: '<path d="M32 60V20" stroke-width="5"/><path d="M32 6c6 5 6 11 0 16-6-5-6-11 0-16zM30 34c-9 0-14-5-14-13 9 0 14 5 14 13zM34 34c9 0 14-5 14-13-9 0-14 5-14 13zM30 50c-9 0-14-5-14-13 9 0 14 5 14 13zM34 50c9 0 14-5 14-13-9 0-14 5-14 13z" fill="#fff" stroke="none"/>',
};
export const KindArt = ({ kind, color }: { kind: Kind | 'outro'; color: string }) => (
  <span className="kind" style={{ background: color }} aria-hidden="true"><svg viewBox="0 0 64 64" fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ART[kind].replace(/@/g, color) }} /></span>
);
