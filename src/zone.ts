/** A hora da fazenda. O celular do operador já está nela, mas quem olha de outro estado, e o próprio sistema, contavam pela de Brasília. */
export type Zone = 'America/Sao_Paulo' | 'America/Cuiaba' | 'America/Rio_Branco' | 'America/Noronha';
export const ZONES: { id: Zone; name: string; where: string }[] = [
  { id: 'America/Sao_Paulo', name: 'Horário de Brasília', where: 'Sul, Sudeste, Nordeste, GO, DF, TO, PA e AP' },
  { id: 'America/Cuiaba', name: '1 hora a menos', where: 'MT, MS, RO, RR e AM' },
  { id: 'America/Rio_Branco', name: '2 horas a menos', where: 'AC e oeste do AM' },
  { id: 'America/Noronha', name: '1 hora a mais', where: 'Fernando de Noronha' },
];
/** Horas até o horário de Greenwich. Nenhum destes tem horário de verão. */
const BEHIND: Record<Zone, number> = { 'America/Sao_Paulo': 3, 'America/Cuiaba': 4, 'America/Rio_Branco': 5, 'America/Noronha': 2 };
let zone: Zone = 'America/Sao_Paulo';
export const setZone = (z?: string | null) => { zone = z && z in BEHIND ? (z as Zone) : 'America/Sao_Paulo'; };
export const zoneOf = () => zone;
/** O mesmo que o servidor faz: pelo estado, quando ninguém escolheu. */
export const zoneByState = (uf?: string | null): Zone => (['MT', 'MS', 'RO', 'RR', 'AM'].includes(uf ?? '') ? 'America/Cuiaba' : uf === 'AC' ? 'America/Rio_Branco' : 'America/Sao_Paulo');
const wall = (t: string | number | Date) => new Date(+new Date(t) - BEHIND[zone] * 36e5);
/** 2027-01-05, na fazenda. */
export const farmDate = (t: string | number | Date = Date.now()) => wall(t).toISOString().slice(0, 10);
/** 07:45, na fazenda. */
export const farmClock = (t: string | number | Date = Date.now()) => wall(t).toISOString().slice(11, 16);
export const farmNow = (d = new Date()) => { const x = wall(d); return { day: x.toISOString().slice(0, 10), dow: x.getUTCDay(), min: x.getUTCHours() * 60 + x.getUTCMinutes() }; };
/** O instante em que o relógio da fazenda marca esta hora. */
export const farmAt = (day: string, hour: string) => new Date(`${day}T${hour.slice(0, 5)}:00-0${BEHIND[zone]}:00`);
