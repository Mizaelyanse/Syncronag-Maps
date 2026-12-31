import { Brand } from '../Brand';
import type { Feature } from 'geojson';
import { isHere, seasonOf } from '../presence';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MapView, type MapField, type MapHandle } from '../MapView';
import { formatHa, hectares } from '../geo';
import { applyItems } from '../items';
import { thinOf, widthOf } from '../width';
import { SITE, VERSION } from '../native';
import { cloud } from '../cloud';
import { qr } from '../Seal';
import { status } from '../solo/interpret';
import { latest } from '../solo/store';
import { drop, read, write } from '../storage';
import { plantingAt } from '../planting';
import { NO_CROP_COLOR, type Data, type Field, type Path, type Planting } from '../types';
import { KindArt } from '../servico/Kinds';
import { rowBook, setBook, setFixes } from '../linhas/book';
import { colorOf, covers, titleOf, pct as share, percentOf, workOf, type Service } from '../servico/store';
import { call, defaults, pickNews, progress, TV_KEY, upcoming, type LiveReply, type LiveService, type Key, type News, type Reply, type Rhythm, type Screen, type Trouble, type Week, type WeekReply } from './api';
import { AgendaScene, alertsOf, ListScene, TanksScene, weekList, WeekScene } from './Week';
import { MotiveArt } from '../ocorrencia/Operator';
import { clock, motiveName } from '../ocorrencia/store';
import './tv.css';
import { setZone } from '../zone';

const COPY = 'syncronag-maps:tv-dados';
const TOUR = 8;
const TONE = { bad: '#d9472b', low: '#e8962e', good: '#74b341' };
/** Telas que cobrem o mapa inteiro. */
const WIDE: string[] = ['ocorrencias', 'safra', 'agenda', 'resumo', 'toneis'];
const NONE_PAINTED: Feature[] = [];
const NONE: Path = [], nothing = () => {};
const webgl = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const date = (v?: string) => v?.split('-').reverse().join('/');

/** Conversa com o servidor: pede o código, espera a aprovação e depois pergunta o que mudou. */
function useTv() {
  const [key, setKey] = useState<Key | null>(() => read(TV_KEY));
  const [state, setState] = useState<'espera' | 'ok' | 'parada'>(() => (read(COPY) ? 'ok' : 'espera')), [why, setWhy] = useState<Extract<Reply, { estado: 'parada' }> | null>(null), again = useRef<() => void>(() => {});
  const [screen, setScreen] = useState<Screen | null>(() => read(COPY));
  const [offline, setOffline] = useState<Date | null>(null);
  useEffect(() => {
    let live = true, timer = 0, mine = read(TV_KEY) as Key | null, version = (read(COPY) as Screen | null)?.versao ?? '', polls = 0;
    const forget = () => { drop(TV_KEY); drop(COPY); mine = null; version = ''; setKey(null); setScreen(null); setState('espera'); };
    const turn = async () => {
      let wait = 10000;
      try {
        if (!mine) { mine = await call<Key>('tv_pedir', {}); if (!live) return; write(TV_KEY, mine); setKey(mine); }
        const r = await call<Reply>('tv_dados', { p_segredo: mine.segredo, p_versao: version });
        if (!live) return;
        setOffline(null);
        if (r.estado === 'fim') { forget(); wait = 500; } else if (r.estado === 'espera') { setState('espera'); wait = ++polls < 100 ? 3000 : 8000; }
        else if (r.estado === 'parada') { setState('parada'); setWhy(r); wait = 60000; } else {
          setState('ok');
          if (r.estado === 'ok') { version = r.versao; setScreen(r); write(COPY, r); }
        }
      } catch { if (live) setOffline((o) => o ?? new Date()); }
      if (live) timer = window.setTimeout(turn, wait);
    };
    turn();
    // solta a ligação antiga e pede um código novo, sem mexer em nada da empresa
    again.current = () => { clearTimeout(timer); const old = mine; if (old) call('tv_soltar', { p_segredo: old.segredo }).catch(() => {}); forget(); turn(); };
    return () => { live = false; clearTimeout(timer); };
  }, []);
  return { key, state, screen, offline, why, again: () => again.current() };
}

