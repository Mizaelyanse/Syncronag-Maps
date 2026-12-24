export type Noticia = { link: string; titulo: string; fonte: string; data: string };

/** Páginas públicas com licença Creative Commons BY-ND 3.0: uso comercial liberado, com a fonte citada e o título sem alteração. */
export const FONTES = [
  { fonte: 'Conab', pagina: 'https://www.gov.br/conab/pt-br/comunicacao-institucional/sala-de-imprensa/noticias' },
  { fonte: 'Ministério da Agricultura', pagina: 'https://www.gov.br/agricultura/pt-br/assuntos/noticias' },
];

const SINAIS: Record<string, string> = { amp: '&', quot: '"', apos: "'", nbsp: ' ', lt: '<', gt: '>', ndash: '–', mdash: '—', ldquo: '“', rdquo: '”' };
const texto = (v: string) => v.replace(/<[^>]*>/g, '').replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&([a-z]+);/g, (m, n) => SINAIS[n] ?? m).replace(/\s+/g, ' ').trim();

/** Lê a lista de notícias: título dentro de h2, com link, e a data logo depois. O que não bater fica de fora. */
export function ler(html: string, fonte: string): Noticia[] {
  const out = new Map<string, Noticia>();
  for (const bloco of html.split(/<h2\b/i).slice(1)) {
    const a = bloco.match(/^[^>]*>\s*<a\b[^>]*href="(https:\/\/www\.gov\.br\/[^"\s]+\/noticias\/[^"\s]+)"[^>]*>([\s\S]*?)<\/a>/i), d = bloco.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
    if (!a || !d || out.has(a[1])) continue;
    const titulo = texto(a[2]);
    if (titulo.length >= 15 && titulo.length <= 300) out.set(a[1], { link: a[1], titulo, fonte, data: `${d[3]}-${d[2]}-${d[1]}` });
  }
  return [...out.values()];
}
