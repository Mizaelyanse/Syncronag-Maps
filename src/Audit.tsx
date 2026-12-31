import { truth } from './blame';
import { Failed } from './Failed';
import { useCallback, useEffect, useState } from 'react';
import { cloud } from './cloud';
import { isApp } from './native';
import { access, ROLE, type User } from './session';
import { action, detail, type Entry, when } from './auditLog';
import { Reason } from './Access';
import { formatPhone } from './doc';
import { fetchLogo } from './logo';
import { printAudit, type SealRow } from './Seal';
import { save, sealFile, sealPdf } from './sealPdf';
import { SendSeal } from './SendSeal';
import { PdfView } from './solo/PdfView';

const PAGE = 100;
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const br = (d: string) => d.split('-').reverse().join('/');

/** Quem fez o quê na empresa. Os registros são gravados pelo servidor e ninguém consegue alterá-los. */
export function Audit({ me, company }: { me: User; company: { codigo: string; nome: string; /** Só o suporte tem. */ telefone?: string } }) {
  const [sending, setSending] = useState<SealRow | null>(null);
  const [viewing, setViewing] = useState<{ bytes: Uint8Array; name: string } | null>(null);
  const [phone, setPhone] = useState('');
  const [from, setFrom] = useState(() => day(new Date(Date.now() - 30 * 864e5)));
  const [to, setTo] = useState(() => day(new Date()));
  const [who, setWho] = useState('');
  const [flagged, setFlagged] = useState(false);
  const [names, setNames] = useState<string[]>([]);
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [seals, setSeals] = useState<SealRow[]>([]);
  const [asked, setAsked] = useState(false);
  const [asking, setAsking] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const support = me.papel === 'SUPORTE';

  const query = useCallback(async (start: number, size: number): Promise<Entry[]> => {
    let q = cloud!.from('auditoria').select('id,em,por_nome,papel,tipo,alvo,antes,depois').eq('empresa', company.codigo);
    if (from) q = q.gte('em', new Date(`${from}T00:00:00`).toISOString());
    if (to) q = q.lte('em', new Date(`${to}T23:59:59.999`).toISOString());
    if (who) q = q.eq('por_nome', who);
    if (flagged) q = q.eq('tipo', 'sinalizado');
    const { data, error } = await q.order('em', { ascending: false }).order('id', { ascending: false }).range(start, start + size - 1);
    if (error) throw error;
    return data as Entry[];
  }, [company.codigo, from, to, who, flagged]);

  const [lost, setLost] = useState(false), [again, setAgain] = useState(0);
  const loadSeals = useCallback(async () => {
    const [s, p] = await Promise.all([
      cloud!.from('auditoria_selos').select('*').eq('empresa', company.codigo).order('gerado_em', { ascending: false }).limit(50),
      cloud!.from('pedidos').select('id').eq('empresa', company.codigo).eq('tipo', 'selo').eq('status', 'aberto').limit(1),
    ]);
    if (s.data) setSeals(s.data as SealRow[]);
    setAsked(!!p.data?.length);
  }, [company.codigo]);
  useEffect(() => { loadSeals(); }, [loadSeals]);

  useEffect(() => {
    let on = true;
    setError(''); setLost(false);
    query(0, PAGE).then((r) => {
      if (!on) return;
      setRows(r);
      setMore(r.length === PAGE);
      setNames((n) => [...new Set([...n, ...r.map((x) => x.por_nome)])].sort());
    }, () => on && setLost(true));
    return () => { on = false; };
  }, [query, again]);

  async function all() {
    const out: Entry[] = [];
    for (;;) {
      const part = await query(out.length, 1000);
      out.push(...part);
      if (part.length < 1000) return out;
    }
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await fn(); } catch (e: any) { setError(e instanceof Error && e.name === 'Error' && e.message ? e.message : truth('Não consegui concluir. Verifique a internet.')); } finally { setBusy(false); }
  }
  const csv = () => run(async () => {
    // o apóstrofo impede que o Excel execute um texto que comece como fórmula
    const cell = (v: string) => `"${(/^[=+\-@\t]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    const lines = [['Data', 'Usuário', 'Função', 'Ação', 'Detalhes'], ...(await all()).map((e) => [when(e.em), e.por_nome, ROLE[e.papel] ?? e.papel, action(e), detail(e)])];
    const url = URL.createObjectURL(new Blob(['\ufeff' + lines.map((l) => l.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: `auditoria-${company.codigo}-${from}-a-${to}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const print = () => run(async () => {
    const [list, brand] = await Promise.all([all(), fetchLogo(company.codigo).catch(() => null)]);
    await printAudit({ brand, title: 'Auditoria', intro: `${company.nome}. Período de ${br(from)} a ${br(to)}${who ? `, usuário ${who}` : ''}${flagged ? ', só os sinalizados' : ''}. ${list.length === 1 ? '1 registro' : `${list.length} registros`}. Emitido em ${when(new Date().toISOString())}. Documento sem selo de verificação.`, rows: list });
  });
  const seal = () => run(async () => {
    const { codigo } = await access({ acao: 'emitir_selo', empresa: company.codigo, de: from, ate: to, enviar: true });
    await loadSeals();
    const { data } = await cloud!.from('auditoria_selos').select('*').eq('codigo', codigo).single();
    if (data) setSending(data as SealRow);
  });
  const period = from && to && from <= to;

  return (
    <div className="audit">
      <div className="filters">
        <label>De<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>Até<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        <label>Usuário<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Todos</option>{names.map((n) => <option key={n}>{n}</option>)}</select></label>
        <label>Mostrar<select value={flagged ? 's' : ''} onChange={(e) => setFlagged(!!e.target.value)}><option value="">Tudo</option><option value="s">Só os sinalizados</option></select></label>
      </div>
      <div className="row exports">
        {support ? <button className="primary" disabled={busy || !period} onClick={seal}>Exportar com selo</button>
          : me.papel === 'ADM' && <button className="primary" disabled={busy || asked || !period} onClick={() => setAsking(true)}>{asked ? 'Selo pedido ao suporte' : 'Pedir com selo'}</button>}
        {!isApp && <>
          <button disabled={busy || !rows?.length} onClick={csv}>Planilha</button>
          <button disabled={busy || !rows?.length} onClick={print}>Imprimir sem selo</button>
        </>}
      </div>
      {error && <p className="warn" role="alert">{error}</p>}{!error && lost && <Failed text="Não consegui carregar a auditoria. Verifique a internet." onRetry={() => setAgain((n) => n + 1)} />}
      {seals.length > 0 && (
        <ul className="seals">
          {seals.map((s) => <li key={s.codigo}><div><b>{s.codigo}</b><span>{new Date(s.de).toLocaleDateString('pt-BR')} a {new Date(s.ate).toLocaleDateString('pt-BR')}, {s.qtd === 1 ? '1 registro' : `${s.qtd} registros`}. Emitido em {when(s.gerado_em)}</span></div><div className="acts"><button disabled={busy} onClick={() => run(async () => setViewing({ bytes: await sealPdf(s), name: 'Auditoria com selo' }))}>Ver</button>{!isApp && <button disabled={busy} onClick={() => run(async () => save(await sealPdf(s), sealFile(s)))}>Baixar PDF</button>}{support && <button disabled={busy} onClick={() => setSending(s)}>Enviar</button>}</div></li>)}
        </ul>
      )}
      {rows && (rows.length ? (
        <ul className="log">
          {rows.map((e) => (
            <li key={e.id} className={e.tipo === 'sinalizado' ? 'flagged' : ''}>
              <time dateTime={e.em}>{when(e.em)}</time>
              <div><b>{action(e)}</b>{detail(e) && <p>{detail(e)}</p>}<span>{e.por_nome}, {ROLE[e.papel] ?? e.papel}</span></div>
            </li>
          ))}
        </ul>
      ) : <p className="empty">{isApp ? 'Nenhum registro neste período. Escolha outras datas.' : 'Nenhum registro neste período. Escolha outras datas para baixar a planilha ou imprimir.'}</p>)}
      {more && <button disabled={busy} onClick={() => run(async () => { const r = await query(rows!.length, PAGE); setRows([...rows!, ...r]); setMore(r.length === PAGE); })}>Mostrar mais</button>}
      {asking && <Reason title="Pedir auditoria com selo" text={`O suporte emite um documento com código de verificação, de ${br(from)} a ${br(to)}, e manda em PDF no seu WhatsApp. Você recebe uma notificação quando ele enviar.`} extra={<label>Seu WhatsApp, com DDD<input type="tel" value={phone} required minLength={14} placeholder="(00) 00000-0000" onChange={(e) => setPhone(formatPhone(e.target.value))} /></label>} label="Para que você precisa? (opcional)" ok="Enviar pedido" onClose={() => setAsking(false)}
        onSend={async (motivo) => { await access({ acao: 'pedir_selo', de: from, ate: to, motivo, whatsapp: phone }); setAsked(true); }} />}
      {sending && <SendSeal seal={sending} phone={company.telefone ?? ''} onSent={loadSeals} onClose={() => setSending(null)} />}
      {viewing && <PdfView bytes={viewing.bytes} name={viewing.name} onClose={() => setViewing(null)} />}
    </div>
  );
}