/** A pintura dos serviços, perguntada a cada 10 segundos. Só o que mudou vem de novo. */
function useLive(key: Key | null, on: boolean) {
  const [list, setList] = useState<LiveService[]>([]), [pace, setPace] = useState<Record<string, Rhythm>>({}), [faces, setFaces] = useState<Record<string, string>>({}), asked = useRef<Record<string, string>>({});
  useEffect(() => {
    if (!key || !on) { setList([]); return; }
    let live = true, timer = 0, version = '';
    const areas = new Map<string, LiveService['contorno']>();
    const turn = async () => {
      let wait = 10000;
      try {
        const r = await call<LiveReply>('tv_servicos', { p_segredo: key.segredo, p_versao: version, p_tem: [...areas.keys()] });
        if (!live) return;
        if (r.estado === 'desligado') { version = ''; setList([]); wait = 60000; }
        else setPace(r.ritmo ?? {});
        if (r.estado === 'ok') {
          version = r.versao;
          // a foto vem à parte, uma vez só. Tirou a autorização: some
          for (const s of r.servicos) if ((s.foto ?? '') !== (asked.current[s.id] ?? '')) {
            asked.current[s.id] = s.foto ?? '';
            setFaces((f) => { const { [s.id]: _, ...rest } = f; return rest; });
            if (s.foto) call<string | null>('tv_foto', { p_segredo: key.segredo, p_servico: s.id }).then((img) => { if (live && img && asked.current[s.id] === s.foto) setFaces((f) => ({ ...f, [s.id]: img })); }, () => { asked.current[s.id] = ''; });
          }
          for (const s of r.servicos) if (s.contorno) areas.set(s.id, s.contorno);
          setFixes(Object.fromEntries(r.servicos.filter((s) => s.marcas).map((s) => [s.id, { marcas: s.marcas! }])));
          setList(r.servicos.map((s) => ({ ...s, contorno: areas.get(s.id)! })));
          for (const id of areas.keys()) if (!r.servicos.some((s) => s.id === id && s.status !== 'feito')) areas.delete(id);
        }
      } catch { /* sem internet: fica a última pintura, e o aviso já aparece embaixo */ }
      if (live) timer = window.setTimeout(turn, wait);
    };
    turn();
    return () => { live = false; clearTimeout(timer); };
  }, [key?.segredo, on]);
  return { list, pace, faces };
}

/** Agenda, resumo, tonéis e ocorrências: duas perguntas por minuto, e só o que mudou vem de novo. */
function useWeek(key: Key | null, on: boolean) {
  const [week, setWeek] = useState<Week | null>(null);
  useEffect(() => {
    if (!key || !on) { setWeek(null); return; }
    let live = true, timer = 0, version = '';
    const turn = async () => {
      try {
        const r = await call<WeekReply>('tv_semana', { p_segredo: key.segredo, p_versao: version });
        if ('fuso' in r) setZone(r.fuso as string);
        if (!live) return;
        if (r.estado === 'ok') { version = r.versao; setWeek(r); } else if (r.estado === 'desligado') { version = ''; setWeek(null); }
      } catch { /* sem internet: fica a última */ }
      if (live) timer = window.setTimeout(turn, 30000);
    };
    turn();
    return () => { live = false; clearTimeout(timer); };
  }, [key?.segredo, on]);
  return week;
}

/** A tela fica meses ligada: não deixa apagar, pega a versão nova sozinha e recomeça limpa de madrugada. */
function useAlwaysOn() {
  useEffect(() => {
    const awake = () => { if (document.visibilityState === 'visible') (navigator as any).wakeLock?.request('screen').catch(() => {}); };
    awake();
    document.addEventListener('visibilitychange', awake);
    const born = Date.now();
    const every = setInterval(async () => {
      try {
        const v = (await (await fetch(`${SITE}versao.json?t=${Date.now()}`, { cache: 'no-store' })).json()).version, old = Date.now() - born > 20 * 36e5 && new Date().getHours() === 3;
        // uma tentativa por versão, para nunca ficar recarregando sem parar
        if (old || (v && v !== VERSION && sessionStorage.getItem('tv-versao') !== v)) { sessionStorage.setItem('tv-versao', v); location.reload(); }
      } catch { /* sem internet: continua com o que tem */ }
    }, 20 * 60000);
    return () => { clearInterval(every); document.removeEventListener('visibilitychange', awake); };
  }, []);
}

