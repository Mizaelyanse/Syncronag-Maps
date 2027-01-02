import { cloud } from './cloud';
import { fetchKept, keep, typeOf } from './vault';
import { hectares } from './geo';
import { unzip, zip, type Entry } from './zip';
import { xlsx, type Cell, type Sheet } from './xlsx';

/**
 * A cópia completa da fazenda: um arquivo só, para o pen drive.
 * `sistema/` é o que o Syncronag Maps relê, conferido contra o selo que ficou no servidor. O resto é para a pessoa abrir.
 */
type Row = Record<string, any>;
export type Tables = Record<string, Row[]>;
type FileMark = { tipo: 'laudo' | 'foto' | 'pdf'; id: string; nome: string; hash: string; anotacao?: string; ordem?: number; /** Está na área de arquivos. */ caminho?: string };
export type Cover = { id: string; empresa: string; nome: string; feito_em: string; por: string; linhas: number; partes: Record<string, string>; arquivos: FileMark[] };
export type Step = (done: number, all: number, what: string) => void;

const FAIL: Record<string, string> = {
  BACKUP_ACESSO: 'Só a chefia e o Escritório levam a cópia da fazenda.', BACKUP_LIMITE: 'Já saíram muitas cópias hoje. Tente amanhã.', SUPORTE_ACESSO: 'Só o Desenvolvedor restaura uma cópia.',
  BACKUP_DESCONHECIDO: 'Este arquivo não saiu daqui, ou não é uma cópia do Syncronag Maps.', BACKUP_INCOMPLETO: 'Faltam partes neste arquivo. Use outra cópia.', BACKUP_TRATOR: 'Há um trator gravando nesta fazenda agora. Espere ele terminar.',
};
async function call<T>(name: string, args: Row): Promise<T> {
  // a internet do interior pisca: cada pedaço tenta três vezes antes de desistir
  for (let i = 0; ; i++) {
    const { data, error } = await cloud!.rpc(name, args);
    if (!error) return data as T;
    const m = error.message, k = Object.keys(FAIL).find((x) => m.includes(x));
    if (m.includes('BACKUP_MEXIDO')) throw new Error(`Este arquivo foi alterado, e não entra. Parte: ${m.split('|')[1]?.slice(0, 80) ?? ''}. Use outra cópia.`);
    if (m.includes('BACKUP_OUTRA')) throw new Error(`Esta cópia é de ${m.split('|')[1]?.slice(0, 80) ?? 'outra fazenda'}, que ainda existe. Restaure na ficha dela.`);
    if (k) throw new Error(FAIL[k]);
    if (i === 2 || error.code === '55P03') throw new Error(error.code === '55P03' ? 'O sistema está ocupado agora. Tente de novo em um minuto.' : 'Não consegui terminar. Verifique a internet e tente de novo.');
    await new Promise((ok) => setTimeout(ok, 800 * (i + 1)));
  }
}

