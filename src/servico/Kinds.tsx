import type { Kind } from './store';

/** Desenhos dos serviços, com a máquina de cada um: precisam ser entendidos por quem não lê. São fixos, a empresa não troca. `@` é a cor do fundo. */
const wheel = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="@" stroke-width="2.6"/><circle cx="${x}" cy="${y}" r="${r * 0.38}" fill="@" stroke="none"/>`;
const TRACTOR = `<path d="M55 27v-9" stroke-width="3"/><path d="M30 12h16l4 14h9a3 3 0 0 1 3 3v15H30z" fill="#fff" stroke="none"/><path d="M34.500 16.500h8.500l2.800 9.500H34.500z" fill="@" stroke="none"/>${wheel(38, 45, 11)}${wheel(56, 49.5, 6.5)}`;
const ART: Record<Kind, string> = {
  outro: '<path d="M44 8a14 14 0 0 0-17 18L8 45a7 7 0 0 0 10 10l19-19a14 14 0 0 0 18-17l-9 9-8-2-2-8z" fill="#fff" stroke="none"/>',
  // trator com grade de discos
  preparo: `<path d="M3 36h26M9 36v10M20 36v10" stroke-width="4"/>${TRACTOR}${wheel(9, 49, 7)}${wheel(20, 49, 7)}`,
  // trator com plantadeira, e a planta nascendo atrás
  plantio: `<path d="M4 31h22v9H4z" fill="#fff" stroke="none"/><path d="M9 40v14M21 40v14" stroke-width="4"/><path d="M15 27V17" stroke-width="3.500"/><path d="M15 20C15 12 9 8 2 8c0 8 5 13 13 12zM15 20c0-8 5-12 12-12 0 8-4 13-12 12z" fill="#fff" stroke="none"/>${TRACTOR}`,
  // trator com o distribuidor de adubo
  adubacao: `<path d="M1 18h26l-7 19H8z" fill="#fff" stroke="none"/><path d="M14 37v4" stroke-width="5"/><path d="M4 45h.1M12 48h.1M20 45h.1M3 55h.1M12 57h.1M21 55h.1" stroke-width="5.500"/>${TRACTOR}`,
  // pulverizador de frente, com a barra aberta
  pulverizacao: `<path d="M22 8h20l3 22H19z" fill="#fff" stroke="none"/><path d="M26 12h12l1.500 9h-15z" fill="@" stroke="none"/><path d="M3 32h58" stroke-width="5"/><path d="M21 34v24M43 34v24" stroke-width="8"/><path d="M5 40v18M13 40v18M32 40v18M51 40v18M59 40v18" stroke-width="3.500" stroke-dasharray="1 7"/>`,
  // colhedeira, com a plataforma na frente
  colheita: `<path d="M22 14L5 8" stroke-width="4.500"/><path d="M5 17h27v-5h11l5 14v18H8z" fill="#fff" stroke="none"/><path d="M35 16h6l3.500 10H35z" fill="@" stroke="none"/><path d="M46 38l7 8" stroke-width="5"/>${wheel(35, 46, 11)}${wheel(13, 50, 7)}<circle cx="55" cy="48" r="7" stroke-width="3"/><path d="M55 41v14M48 48h14" stroke-width="2.500"/>`,
};
/** Uma pessoa com a enxada. */
const HAND = '<circle cx="25" cy="13" r="7.500" fill="#fff" stroke="none"/><path d="M25 25v17M25 42l-9 16M25 42l9 16M25 27l17 7" stroke-width="6.500"/><path d="M50 9L38 57" stroke-width="4.500"/><path d="M50 9l-13 1" stroke-width="7"/>';
/** A máquina em um círculo, para marcar no mapa onde ela está. */
export const machineSvg = (kind: Kind, color: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56" width="56" height="56"><circle cx="28" cy="29" r="26" fill="#000" opacity=".28"/><circle cx="28" cy="28" r="26" fill="#fff"/><circle cx="28" cy="28" r="22.500" fill="${color}"/><svg x="11" y="11" width="34" height="34" viewBox="0 0 64 64" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">${ART[kind].replace(/@/g, color)}</svg></svg>`;
export const KindArt = ({ kind, color, hand }: { kind: Kind; color: string; /** Serviço braçal. */ hand?: boolean | null }) => (
  <span className="kind" style={{ background: color }} aria-hidden="true"><svg viewBox="0 0 64 64" fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: (hand ? HAND : ART[kind]).replace(/@/g, color) }} /></span>
);