const full = () => { document.documentElement.requestFullscreen?.().catch(() => {}); };
function useFull() {
  const [on, setOn] = useState(!!document.fullscreenElement);
  useEffect(() => { const f = () => setOn(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  return on;
}

export function TvScreen() {
  const { key, state, screen, offline, why, again } = useTv(), [sure, setSure] = useState(false);
  const wide = useFull();
  useAlwaysOn();
  if (state === 'ok' && screen) return <Show screen={screen} tvKey={key} offline={offline} />;
  const link = key && `${SITE}?ligartv=${key.codigo}`;
  return (
    <div className="tv tv-code">
      <Brand />
      <h1>TV da fazenda</h1>
      {state === 'parada' ? <>
        <p><b>Esta TV está pausada.</b></p>
        <p>{why?.empresa && `${why.empresa}: `}{why?.motivo === 'encerrada' ? `a empresa foi encerrada${why.dia ? ` em ${why.dia}` : ''}.` : why?.motivo === 'bloqueada' ? 'o acesso da empresa está bloqueado. Fale com o suporte.' : why?.motivo === 'sem_tv' ? 'a empresa não está mais com a TV da fazenda ativa.' : 'fale com o Escritório da empresa.'}</p>
        {sure ? <><p>Ligar em outra empresa? Vai aparecer um código novo aqui.</p><div className="tv-choice"><button autoFocus onClick={() => { setSure(false); again(); }}>Sim, quero um código novo</button><button onClick={() => setSure(false)}>Voltar</button></div></> : <button className="primary" autoFocus onClick={() => setSure(true)}>Ligar em outra empresa</button>}
      </> : key ? <>
        <p>No Syncronag Maps, entre com o acesso do Escritório, abra o menu, <b>TV da fazenda</b>, e digite:</p>
        <strong aria-label={`Código ${key.codigo}`}>{key.codigo.slice(0, 3)} {key.codigo.slice(3)}</strong>
        <div className="tv-qr" dangerouslySetInnerHTML={{ __html: qr(link!).outerHTML }} />
        <p>Ou aponte a câmera do celular.</p>
      </> : <p>{offline ? 'Sem internet. Tentando de novo.' : 'Preparando.'}</p>}
      {!wide && document.fullscreenEnabled && <button onClick={full}>Tela cheia</button>}
    </div>
  );
}

type Scene = { id: 'ocorrencias' | 'mapa' | 'safra' | 'solo' | 'agenda' | 'resumo' | 'toneis' } | { id: 'talhao'; field: Field } | { id: 'servico'; service: string; field: Field };

function Show({ screen, tvKey, offline }: { screen: Screen; tvKey: Key | null; offline: Date | null }) {
  const map = useRef<MapHandle>(null);
  const wide = useFull();
  const data = useMemo<Data>(() => {
    const d = applyItems({ version: 1, farms: [], seasons: [], crops: [], fields: [], places: [], plantings: {}, farmId: '', seasonId: '' }, new Map([...screen.itens.map((i) => [i.k, i.d] as const), ...(screen.linhas ?? []).map((r) => [`rows:${r.id}`, r] as const)]));
    setBook(rowBook(d));
    const s = screen.ajustes;
    return { ...d, farmId: d.farms.some((f) => f.id === s.fazenda) ? s.fazenda! : d.farmId, seasonId: d.seasons.some((x) => x.id === s.safra) ? s.safra! : d.seasonId };
  }, [screen]);
  const set = { ...defaults(data), ...screen.ajustes }, tempo = Math.min(120, Math.max(8, Number(set.tempo) || 20));
  const farm = data.farms.find((f) => f.id === data.farmId)!, widths = useMemo(() => (farm?.route ?? []).map((l) => widthOf(farm, l)), [farm]), thins = useMemo(() => (farm?.route ?? []).map((l) => thinOf(farm, l)), [farm]), season = data.seasons.find((s) => s.id === data.seasonId)!;
  const fields = useMemo(() => data.fields.filter((f) => f.farmId === data.farmId && !f.arquivado && isHere(data, f.id, data.seasonId)).sort((a, b) => a.number.localeCompare(b.number, 'pt-BR', { numeric: true })), [data]);
  const places = useMemo(() => data.places.filter((p) => p.farmId === data.farmId), [data]);
  const route = useMemo(() => farm.route ?? [], [data]);
  const plantingOf = (f: Field) => plantingAt(data, f.id, data.seasonId);
  const cropOf = (f: Field) => data.crops.find((c) => c.id === plantingOf(f).cropId);
  const area = (f: Field) => hectares(f.geometry);
  const soilRows = useMemo(() => screen.solo.filter((x) => seasonOf(data, x) === data.seasonId), [data]);
  const soil = useMemo(() => new Map(fields.map((f) => [f.id, latest(soilRows, f.id)] as const).filter(([, l]) => l)), [fields, soilRows]);

  const { list: live, pace, faces } = useLive(tvKey, set.servicos !== false);
  const busy = useMemo(() => live.filter((s) => s.agora && s.contorno && s.safra === data.seasonId && fields.some((f) => f.id === s.campo)), [live, fields, data.seasonId]), busyKey = busy.map((s) => s.id).join();

  const week = useWeek(tvKey, true), troubles = week?.ocorrencias ?? [], tasks = useMemo(() => (week ? weekList(week, data) : []), [week, data]), hasWeek = tasks.length > 0 || !!week?.rotinas?.length, hasTanks = !!week?.toneis.length;
  const [at, setAt] = useState({ i: 0, round: 0 });
  /** Agenda, fazenda inteira e cada talhão ao vivo. Depois, o resto. */
  const scenes = useMemo<Scene[]>(() => {
    const on = (id: string) => set.cenas.includes(id as any), start = (at.round * TOUR) % Math.max(fields.length, 1), one = (id: 'mapa' | 'safra' | 'solo' | 'agenda' | 'resumo' | 'toneis', yes = true): Scene[] => (on(id) && yes ? [{ id }] : []);
    const tour = fields.length > TOUR ? [...fields, ...fields].slice(start, start + TOUR) : fields;
    const now = busy.map((s) => ({ id: 'servico', service: s.id, field: fields.find((f) => f.id === s.campo)! }) as const);
    const list: Scene[] = [...(troubles.length ? [{ id: 'ocorrencias' } as const] : []), ...one('agenda', hasWeek), ...one('mapa'), ...now, ...(on('talhoes') && webgl && !now.length ? tour.map((field) => ({ id: 'talhao', field }) as const) : []), ...one('resumo', hasWeek), ...one('toneis', hasTanks), ...one('safra', fields.length > 0), ...one('solo', soil.size > 0)];
    return list.length ? list : [{ id: 'mapa' }];
  }, [fields, soil, at.round, screen, busyKey, hasWeek, hasTanks, troubles.length > 0]);
  // ocorrência nova aparece na hora, com a tela própria
  const seenBad = useRef<string[]>([]), badKey = troubles.map((o) => o.id).join();
  useEffect(() => { const ids = badKey ? badKey.split(',') : [], fresh = ids.some((x) => !seenBad.current.includes(x)); seenBad.current = ids; if (fresh) setAt((a) => ({ ...a, i: 0 })); }, [badKey]);
  // serviço que começa aparece na hora, já com o zoom nele
  const known = useRef<string[]>([]);
  useEffect(() => {
    const ids = busyKey ? busyKey.split(',') : [], fresh = ids.find((id) => !known.current.includes(id));
    known.current = ids;
    const to = fresh ? scenes.findIndex((x) => x.id === 'servico' && x.service === fresh) : -1;
    if (to >= 0) setAt((a) => ({ ...a, i: to }));
  }, [busyKey]);
  const scene = scenes[Math.min(at.i, scenes.length - 1)], name = scene.id === 'talhao' ? scene.field.id : scene.id === 'servico' ? `sv-${scene.service}` : scene.id;
  useEffect(() => {
    if (scenes.length < 2) return;
    // em "tempo" de 20: um minuto na agenda e no mapa, 15 segundos em cada talhão ao vivo e 25 no resto
    const wait = scene.id === 'agenda' || scene.id === 'mapa' ? tempo * 3 : scene.id === 'servico' ? tempo * 0.75 : scene.id === 'talhao' ? Math.max(8, tempo * 0.5) : tempo * 1.25;
    const t = setTimeout(() => setAt(({ i }) => { const k = Math.min(i, scenes.length - 1); return k + 1 < scenes.length ? { i: k + 1, round: at.round } : { i: 0, round: at.round + 1 }; }), wait * 1000);
    return () => clearTimeout(t);
  }, [at, scenes.length, tempo]);

  /** Só no zoom da máquina trabalhando. Nas outras telas, a cor da cultura. */
  const shown = useMemo(() => (scene.id === 'servico' ? workOf({ list: live as unknown as Service[], paint: Object.fromEntries(live.map((s) => [s.id, Object.fromEntries((s.pintura ?? []).map((t, i) => [i, t]))])) }, null, data.seasonId, data.crops, [scene.service]) : NONE_PAINTED), [scene.id === 'solo' ? null : live, data, name]);
  const items = useMemo<MapField[]>(() => fields.map((field) => {
    const s = soil.get(field.id);
    return { field, title: '', dim: false, color: scene.id === 'solo' ? (s ? TONE[status(s.main).tone] : NO_CROP_COLOR) : cropOf(field)?.color ?? NO_CROP_COLOR };
  }), [fields, soil, scene.id === 'solo']);
  useEffect(() => {
    if (WIDE.includes(scene.id)) return;
    const t = setTimeout(() => (scene.id === 'talhao' || scene.id === 'servico' ? map.current?.fit([scene.field], [], [], 2600, near) : map.current?.fit(fields, route, places, 2000, near)), 100), /** TV 4K sem ampliar: mais pontos na tela pedem mais zoom. */ near = innerWidth > 2400 ? 17.2 : 16;
    return () => clearTimeout(t);
  }, [name, fields, places, route]);

  const total = fields.reduce((s, f) => s + area(f), 0);
  const crops = data.crops.map((c) => ({ ...c, ha: fields.filter((f) => cropOf(f)?.id === c.id).reduce((s, f) => s + area(f), 0) })).filter((c) => c.ha).sort((a, b) => b.ha - a.ha);

  const news = useNews(set.cenas.includes('novidades'));
  const alerts = week ? alertsOf(week, tasks, upcoming(fields, plantingOf)) : [], ticker = [...alerts.filter((a) => a.tone !== 'good').map((a) => a.text), ...upcoming(fields, plantingOf), ...pickNews(news, crops.map((c) => c.name))];

  return (
    <div className={`tv tv-show${set.fundo === 'branco' ? ' tv-white' : ''}`}>
      <header><Brand /><h1>{farm.name}</h1><span>{season.name}</span><Clock /></header>
      <main>
        {webgl ? <MapView ref={map} items={items} work={shown} route={scene.id === 'solo' ? [] : route} widths={widths} thins={thins} track={NONE} guide={null} selectedId={scene.id === 'talhao' || scene.id === 'servico' ? scene.field.id : null} tool="pan" opacity={0.8} names={false} places={places} ground={set.fundo} sun={false} compare={null} placing={null}
          onSelect={nothing} onPoints={nothing} onPicked={nothing} onErase={nothing} onPosition={nothing} onNotice={nothing} /> : <p className="tv-nomap">Esta TV não consegue mostrar o mapa. Use um computador ou uma TV Box.</p>}
      </main>
      <aside key={name}>
        {scene.id === 'mapa' && busy.length > 0 && <AllLive list={busy} fields={fields} crops={data.crops} pace={pace} faces={faces} />}
        {scene.id === 'mapa' && !busy.length && <>
          <h2>{formatHa(total)}</h2><p>em {fields.length} {fields.length === 1 ? 'talhão' : 'talhões'}</p>
          <ul className="tv-bars">{crops.slice(0, 8).map((c) => <li key={c.id}><b>{c.name}</b><span>{formatHa(c.ha)}</span><i><u style={{ width: `${(c.ha / crops[0].ha) * 100}%`, background: c.color }} /></i></li>)}</ul>
        </>}
        {scene.id === 'talhao' && <OneField f={scene.field} p={plantingOf(scene.field)} crop={cropOf(scene.field)} soil={set.cenas.includes('solo') ? soil.get(scene.field.id) ?? null : null} />}
        {scene.id === 'servico' && live.some((s) => s.id === scene.service) && <LiveScene s={live.find((s) => s.id === scene.service)!} f={scene.field} crops={data.crops} pace={pace[scene.service]} face={faces[scene.service]} />}
        {scene.id === 'solo' && <SoilScene list={fields.map((f) => ({ f, l: soil.get(f.id) }))} />}
      </aside>
      {scene.id === 'agenda' && week && (week.jeito === 'lista' ? <ListScene week={week} list={tasks} /> : <AgendaScene monday={week.segunda} list={tasks} now={tasks.filter((r) => r.state === 'andando' || r.state === 'parado')} done={Object.fromEntries(live.filter((s) => s.agora).map((s) => [`${s.campo}|${titleOf(s)}`, s.pintura?.length ? percentOf(s, s.pintura) : s.feito]))} />)}
      {scene.id === 'ocorrencias' && <TroubleScene list={troubles} />}
      {scene.id === 'resumo' && week && <WeekScene monday={week.segunda} list={tasks} alerts={alerts} />}
      {scene.id === 'toneis' && week && <TanksScene week={week} farms={data.farms} />}
      {scene.id === 'safra' && <SeasonScene name={season.name} p={progress(fields, plantingOf, area)} crops={crops.map((c) => ({ ...c, p: progress(fields.filter((f) => cropOf(f)?.id === c.id), plantingOf, area) }))} />}
      <footer className={troubles.length && !offline ? 'tv-bad' : ''}>
        {troubles.length && !offline ? <p><b>{troubles.length > 1 ? `${troubles.length} ocorrências` : 'Ocorrência'}</b>{troubles.slice(0, 3).map((o) => <span key={o.id}>{troubleText(o)}{o.onde && <em>{o.onde}</em>}</span>)}</p>
          : offline ? <p className="tv-off">Sem internet desde {offline.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}. Mostrando os últimos dados.</p>
          : ticker.length ? <div className="tv-run" key={ticker.join()} style={{ animationDuration: `${Math.max(24, ticker.join('').length * 0.16)}s` }}>{ticker.map((t, i) => <span key={i}>{t}</span>)}</div> : <p>{screen.empresa}, ao vivo pelo Syncronag Maps</p>}
      </footer>
      <div className="tv-dots" aria-hidden="true">{scenes.map((_, i) => <i key={i} className={i === at.i ? 'on' : ''} />)}</div>
      {!wide && document.fullscreenEnabled && <button className="tv-full" onClick={full}>Tela cheia</button>}
    </div>
  );
}

const NEWS = 'syncronag-maps:tv-noticias';
/** Notícias públicas, conferidas a cada meia hora. Sem internet, ficam as últimas. */
function useNews(on: boolean) {
  const [news, setNews] = useState<News[]>(() => read(NEWS) ?? []);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const load = async () => {
      const { data, error } = await cloud!.functions.invoke('noticias');
      if (live && !error && Array.isArray(data) && data.length) { setNews(data); write(NEWS, data); }
    };
    load();
    const every = setInterval(load, 30 * 60000);
    return () => { live = false; clearInterval(every); };
  }, [on]);
  return on ? news : [];
}

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 5000); return () => clearInterval(t); }, []);
  return <time>{now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}<b>{now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</b></time>;
}