const patient = async <T>(f: () => Promise<T>): Promise<T | null> => { for (let i = 0; ; i++) try { return await f(); } catch (e) { if (i === 2) { if (navigator.onLine) return null; throw e; } await new Promise((ok) => setTimeout(ok, 800 * (i + 1))); } };
const day = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : null), num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(String(v).replace(',', '.')));
const NUTRI: Record<string, string> = { ph: 'pH', v: 'V%', m: 'm%', t: 'CTC', sb: 'SB' };
/** As planilhas que a pessoa abre no Excel. Aba vazia não entra. */
export function sheetsOf(t: Tables): Sheet[] {
  const of = (n: string) => t[n] ?? [], by = (n: string, k = 'id') => new Map(of(n).map((x) => [x[k], x]));
  const items = (kind: string) => of('maps_items').filter((x) => x.kind === kind), names = (kind: string) => new Map(items(kind).map((x) => [x.id, x.data]));
  const farm = names('farms'), season = names('seasons'), crop = names('crops'), field = names('fields'), item = by('estoque_itens'), order = by('ordens'), cost = by('ordens_custos', 'ordem'), animal = by('animais'), lot = by('lotes'), barrel = by('toneis'), store = by('armazens'), tcost = by('tonel_custos', 'movimento'), sale = by('tonel_vendas', 'movimento'), pcost = by('pecuaria_custos', 'evento');
  const F = (id: string) => (field.has(id) ? [field.get(id)!.number, field.get(id)!.name].filter(Boolean).join(', ') : ''), S = (id: string) => season.get(id)?.name ?? '';
  const plan = new Map(items('plantings').map((x) => [x.id, x.data]));
  const keys = [...new Set(of('solo_amostras').flatMap((x) => Object.keys(x.valores ?? {})))].sort();
  const all: [string, string[], Cell[][]][] = [
    ['Talhões', ['Fazenda', 'Talhão', 'Nome', 'Área (ha)', 'Solo'], [...field.values()].map((f) => [farm.get(f.farmId)?.name, f.number, f.name, f.geometry ? Math.round(hectares(f.geometry) * 100) / 100 : null, f.soil])],
    ['Safras por talhão', ['Safra', 'Talhão', 'Cultura', 'Variedade', 'Plantio', 'Colheita', 'Produtividade', 'Observação'], [...plan].map(([k, p]) => { const [f, s] = k.split('|'); return [S(s), F(f), crop.get(p.cropId)?.name, p.variety, p.planted, p.harvest, p.yield, p.notes]; })],
    ['Ordens de serviço', ['Número', 'Tipo', 'Talhão', 'Safra', 'Data', 'Data final', 'Operador', 'Máquina', 'Implemento', 'Área (ha)', 'Horas', 'Situação', 'Mão de obra (R$)', 'Diesel (R$)', 'Produtos (R$)', 'Observação'], of('ordens').map((o) => { const c = cost.get(o.id); return [o.numero, o.tipo, F(o.campo), S(o.safra), o.data, o.data_final, o.funcionario_nome, o.maquina_nome, o.implemento_nome, num(o.area), num(c?.horas ?? o.horas), o.aberta ? 'Aberta' : 'Fechada', num(c?.mao_obra), num(c?.diesel), num(c?.produtos), o.observacao]; })],
    ['Produtos das ordens', ['Ordem', 'Data', 'Talhão', 'Produto', 'Quantidade', 'Unidade'], of('ordens_produtos').map((p) => { const o = order.get(p.ordem); return [o?.numero, o?.data, F(o?.campo), p.nome, num(p.quantidade), p.unidade]; })],
    ['Estoque', ['Produto', 'Categoria', 'Saldo', 'Unidade', 'Mínimo', 'Custo médio (R$)', 'Em uso'], of('estoque_itens').map((e) => [e.nome, e.categoria, num(e.saldo), e.unidade, num(e.minimo), num(e.custo), !!e.ativo])],
    ['Lotes de defensivo', ['Produto', 'Lote', 'Validade', 'Nota', 'Fornecedor', 'Receita', 'Agrônomo', 'Data da receita', 'Entrou', 'Ainda tem'], of('estoque_lotes').map((l) => [item.get(l.item)?.nome, l.lote, l.validade, l.nota, l.fornecedor, l.receita, l.agronomo, l.receita_em, num(l.quantidade), num(l.saldo)])],
    ['Movimentos do estoque', ['Data', 'Produto', 'Tipo', 'Quantidade', 'Valor (R$)', 'Ordem', 'Observação', 'Quem'], of('estoque_movimentos').map((m) => [m.data, item.get(m.item)?.nome, m.tipo, num(m.quantidade), num(m.valor), order.get(m.ordem)?.numero, m.observacao, m.por_nome])],
    ['Funcionários', ['Nome', 'Cargo', 'Ativo'], of('ordens_funcionarios').map((p) => [p.nome, p.cargo, !!p.ativo])],
    ['Horas trabalhadas', ['Dia', 'Pessoa', 'Começou', 'Terminou'], of('servicos_horas').map((h) => [h.dia, h.pessoa_nome, clock(h.comecou_em), clock(h.confirmado_fim ?? h.informado_fim ?? h.sistema_fim)])],
    ['Máquinas', ['Nome', 'Classe', 'Tipo', 'Identificação', 'Horímetro', 'Ativa'], of('ordens_equipamentos').map((e) => [e.nome, e.classe, e.tipo, e.identificacao, num(e.horimetro), !!e.ativo])],
    ['Análises de solo', ['Data', 'Talhão', 'Safra', 'Laboratório', 'Amostra', 'De (cm)', 'Até (cm)', ...keys.map((k) => NUTRI[k] ?? k)], of('solo_amostras').map((a) => [a.data, F(a.campo), S(a.safra), a.laboratorio, a.descricao, num(a.de), num(a.ate), ...keys.map((k) => num(a.valores?.[k]))])],
    ['Tratos do solo', ['Data', 'Talhão', 'Tipo', 'Produto', 'Dose', 'Unidade', 'Observação'], of('solo_tratos').map((a) => [a.data, F(a.campo), a.tipo, a.produto, num(a.dose), a.unidade, a.observacao])],
    ['Colheitas', ['Data', 'Talhão', 'Safra', 'Cultura', 'Quantidade', 'Unidade', 'Área (ha)', 'Quem'], of('colheitas').map((c) => [c.data, F(c.campo), S(c.safra), c.cultura, num(c.quantidade), c.unidade, num(c.area), c.por_nome])],
    ['Contas', ['Data', 'O que foi', 'De quem', 'Nota', 'Valor (R$)', 'Talhão', 'Quem lançou'], of('contas').map((c) => [c.data, c.descricao, c.quem, c.nota, num(c.valor), F(c.campo), c.por_nome])],
    ['Tonéis', ['Nome', 'Tipo', 'Quantidade', 'Capacidade'], of('toneis').map((x) => [x.nome, x.tipo, num(x.quantidade), num(x.capacidade)])],
    ['Movimentos dos tonéis', ['Data', 'Tonel', 'Tipo', 'Quantidade', 'Empresa', 'Nota', 'Valor (R$)', 'Observação', 'Quem'], of('tonel_movimentos').map((m) => [m.data, barrel.get(m.tonel)?.nome, m.tipo, num(m.quantidade), store.get(m.armazem)?.nome ?? m.fornecedor, m.nota, num(sale.get(m.id)?.valor ?? tcost.get(m.id)?.valor), m.observacao, m.por_nome])],
    ['Animais', ['Número', 'Nome', 'Número oficial', 'Espécie', 'Raça', 'Sexo', 'Nascimento', 'Peso (kg)', 'Lote', 'Situação', 'Observação'], of('animais').map((a) => [a.numero, a.nome, a.oficial, a.especie, a.raca, a.sexo, a.nascimento, num(a.peso), lot.get(a.lote)?.nome, a.situacao, a.observacao])],
    ['Histórico dos animais', ['Data', 'Animal', 'Lote', 'Tipo', 'Descrição', 'Quantidade', 'Unidade', 'Custo (R$)', 'Quem'], of('animais_eventos').map((e) => [e.data, animal.get(e.animal)?.numero, lot.get(e.lote)?.nome, e.tipo, e.texto, num(e.quantidade), e.unidade, num(pcost.get(e.id)?.valor), e.por_nome])],
    ['Leite', ['Data', 'Turno', 'Animal', 'Lote', 'Litros', 'Destino', 'Quem'], of('ordenhas').map((o) => [o.data, o.turno, animal.get(o.animal)?.numero, lot.get(o.lote)?.nome, num(o.litros), o.destino, o.por_nome])],
    ['Empresas', ['Nome', 'Tipo', 'Cidade'], of('armazens').map((a) => [a.nome, a.tipo, a.cidade])],
    ['Ocorrências', ['Data', 'Motivo', 'Gravidade', 'Descrição', 'Talhão', 'Máquina', 'Quem'], of('ocorrencias').map((o) => [day(o.inicio_em), o.motivo, o.gravidade, o.texto, F(o.campo), o.maquina_nome, o.pessoa_nome])],
    ['Anotações', ['Data', 'Talhão', 'Quem escreveu', 'Texto', 'Guardada por'], of('anotacoes').map((n) => [day(n.criado_em), F(n.campo), n.por_nome, n.texto, n.guardada_por])],
  ];
  return all.filter(([, , rows]) => rows.length).map(([name, head, rows]) => ({ name, head, rows }));
}
const clock = (v: unknown) => { if (typeof v !== 'string') return null; const d = new Date(v); return Number.isNaN(+d) ? null : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

const enc = new TextEncoder();
export const sha256 = async (b: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource))].map((x) => x.toString(16).padStart(2, '0')).join('');
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const fileName = (s: string) => plain(s).replace(/[^\w. -]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'arquivo';
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const toB64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

const README = (c: Cover, missed: number) => `CÓPIA COMPLETA DA FAZENDA
${c.nome}
Feita em ${new Date(c.feito_em).toLocaleString('pt-BR')} por ${c.por}

O que tem aqui:
  Planilhas  abre no Excel: talhões, ordens, estoque, solo, colheitas, contas, tonéis e animais
  Mapa       abre no Google Earth, quando a cópia sai da tela do mapa
  Laudos     os PDFs das análises de solo
  Anotacoes  fotos e PDFs guardados pelo Escritório
  sistema    o que o Syncronag Maps lê para devolver tudo. Não mexa nesta pasta

Como guardar:
  Copie o arquivo .zip inteiro para o pen drive, sem abrir e salvar de novo. Tenha duas cópias, em lugares diferentes.

Como devolver ao sistema:
  Mande o arquivo .zip ao suporte da Syncronag. A volta só põe o que estiver faltando. O que já está no sistema não muda.
  Arquivo alterado não entra: o sistema confere cada parte.

Não vão na cópia: senhas, acessos das pessoas, contrato com a Syncronag e o histórico de auditoria.
Este arquivo tem dados da fazenda, como custos e salários. Guarde em lugar seguro.${missed ? `\n\nAtenção: ${missed} ${missed === 1 ? 'PDF ou foto não veio' : 'PDFs ou fotos não vieram'} nesta cópia. Faça outra mais tarde.` : ''}
`;

/** Monta a cópia. `map` é o mapa para o Google Earth, quando quem pede está com ele aberto. */
export async function makeBackup(company: string | null, step: Step, map?: string): Promise<{ name: string; bytes: Uint8Array; cover: Cover; /** PDFs e fotos que não vieram. */ missed: number }> {
  for (let turn = 0; ; turn++) {
    const open = await call<{ id: string; nome: string; tabelas: string[] }>('backup_abrir', { p_empresa: company }), files: Entry[] = [], tables: Tables = {}, all = open.tabelas.length + 2;
    for (const [i, name] of open.tabelas.entries()) {
      step(i, all, 'Juntando os dados');
      for (let page = 0; ; page++) {
        const text = await call<string | null>('backup_parte', { p_backup: open.id, p_tabela: name, p_pagina: page });
        if (!text) break;
        files.push({ name: `sistema/dados/${name}-${page}.json`, bytes: enc.encode(text) });
        const rows = JSON.parse(text) as Row[];
        (tables[name] ??= []).push(...rows);
        if (rows.length < (['servicos_pintura', 'pinturas_originais', 'pecuaria_fotos'].includes(name) ? 40 : 1000)) break;
      }
    }
    const cover = await call<Cover | null>('backup_fechar', { p_backup: open.id });
    // alguém lançou no meio: começa de novo, para nada ficar de fora
    if (!cover) { if (turn < 2) continue; throw new Error('Estão lançando coisas agora, e a cópia não fechou. Tente de novo em alguns minutos.'); }
    const where: Record<string, string> = {}, used = new Set<string>();
    let missed = 0;
    for (const [i, f] of cover.arquivos.entries()) {
      step(open.tabelas.length + i / cover.arquivos.length, all, `Juntando os PDFs e as fotos, ${i + 1} de ${cover.arquivos.length}`);
      const text = f.caminho ? '' : await call<string | null>('backup_arquivo', { p_backup: cover.id, p_id: f.id }), kept = f.caminho ? await patient(() => fetchKept(f.caminho!)) : null;
      if (!text && !kept) { missed++; continue; }
      const bytes = kept ?? fromB64(f.tipo === 'laudo' ? text! : text!.slice(text!.indexOf(',') + 1)), ext = f.caminho ? f.caminho.split('.').pop()! : f.tipo === 'foto' ? (/^data:image\/(\w+)/.exec(text!)?.[1] ?? 'jpeg').replace('jpeg', 'jpg') : 'pdf';
      const base = `${f.tipo === 'laudo' ? 'Laudos' : 'Anotacoes'}/${fileName(f.tipo === 'foto' ? `foto ${f.anotacao?.slice(0, 8)} ${(f.ordem ?? 0) + 1}` : f.nome).replace(/\.pdf$/i, '')}`;
      let name = `${base}.${ext}`;
      for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base} ${k}.${ext}`;
      used.add(name.toLowerCase());
      files.push({ name, bytes });
      where[f.id] = f.tipo === 'laudo' || kept ? name : `${name}|${text!.slice(0, text!.indexOf(',') + 1)}`;
    }
    step(all - 1, all, 'Montando o arquivo');
    const sheets = sheetsOf(tables);
    const out = await zip([{ name: 'LEIA-ME.txt', bytes: enc.encode(`\ufeff${README(cover, missed).replace(/\n/g, '\r\n')}`) }, ...(sheets.length ? [{ name: 'Planilhas/Fazenda.xlsx', bytes: await xlsx(sheets) }] : []), ...(map ? [{ name: 'Mapa/talhoes.kml', bytes: enc.encode(map) }] : []), ...files, { name: 'sistema/arquivos.json', bytes: enc.encode(JSON.stringify(where)) }, { name: 'sistema/capa.json', bytes: enc.encode(JSON.stringify(cover)) }]);
    // o que saiu tem de abrir de novo: relê antes de dizer que deu certo
    const back = unzip(out);
    for (const [part, hash] of Object.entries(cover.partes)) if ((await sha256(await back.get(`sistema/dados/${part}.json`)!())) !== hash) throw new Error('A cópia não conferiu. Tente de novo.');
    step(all, all, 'Pronto');
    return { name: `copia-${fileName(cover.nome).toLowerCase().replace(/ /g, '-')}-${cover.feito_em.slice(0, 10)}.zip`, bytes: out, cover, missed };
  }
}

export type Opened = { cover: Cover; parts: [string, () => Promise<Uint8Array>][]; files: { mark: FileMark; /** O conteúdo cru, e na forma antiga, de texto. */ raw: () => Promise<Uint8Array>; read: () => Promise<string> }[] };
const NOT_OURS = 'Este arquivo não é uma cópia completa do Syncronag Maps, ou está estragado.';
/** Abre a cópia e confere cada parte aqui, antes de mandar. Quem decide é o servidor. */
export async function openBackup(bytes: Uint8Array): Promise<Opened> {
  try {
    const box = unzip(bytes), read = async (n: string) => { const f = box.get(n); if (!f) throw new Error(n); return new TextDecoder().decode(await f()); };
    const cover = JSON.parse(await read('sistema/capa.json')) as Cover, where = JSON.parse(await read('sistema/arquivos.json')) as Record<string, string>;
    if (!cover?.id || typeof cover.partes !== 'object') throw new Error('capa');
    return {
      cover, parts: Object.keys(cover.partes).map((p) => { const f = box.get(`sistema/dados/${p}.json`); if (!f) throw new Error(p); return [p, f]; }),
      files: cover.arquivos.flatMap((mark) => { const [name, head] = (where[mark.id] ?? '').split('|'), f = box.get(name); return f ? [{ mark, raw: f, read: async () => `${head ?? ''}${toB64(await f())}` }] : []; }),
    };
  } catch { throw new Error(NOT_OURS); }
}
export type Result = { ensaio: boolean; tabelas: Record<string, { arquivo: number; voltou: number }> };
/** Manda as partes e faz o ensaio: diz o que voltaria, sem mudar nada. */
export async function rehearse(o: Opened, company: string, step: Step): Promise<{ id: string; result: Result }> {
  const r = await call<{ id: string }>('restaurar_abrir', { p_backup: o.cover.id, p_empresa: company }), dec = new TextDecoder();
  for (const [i, [name, read]] of o.parts.entries()) {
    step(i, o.parts.length + 1, 'Conferindo o arquivo');
    let text: string; try { text = dec.decode(await read()); } catch { throw new Error(NOT_OURS); }
    await call('restaurar_parte', { p_restauracao: r.id, p_nome: name, p_dados: text });
  }
  step(o.parts.length, o.parts.length + 1, 'Vendo o que falta');
  return { id: r.id, result: await call<Result>('restaurar_aplicar', { p_restauracao: r.id, p_ensaio: true }) };
}
export async function restore(id: string, o: Opened, company: string, step: Step): Promise<{ result: Result; files: number }> {
  step(0, o.files.length + 1, 'Devolvendo os dados');
  const result = await call<Result>('restaurar_aplicar', { p_restauracao: id, p_ensaio: false });
  let files = 0;
  for (const [i, f] of o.files.entries()) { step(i + 1, o.files.length + 1, `Devolvendo os PDFs e as fotos, ${i + 1} de ${o.files.length}`); 
    const give = (p_dados: string) => call<boolean>('restaurar_arquivo', { p_restauracao: id, p_id: f.mark.id, p_dados });
    if (!f.mark.caminho) { if (await give(await f.read())) files++; continue; }
    // sobe só o que falta
    if (!(await give(''))) continue;
    const kept = await keep(f.mark.tipo === 'laudo' ? 'laudo' : 'nota', company, f.mark.id, await f.raw(), typeOf(f.mark.caminho));
    if (!kept) throw new Error('Os dados voltaram, mas um PDF não subiu. Verifique a internet e restaure de novo: só entra o que falta.');
    if (await give(kept)) files++;
  }
  return { result, files };
}
const LABEL: [string, string[]][] = [['Mapa e safras', ['maps_items']], ['Locais e linhas de plantio', ['maps_plugin_items']], ['Ordens de serviço', ['ordens']], ['Serviços e pinturas', ['servicos', 'servicos_pintura', 'pinturas_originais', 'servicos_ruas', 'servicos_tempos', 'servicos_horas']], ['Falhas e mudas', ['falhas', 'falhas_linhas', 'mudas']], ['Estoque', ['estoque_itens', 'estoque_movimentos', 'estoque_lotes']], ['Funcionários e máquinas', ['ordens_funcionarios', 'ordens_equipamentos', 'ordens_salarios']], ['Análises e tratos do solo', ['solo_laudos', 'solo_amostras', 'solo_tratos']], ['Colheitas', ['colheitas']], ['Tonéis e vendas', ['toneis', 'tonel_movimentos', 'tonel_custos', 'tonel_precos', 'tonel_vendas']], ['Animais e lotes', ['animais', 'lotes', 'animais_eventos', 'animais_passagens', 'pecuaria_custos', 'pecuaria_giros', 'pecuaria_fotos']], ['Leite', ['ordenhas']], ['Contas e empresas', ['contas', 'armazens', 'armazens_fichas']], ['Rotinas, ocorrências e horário', ['rotinas', 'rotinas_feitas', 'ocorrencias', 'horarios']], ['Anotações', ['anotacoes']], ['Detalhes das ordens', ['ordens_custos', 'ordens_dias', 'ordens_produtos']], ['Logotipo', ['empresas_logo']]];
/** O resultado em assuntos, e não em nomes de tabela. */
export const summary = (r: Result) => LABEL.map(([name, l]) => ({ name, all: l.reduce((s, t) => s + (r.tabelas[t]?.arquivo ?? 0), 0), back: l.reduce((s, t) => s + (r.tabelas[t]?.voltou ?? 0), 0) })).filter((x) => x.all);
