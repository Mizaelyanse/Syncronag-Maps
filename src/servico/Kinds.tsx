import type { Kind } from './store';

/** Desenhos dos serviços, em linha, com a máquina de cada um: precisam ser entendidos por quem não lê. São fixos, a empresa não troca. */
const wheel = (x: number, y: number, r: number) => `M${x} ${y - r}a${r} ${r} 0 1 0 0 ${2 * r}a${r} ${r} 0 1 0 0-${2 * r}z`;
/** Trator de lado: cabine com teto, capô com escapamento, roda grande atrás. */
const TRACTOR = `M26 31V14h17l3 13 M23 14h23 M34 14v13 M46 27h11a4 4 0 0 1 4 4v10 M50 27v-9 M46 42h2 ${wheel(35, 45, 11)} ${wheel(35, 45, 4)} ${wheel(56, 49, 7)} M56 49v0`;
const LINE: Record<Kind, string> = {
  outro: 'M43 9a13 13 0 0 0-16 17L9 44a7 7 0 0 0 11 11l18-18a13 13 0 0 0 17-16l-8 8-8-2-2-8z',
  // grade de discos
  preparo: `${TRACTOR} M4 31h20 M7 31v14 M18 31v13 ${wheel(7, 51, 5)} ${wheel(18, 51, 5)}`,
  // plantadeira: as caixas de semente e os discos
  plantio: `${TRACTOR} M2 22h8l-2 9H4z M13 22h8l-2 9h-4z M2 36h22 M6 31v13 M17 31v13 ${wheel(6, 50, 5)} ${wheel(17, 50, 5)}`,
  // distribuidor de adubo
  adubacao: `${TRACTOR} M2 20h20l-5 15H7z M12 35v5 M7 41h10 M4 47l-2 4 M12 47v5 M19 47l1 4 M7 56v0 M16 57v0`,
  // pulverizador de frente, com a barra aberta
  pulverizacao: 'M21 27l3-18h16l3 18z M26 21h12 M27 14h10 M19 27h26v9H19z M2 32h17 M45 32h17 M20 36v21 M44 36v21 M16 44v13h8V44 M40 44v13h8V44 M4 32v5 M12 32v5 M52 32v5 M60 32v5 M4 43v3 M12 43v3 M52 43v3 M60 43v3 M4 52v3 M12 52v3 M52 52v3 M60 52v3',
  // colhedora: tanque de grãos, tubo de descarga, cabine e a plataforma na frente
  colheita: `M6 40V20l4-5h20v25 M6 27h24 M30 15V9h12l6 19v12 M35 14h5l4 12h-9z M14 15v-5H3 M20 46h7 M48 34l5 6 ${wheel(37, 46, 10)} ${wheel(37, 46, 3.5)} ${wheel(13, 49, 7)} M13 49v0 ${wheel(57, 43, 6)} M57 37v12 M51 43h12 M50 55h12`,
};
const HAND_LINE = 'M25 7a6 6 0 1 0 0 12a6 6 0 1 0 0-12z M25 24v18 M25 42l-9 16 M25 42l9 16 M25 28l17 6 M50 8L38 57 M50 8l-14 2';
/** A máquina em um círculo, para marcar no mapa onde ela está. */
export const machineSvg = (kind: Kind, color: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56" width="56" height="56"><circle cx="28" cy="29" r="26" fill="#000" opacity=".28"/><circle cx="28" cy="28" r="26" fill="#fff"/><circle cx="28" cy="28" r="22.500" fill="${color}"/><svg x="11" y="11" width="34" height="34" viewBox="0 0 64 64" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round"><path stroke-width="4" d="${LINE[kind]}"/></svg></svg>`;
export const KindArt = ({ kind, color, hand }: { kind: Kind; color: string; /** Serviço braçal. */ hand?: boolean | null }) => <span className="kind line" style={{ borderColor: color }} aria-hidden="true"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"><path d={hand ? HAND_LINE : LINE[kind]} /></svg></span>;