/** Um serviço acontecendo agora. Sem dizer quem é: a TV fica à vista de todos. */
function LiveScene({ s, f, crops, pace: r, face }: { s: LiveService; f: Field; crops: Data['crops']; pace?: Rhythm; face?: string }) {
  const color = colorOf(s as unknown as Service, crops), n = s.pintura?.length ? percentOf(s, s.pintura) : s.feito, ha = hectares(f.geometry), crop = s.tipo === 'plantio' && crops.find((c) => c.id === s.cultura)?.name;
  return <div className="tv-live">
    <p className="tv-now"><i />Em andamento</p>
    <div className="tv-job">{face ? <img className="tv-face" src={face} alt="" style={{ borderColor: color }} /> : <KindArt kind={s.tipo} color={color} />}<div><h2>Talhão {f.number}</h2><p>{titleOf(s)}{crop && `, ${crop}`}</p></div></div>
    {covers(s) && <><b className="tv-pct">{share(n)}</b><span className="tv-line"><u style={{ width: `${n}%`, background: color }} /></span>
    <p>{formatHa((ha * n) / 100)} de {formatHa(ha)}</p></>}
    {r && r.m !== null && <PaceTiles r={r} />}
    {!!r && r.ha > QUIET && <p className="tv-quiet">Sem sinal do celular há {Math.round(r.ha / 60)} min. O caminho chega quando o sinal voltar.</p>}
  </div>;
}

const QUIET = 120, dec = (v: number, d = 1) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
/** Medida do serviço, e não da pessoa. Parada não derruba a média. */
function PaceTiles({ r }: { r: Rhythm }) {
  const min = r.min ?? 0, still = r.ha > QUIET;
  return <div className="tv-pace">{([[still ? '–' : dec(r.v ?? 0), 'km/h', 'agora'], [r.media ? dec(r.media) : '–', 'km/h', 'média'], [dec((r.m ?? 0) / 1000), 'km', 'percorridos'], [min < 60 ? String(min) : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`, min < 60 ? 'min' : '', 'trabalhando']] as const).map(([v, u, name]) => <div key={name}><b>{v}<small>{u}</small></b><span>{name}</span></div>)}</div>;
}
const ago = (iso: string) => clock(Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 6e4)));
const troubleText = (o: Trouble) => [o.maquina, motiveName(o.motivo).toLowerCase(), `há ${ago(o.desde)}`].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase());
/** Tela própria enquanto houver ocorrência aberta. Sem dizer de quem é. */
function TroubleScene({ list }: { list: Trouble[] }) {
  return <section className="tv-season tv-trouble"><h2>{list.length > 1 ? `${list.length} ocorrências agora` : 'Ocorrência agora'}</h2>
    <ul>{list.slice(0, 5).map((o) => <li key={o.id}><MotiveArt id={o.motivo} size={64} /><div><b>{motiveName(o.motivo)}</b><span>{[o.maquina, o.onde].filter(Boolean).join(', ') || 'Fazenda'}</span></div><strong>{ago(o.desde)}<small>desde {new Date(o.desde).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small></strong></li>)}</ul>
    {list.length > 5 && <p>E mais {list.length - 5}</p>}</section>;
}

const ROWS = 6;
/** Todos os que estão trabalhando agora, juntos. Também sem dizer quem é. */
function AllLive({ list: live, fields, crops, pace, faces }: { list: LiveService[]; fields: Field[]; crops: Data['crops']; pace: Record<string, Rhythm>; faces: Record<string, string> }) {
  const place = (s: LiveService) => fields.findIndex((f) => f.id === s.campo), list = [...live].sort((a, b) => place(a) - place(b));
  return <div className={`tv-live tv-all${list.length > 4 ? ' many' : ''}`}>
    <p className="tv-now"><i />Em andamento</p>
    <h2>{list.length} {list.length === 1 ? 'serviço' : 'serviços'}</h2>
    <ul>{list.slice(0, ROWS).map((s) => { const color = colorOf(s as unknown as Service, crops), n = s.pintura?.length ? percentOf(s, s.pintura) : s.feito; return <li key={s.id}>
      {faces[s.id] ? <img className="tv-face" src={faces[s.id]} alt="" style={{ borderColor: color }} /> : <KindArt kind={s.tipo} color={color} />}<div><b>Talhão {fields.find((f) => f.id === s.campo)?.number}</b><p>{titleOf(s)}{pace[s.id] && pace[s.id].ha <= QUIET && !!pace[s.id].v && `, ${dec(pace[s.id].v!)} km/h`}</p>{covers(s) && <span className="tv-line"><u style={{ width: `${n}%`, background: color }} /></span>}</div>{covers(s) && <strong>{share(n)}</strong>}</li>; })}</ul>
    {list.length > ROWS && <p>E mais {list.length - ROWS} no mapa.</p>}
  </div>;
}

function OneField({ f, p, crop, soil }: { f: Field; p: Planting; crop?: { name: string; color: string; unit: string }; soil: ReturnType<typeof latest> }) {
  const s = soil && status(soil.main);
  const rows = [['Situação', p.status], ['Variedade', p.variety], ['Plantio', date(p.planted)], ['Colheita', date(p.harvest)], ['Produtividade', p.yield && `${p.yield} ${crop?.unit ?? 'sc/ha'}`]].filter(([, v]) => v);
  return <>
    <h2>Talhão {f.number}</h2>{f.name && <p>{f.name}</p>}
    <p className="tv-crop" style={{ borderColor: crop?.color ?? NO_CROP_COLOR }}><b>{crop?.name ?? 'Sem cultura'}</b>{formatHa(hectares(f.geometry))}</p>
    <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    {s && <p className="tv-soil" style={{ borderColor: TONE[s.tone] }}><b>Solo: {s.title.toLowerCase()}</b>{s.text}</p>}
  </>;
}

function SoilScene({ list }: { list: { f: Field; l?: ReturnType<typeof latest> }[] }) {
  const done = list.filter((x) => x.l).map((x) => ({ f: x.f, s: status(x.l!.main) })), order = { bad: 0, low: 1, good: 2 };
  const count = (t: string) => done.filter((d) => d.s.tone === t).length;
  return <>
    <h2>Solo</h2><p>{done.length} de {list.length} talhões analisados</p>
    <ul className="tv-keys">{([['good', 'Bom'], ['low', 'Pede atenção'], ['bad', 'Precisa corrigir']] as const).map(([t, n]) => <li key={t}><i style={{ background: TONE[t] }} />{n}<b>{count(t)}</b></li>)}</ul>
    <ul className="tv-list">{done.filter((d) => d.s.tone !== 'good').sort((a, b) => order[a.s.tone] - order[b.s.tone]).slice(0, 4).map((d) => <li key={d.f.id} style={{ borderColor: TONE[d.s.tone] }}><b>Talhão {d.f.number}</b>{d.s.text}</li>)}</ul>
  </>;
}

type P = ReturnType<typeof progress>;
function SeasonScene({ name, p, crops }: { name: string; p: P; crops: { id: string; name: string; color: string; ha: number; p: P }[] }) {
  return (
    <section className="tv-season">
      <h2>{name}</h2>
      {p.total === 0 ? <p>Nenhum talhão com cultura nesta safra ainda.</p> : <>
        <div className="tv-big">
          <div><b>{pct(p.planted, p.total)}%</b>plantado<i><u style={{ width: `${pct(p.planted, p.total)}%` }} /></i></div>
          <div><b>{pct(p.harvested, p.total)}%</b>colhido<i><u style={{ width: `${pct(p.harvested, p.total)}%` }} /></i></div>
          <div><b>{formatHa(p.ready)}</b>pronto para colher</div>
        </div>
        <ul className="tv-crops">{crops.slice(0, 6).map((c) => <li key={c.id}><span style={{ borderColor: c.color }}>{c.name}</span><i><u className="a" style={{ width: `${pct(c.p.planted, c.p.total)}%`, background: c.color }} /><u style={{ width: `${pct(c.p.harvested, c.p.total)}%`, background: c.color }} /></i><b>{pct(c.p.planted, c.p.total)}% plantado, {pct(c.p.harvested, c.p.total)}% colhido</b></li>)}</ul>
        {p.unknown > 0 && <p>{formatHa(p.unknown)} sem situação informada na ficha do talhão.</p>}
      </>}
    </section>
  );
}
