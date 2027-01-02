import './styles.ts';
import { freeColor } from './cropColor';
import { trimmed, under } from './overlap';
import { useUnsaved } from './unsaved';
import { truth } from './blame';
import { Brand } from './Brand';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Feature, Polygon, Position } from 'geojson';
import { FieldForm } from './FieldForm';
import { Said, said } from './Said';
import { Icon } from './Icon';
import { SaveState, SyncStatus } from './SyncStatus';
import { MyAccount, SideMenu, type MenuItem } from './Menu';
import { hasPlugin } from './pluginCatalog';
import { PlaceForm, PlaceIcon, PlaceInfo, PlacePicker, PowerPicker } from './Places';
import { fold as foldLine, POWER, wireOf } from './power';
import { EDGE, isArea, isEdge, placeCenter, placeTitle, placeType, spotPlace } from './placeTypes';
import { SECTOR, SectorAsk, useSector, type Sector } from './setor';
import { flush, useOutbox } from './pecuaria/outbox';
import { Registry } from './Registry';
import { findUpdate, UpdateDialog, UpdateNotice, type Release } from './Update';
import { Intro, useIntro } from './Intro';
import { TermsDialog, TermsScreen } from './Terms';
import { VerifyScreen } from './Seal';
import { LoginScreen, Modal, PasswordDialog, TeamDialog } from './Access';
import { CodeScreen } from './Phone';
import { EditSheet, type EditTool } from './EditSheet';
import { DeskNotice, face, Over, MorePage, PhoneHome, PhoneNav, Sheet, LiveButton, TodayButton, Tools, VisitBar, Where, type Tab } from './phone/PhoneHome';
import { PageNav } from './os/Page';
import { FieldInfo } from './FieldInfo';
import { useLogo } from './logo';
import { PrintMapDialog } from './PrintMap';
import { Summary } from './Summary';
import { useSoil } from './solo/store';
import { jobName, today } from './os/store';
import { KindArt } from './servico/Kinds';
import { CloseOrder } from './os/CloseOrder';
import { BlockedScreen, Halt } from './halt';
import { useHeads, useHours, type Change } from './horario/store';
import { AskHour, ChangeForm, MyChanges, OperatorHours } from './horario/OperatorHours';
import { HoursPage, seedOf } from './horario/HoursPage';
import { farmNow } from './horario/rules';
import { unanswered } from './servico/situation';
import { OpenOccurrence } from './ocorrencia/Operator';
import { isHalted } from './halted';
import { NoteForm } from './anota/NoteForm';
import { NotesPage } from './anota/NotesPage';
import { splitSeasons } from './seasons';
import { useSettled } from './servico/settle';
import { useNotes, when as whenNote } from './anota/store';
import { whats } from './contact';
import { UsagePanel, UsageRing, useUsage } from './UsagePanel';
import { amount } from './limits';
import { AskAlerts, useArrival } from './servico/alerts';
import { AskBattery, useFieldReady, newsSeen, notify } from './servico/phone';
import type { Hit } from './find';
import { Search } from './Search';
import { useNewer } from './newer';
import { useFeed, Recent, Ticker } from './painel/Feed';
import { LiveBar, LiveCall, Panel } from './painel/Panel';
import { upcoming } from './tv/api';
import { TurnDialog } from './pecuaria/TurnDialog';
import { NewFarmDialog, NewPen, PenPanel } from './pecuaria/Pens';
import { withHeads } from './pecuaria/counts';
import { areaOf, countHeads, heads, held, useHerd, type Animal } from './pecuaria/store';
import { unpackId } from './pecuaria/tag';
import { TankCard } from './painel/Silo';
import { fillOf, isLow } from './painel/tanks';
import { canEnter, OperatorTanks } from './painel/OperatorTanks';
import { useTanks } from './painel/useTanks';
import { OperatorHome, type ListKit, type TroubleKit } from './servico/OperatorHome';
import { OpenWork, PastWork } from './servico/FieldWork';
import { Page } from './os/Page';
import { useOperators, covers, doneIn, handsOn, titleOf, pct, colorOf, daysOf, isOpen, unsentMeters, useServices, useWorking, inView, workOf, type Service, type Services, watchForNews } from './servico/store';
import { useMine } from './os/mine';
import { Closed } from './os/Closed';
import { OperatorAccount } from './os/Operator';
import { canCare, plus, useOrders, type Order } from './os/store';
import { isHere, seasonOf, setPresent, splitHere, startHere } from './presence';
import { RecoverForm } from './Recover';
import { useSun } from './sun';
import { until } from './Visit';
import { alive, continueWith, farmAlive, hasPast, mainFarm, oldOne, plantedIn, setArchived, setFarmArchived, type Past as FieldPast } from './archive';
import { DivisaDialog } from './Divisa';
import { MAP_FILES, readMapFile } from './files';
import { ImportReview, matchFields, type Choice, type Match } from './ImportReview';
import { RoadForm } from './Road';
import { StepsDialog } from './Steps';
import { sameWidth, widthOf, withRoute, withWidth, thinOf } from './width';
import { Notices } from './Notices';
import { addPath, formatMeters, guideTo, mergeTracks, nearest, pathLength, removeSegment, routeLength } from './route';
import { useRecorder } from './recorder';
import { motiveName, toCheck as unseen, useChiefs, useOccurrences, useSeen, type Occurrence, since } from './ocorrencia/store';
import { OccurrencePage } from './ocorrencia/OccurrencePage';
import { falls, isLista, mineRoutine, useRoutines, useSupport } from './lista/store';
import { read, write } from './storage';
import { canEdit, roleOf, seesCosts, useSession, type User } from './session';
import { cloud } from './cloud';
import { COMPACT, isApp, isMobile } from './native';
import { inRows, patched, plantingAt } from './planting';
import { cleanPolygon, formatHa, hectares, splitPolygon, toKml, type Imported, labelPoint } from './geo';
import { isData, useStore } from './store';
import { rowBook, rowFeatures, setBook, summaryOf } from './linhas/book';
import { StreetsPanel } from './linhas/StreetsPanel';
import { useSeedlings } from './linhas/seedlings';
import { gapJob, useGaps } from './linhas/gaps';
import { plantaInput } from './planta/input';
import { setFixes, fixesOf, greenOf } from './linhas/book';
import { RowsCard, RowsFieldInfo } from './linhas/RowsInfo';
import { NO_CROP, NO_CROP_COLOR, uid, type Data, type Field, type Path, type Place, type Planting, type Tool } from './types';
import { setZone } from './zone';
import type { Walk, Ground, MapField, MapHandle } from './MapView';
import { HERD_TABS, type HerdTab } from './pecuaria/tabs';
import { useChecks } from './pecuaria/checks';
import { later, mapWait } from './later';
import { ClosedCard, closedText, useClosed, useClosedLoad } from './os/shut';
import { useGear } from './servico/Gear';
import { tourSeen, VisitTour } from './phone/VisitTour';

// cada tela grande é um arquivo: a de entrar não espera por elas, e o resto chega em segundo plano
const MapView = later(() => import('./MapView'), 'MapView', mapWait);
const TanksPage = later(() => import('./painel/TanksPage'), 'TanksPage');
const SupportScreen = later(() => import('./Support'), 'SupportScreen');
const TvScreen = later(() => import('./tv/TvScreen'), 'TvScreen');
const RowsTool = later(() => import('./linhas/RowsTool'), 'RowsTool');
const Counter = later(() => import('./linhas/Counter'), 'Counter');
const Stock = later(() => import('./os/Stock'), 'Stock');
const Registers = later(() => import('./os/Registers'), 'Registers');
const SoilPage = later(() => import('./solo/SoilPage'), 'SoilPage');
const NO_ORDERS: Order[] = [];
const OrderPaper = later(() => import('./os/OrderPaper'), 'OrderPaper');
const WorkReportView = later(() => import('./servico/WorkReport'), 'WorkReportView');
const TvDialog = later(() => import('./tv/TvDialog'), 'TvDialog');
const PlantaDialog = later(() => import('./planta/PlantaDialog'), 'PlantaDialog');
const FleetCosts = later(() => import('./painel/FleetCosts'), 'FleetCosts');
const LossesPage = later(() => import('./painel/Losses'), 'LossesPage');
const BackupDialog = later(() => import('./BackupDialog'), 'BackupDialog');
const ServicesPage = later(() => import('./servico/ServicesPage'), 'ServicesPage');
const Audit = later(() => import('./Audit'), 'Audit');
const GapsPanel = later(() => import('./linhas/GapsPanel'), 'GapsPanel');
const FieldFolders = later(() => import('./os/Folders'), 'FieldFolders');
const OrdersPage = later(() => import('./os/Folders'), 'OrdersPage');
const RegisterPage = later(() => import('./os/Folders'), 'RegisterPage');
const SoilFolder = later(() => import('./os/Folders'), 'SoilFolder');
const AreaHerd = later(() => import('./pecuaria/HerdPage'), 'AreaHerd');
const HerdPage = later(() => import('./pecuaria/HerdPage'), 'HerdPage');
const HerdHome = later(() => import('./pecuaria/Home'), 'HerdHome');

type Dialog = { title: string; label?: string; value?: string; text?: ReactNode; ok: string; run: (value: string) => void; alt?: { label: string; run: () => void }; /** O botão que não faz nada, quando "Cancelar" confunde. */ stay?: string; /** Por que este nome não serve. */ bad?: (value: string) => string; /** Chave para não mostrar de novo. */ mute?: string };
type Toast = { text: string; /** Serviço finalizado: o relatório já está pronto. */ report?: string; undo?: boolean; /** Acabou de desfazer: oferece voltar atrás e ver as outras. */ redo?: boolean };

/** Nome sem acento e sem maiúscula, para comparar. */
const bare = (t: string) => t.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const nextNumber = (fields: Field[]) => String(fields.reduce((m, f) => Math.max(m, parseInt(f.number) || 0), 0) + 1);
const byNumber = (a: Field, b: Field) => a.number.localeCompare(b.number, 'pt-BR', { numeric: true });

const HELP: Record<Exclude<Tool, 'pan'>, string> = {
  draw: 'Clique para marcar os cantos do talhão. Arraste um ponto para corrigir; botão direito apaga.',
  edit: 'Arraste os pontos laranja. Arraste um ponto branco para criar um canto. Botão direito apaga.',
  split: 'Marque a linha de corte, de um lado ao outro do talhão.',
  route: 'Clique para marcar o caminho. Para ligar ao trajeto que já existe, clique em cima da linha vermelha.',
  place: 'Clique no mapa para colocar o símbolo. Clique de novo ou arraste para mudar de lugar.',
  zone: 'Clique para marcar o contorno da área. Arraste um ponto para corrigir; botão direito apaga.',
  erase: 'Clique no trecho do trajeto que você quer apagar.',
  rows: '',
};
/** No celular não há clique nem botão direito. */
const HELP_TOUCH: Partial<Record<Tool, string>> = {
  draw: 'Toque em cada canto do talhão. Arraste um ponto para corrigir.',
  edit: 'Arraste os pontos laranja. Arraste um ponto branco para criar um canto. Toque em um ponto para poder apagar.',
  split: 'Toque para marcar a linha de corte, de um lado ao outro do talhão.',
  route: 'Toque para marcar o caminho. Para ligar ao trajeto que já existe, toque em cima da linha vermelha.',
  place: 'Toque no mapa para colocar o símbolo. Toque de novo para mudar de lugar.',
  zone: 'Toque para marcar o contorno da área. Arraste um ponto para corrigir.',
  erase: 'Toque no trecho do trajeto que você quer apagar.',
};
/** Ajuste da rede de energia. */
const HELP_WIRE = ['', 'Arraste os pontos. Arraste um ponto branco para criar outro. Botão direito apaga.'];
const SAVE: Record<string, [string, number]> = { draw: ['Salvar talhão', 3], edit: ['Salvar contorno', 3], split: ['Dividir talhão', 2], route: ['Salvar trajeto', 2], place: ['Salvar local', 1], zone: ['Salvar área', 3] };
const NO_ROUTE: Path[] = [];
const NO_CREW: Feature[] = [];
const NO_TRACK: Path = [];
const NO_PLACES: Place[] = [];
const FOLDED = 'syncronag-maps:painel-recolhido';
const ROUTE_TIP = 'syncronag-maps:dica-trajeto';

/** Escolha de cada aparelho. */
const GROUND = 'syncronag-maps:fundo';
const GROUNDS: [Ground, string][] = [['satelite', 'Satélite'], ['branco', 'Branco']];
const ADDRESS = new URLSearchParams(location.search);
/** Endereço ?selo=CÓDIGO, do documento de auditoria: abre a conferência, com ou sem login. */
const SEAL = ADDRESS.get('selo');
/** ?tv é a tela da TV; ?ligartv=CÓDIGO vem do QR Code dela, para a chefia aprovar. */
/** ?animal=CÓDIGO vem do QR Code da placa. Vale depois do login, uma vez. */
let TAG = ADDRESS.get('animal');
const TV = ADDRESS.has('tv'), LINK_TV = ADDRESS.get('ligartv');

export function App() {
  if (TV && cloud) return <TvScreen />;
  return SEAL !== null && cloud ? <VerifyScreen code={SEAL} /> : <Main />;
}

function Main() {
  const session = useSession();
  // antes de qualquer conta de dia ou hora
  setZone(session.user?.fuso);
  /** "Vou trabalhar agora": quem manda e também opera vê a tela do operador, com o mesmo login. O poder no servidor não muda. */
  const [acting, setActing] = useState(() => read(ACTING) === true);
  const act = (on: boolean) => { write(ACTING, on); setActing(on); };
  const { user } = session;
  const intro = useIntro();
  const [demo, setDemo] = useState(!cloud);
  const [password, setPassword] = useState(false);

  let screen;
  if (session.waiting) screen = <CodeScreen onDone={session.refresh} onExit={() => { session.signOut().catch(() => {}); }} />;
  else if (session.blocked) screen = <BlockedScreen chief={session.blocked.chefia} company={session.blocked.empresa} onCheck={session.refresh} onExit={() => { session.signOut().catch(() => {}); }} />;
  else if (user?.aceitarTermos) screen = <TermsScreen onDone={session.refresh} onExit={() => { session.signOut().catch(() => {}); }} />;
  else if (user?.papel === 'SUPORTE') screen = <SupportScreen key={user.id} me={user} onSignOut={session.signOut} onPassword={() => setPassword(true)} onAccount={session.refresh} />;
  else if (user) { const field = acting && !!user.opera && isMobile, me: User = field ? { ...user, papel: 'TECNICO', funcao: 'OPERADOR', editaMapa: false } : user; screen = <MapApp key={user.id + me.papel + canEdit(me) + user.trocarSenha} user={me} role={field ? roleOf(user) : undefined} onAct={user.opera && isMobile ? act : undefined} onSignOut={async () => { await session.signOut(); act(false); }} onPassword={() => setPassword(true)} onAccount={session.refresh} onLogin={() => {}} />; }
  else if (demo) screen = <MapApp key="demo" user={null} onSignOut={session.signOut} onPassword={() => {}} onAccount={() => {}} onLogin={() => setDemo(false)} />;
  else screen = <LoginScreen notice={session.notice} onDemo={() => setDemo(true)} />;

  useLayoutEffect(() => document.documentElement.setAttribute('data-look', ''), []);
  const done = () => { setPassword(false); session.refresh(); };
  return <>
    {screen}
    {user && user.papel !== 'SUPORTE' && !session.blocked && !session.waiting && <Halt user={user} />}
    {intro ? <Intro stage={intro} /> : <UpdateNotice />}
    <Said />
    {user && !user.aceitarTermos && (user.trocarSenha || password) && <PasswordDialog key={String(user.trocarSenha)} forced={user.trocarSenha} onDone={done} onClose={() => setPassword(false)} />}
  </>;
}

const ACTING = 'syncronag-maps:trabalhando';
type MapAppProps = { user: User | null; /** O cargo de verdade, de quem está com a tela do operador. */ role?: string; /** Troca entre as duas funções. */ onAct?: (field: boolean) => void; onSignOut: () => Promise<void>; onPassword: () => void; onAccount: () => void; onLogin: () => void };

function MapApp({ user, role, onAct, onSignOut, onPassword, onAccount, onLogin }: MapAppProps) {
  const store = useStore(user);
  const { data, change } = store;
  const { reader } = store;
  /** A chefia só assiste: mapa em fundo branco e o painel da fazenda. Em empresa sem Escritório, ele ainda faz tudo. */
  const watching = user?.papel === 'ADM' && !canEdit(user);
  /** No celular: um ponto do desenho está escolhido, ou a ficha está aberta para mudar. */
  const [picked, setPicked] = useState(false);
  const [editing, setEditing] = useState(false);
  const fresh = useRef<string | null>(null);
  const map = useRef<MapHandle>(null);
  const file = useRef<HTMLInputElement>(null);
  const [tool, setTool] = useState<Tool>('pan');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [only, setOnly] = useState<string | null>(null);
  const [opacity, setOpacity] = useState(0.8);
  const [names, setNames] = useState(false);
  const [ground, setGround] = useState<Ground>(() => GROUNDS.find(([g]) => g === read(GROUND))?.[0] ?? 'satelite');
  const [showRoute, setShowRoute] = useState(true), /** Energia: desenhando a área de um painel, e não a rede. */ [powerArea, setPowerArea] = useState(false);
  const [showPlaces, setShowPlaces] = useState(true), /** A divisa liga e desliga sozinha, sem as outras áreas. */ [showEdge, setShowEdge] = useState(true);
  /** Símbolo escolhido para o local que está sendo marcado. */
  const [placing, setPlacing] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [panel, setPanel] = useState<'backup' | 'uso' | 'lists' | 'energia' | 'anota' | 'anotacoes' | 'perdas' | 'menu' | 'notices' | 'team' | 'audit' | 'account' | 'registry' | 'horario' | 'mudancas' | 'meu-historico' | 'novo-curral' | 'picker' | 'terms' | 'summary' | 'print' | 'toneis' | 'saida' | 'edit' | 'solo' | 'solo-ver' | 'os' | 'os-custos' | 'where' | 'hoje' | 'os-registro' | 'os-cadastros' | 'frota' | 'estoque' | 'operador' | 'tv' | 'servicos' | 'servicos-talhao' | 'pecuaria' | 'novo-mapa' | 'divisa' | 'ocorrencias' | null>(() => (LINK_TV ? 'tv' : null));
  const logo = useLogo(user);
  /** Quem trabalha no campo: a tela dele é clara, a menos que ele escureça. */
  const worker = user?.funcao === 'OPERADOR' || user?.funcao === 'TECNICO';
  /** Safra que está à direita, ao comparar duas. */
  const [versus, setVersus] = useState<string | null>(null);
  const [points, setPoints] = useState<Position[]>([]);
  const [here, setHere] = useState<Position | null>(null);
  const [goal, setGoal] = useState<string | null>(null);

  // no celular o mapa ocupa a tela toda e as informações abrem pelo botão "i"
  const narrow = useSyncExternalStore((on) => { const q = matchMedia(COMPACT); q.addEventListener('change', on); return () => q.removeEventListener('change', on); }, () => matchMedia(COMPACT).matches);
  /** Celular de quem entrou: mapa no meio, folha e menu embaixo. No computador, só o operador usa assim. */
  const handy = worker || (narrow && !!user), [sun, setSun] = useSun(handy), /** Aviso de que é melhor no computador. */ [desk, setDesk] = useState<{ label: string; run: () => void } | null>(null);
  const [release, setRelease] = useState<Release | null>(null);
  const [sheet, setSheet] = useState(false);
  /** No computador, painel da direita recolhido para o mapa ocupar a tela. Um talhão selecionado o abre. */
  const [folded, setFolded] = useState(() => read(FOLDED) === true);
  const [finding, setFinding] = useState(false);
  const farm = data.farms.find((f) => f.id === data.farmId)!;
  /** Plugin Pecuária. Sem ele, os currais que já existem ficam guardados e não aparecem. */
  const withHerd = !!user && hasPlugin(user, 'pecuaria'), isPen = farm.tipo === 'curral' && withHerd;
  const farms = useMemo(() => data.farms.filter((f) => farmAlive(f) && (withHerd || f.tipo !== 'curral')), [data.farms, withHerd]), fieldFarms = farms.filter((f) => f.tipo !== 'curral'), pens = farms.filter((f) => f.tipo === 'curral'), shownData = useMemo(() => ({ ...data, farms, fields: data.fields.filter(alive) }), [data, farms]);
  useEffect(() => { if (((farm.tipo === 'curral' && !withHerd) || !farmAlive(farm)) && fieldFarms[0]) store.view({ farmId: fieldFarms[0].id }); }, [farm.tipo, farm.arquivada, withHerd, fieldFarms[0]?.id]);
  const box = useOutbox(user), herd = useHerd(user, box.items), sector = useSector(user, herd.denied || (user?.papel === 'TECNICO' && !herd.on)), inHerd = sector.now === 'pecuaria', /** Mapa do curral aberto, ou os serviços desta pessoa, por cima do início da Pecuária. */ [herdView, setHerdView] = useState<'inicio' | 'mapa' | 'servicos'>('inicio'), [asking, setAsking] = useState(false), [cow, setCow] = useState<string>(), [herdPen, setHerdPen] = useState<string>();
  const [herdTab, setHerdTab] = useState<HerdTab>('animais'), [herdGoal, setHerdGoal] = useState<string>(), openHerd = (tab: HerdTab, goal?: string, one?: string, pen?: string) => { setHerdTab(tab); setHerdGoal(goal); setCow(one); setHerdPen(pen); setPanel('pecuaria'); };
  const herdAreas = useMemo(() => [...data.places, ...(data.spots ?? []).map(spotPlace)], [data.places, data.spots]), checks = useChecks(inHerd && herd.money);
  /** Um setor por vez: o mapa aberto é sempre do setor aberto. */
  const goSector = (to: Sector) => { setPanel(null); setSheet(false); setSelectedId(null); setTool('pan'); setHerdView('inicio'); sector.go(to); if (to === 'lavoura' && farm.tipo === 'curral' && fieldFarms[0]) store.view({ farmId: fieldFarms[0].id }); };
  /** Na Lavoura, o tonel lançado sem sinal que não combinou também precisa ser dito. */
  useEffect(() => { if (inHerd) return; const f = (e: Event) => { const d = (e as CustomEvent<{ how: string; what: string; text: string }>).detail; setToast({ text: d.how === 'conferir' ? `${d.what}: não combinou e ficou para o Escritório conferir.` : d.text }); }; addEventListener('syncronag:curral-aviso', f); return () => removeEventListener('syncronag:curral-aviso', f); }, [inHerd]);
  const penMap = (id: string) => { setPanel(null); setHerdView('mapa'); if (data.farmId !== id) openFarm(id); };
  useEffect(() => { if (withHerd && !inHerd && farm.tipo === 'curral' && fieldFarms[0]) store.view({ farmId: fieldFarms[0].id }); if (inHerd && herdView === 'mapa' && farm.tipo !== 'curral') pens[0] ? store.view({ farmId: pens[0].id }) : setHerdView('inicio'); }, [inHerd, herdView, farm.id, withHerd, pens.length]);
  /** Giro: de onde os animais saem. */
  const [turning, setTurning] = useState<{ pen: string; from?: string | null; who?: Animal } | null>(null), [walk, setWalk] = useState<Walk | null>(null);
  useEffect(() => {
    const t = herd.turn, area = (id: string | null) => data.places.find((p) => p.id === id)?.geometry;
    if (!t || t.curral !== data.farmId) return;
    const from = area(t.de), to = area(t.para);
    if (from?.type === 'Polygon' && to?.type === 'Polygon') setWalk({ id: t.id, from, to, n: t.quantidade });
  }, [herd.turn, data.farmId]);
  useEffect(() => setWalk(null), [data.farmId]);
  // placa escaneada: abre a ficha do animal, no curral em que ele está
  useEffect(() => {
    if (!TAG || !user) return;
    const done = (text?: string) => { TAG = null; window.history.replaceState(null, '', location.pathname); if (text) setToast({ text }); }, id = unpackId(TAG);
    if (!id) return done('Este código não é de um animal.');
    if (!herd.able) return done('Este código é de um animal, e a Pecuária não está liberada para você.');
    if (!herd.ready) { if (herd.denied) done('Você não está liberado na Pecuária. Peça ao Escritório.'); return; }
    const a = herd.animals.find((x) => x.id === id);
    if (!a) return done('Este animal já teve baixa, ou não é desta empresa.');
    done();
    sector.go('pecuaria'); setHerdView('inicio');
    openHerd('animais', id);
  }, [user?.id, herd.able, herd.ready, herd.denied, herd.animals]);
  /** Todos os talhões da fazenda, inclusive os desativados na safra aberta. */
  const everyField = useMemo(() => data.fields.filter((f) => f.farmId === data.farmId && alive(f)).sort(byNumber), [data.fields, data.farmId]);
  /** Fora do mapa, com o histórico guardado. */
  const archived = useMemo(() => data.fields.filter((f) => f.farmId === data.farmId && !alive(f)).sort(byNumber), [data.fields, data.farmId]);
  const fields = useMemo(() => everyField.filter((f) => isHere(data, f.id, data.seasonId)), [everyField, data.plantings, data.seasons, data.seasonId]);
  const away = useMemo(() => everyField.filter((f) => !fields.includes(f)), [everyField, fields]);
  const route = farm.route ?? NO_ROUTE, widths = useMemo(() => route.map((l) => widthOf(farm, l)), [farm]), thins = useMemo(() => route.map((l) => thinOf(farm, l)), [farm]);
  /** Linha do trajeto aberta para mudar a largura. */
  const [road, setRoad] = useState<number | null>(null), roadLine = road === null ? undefined : route[road];
  useEffect(() => setRoad(null), [data.farmId, tool, route.length]);
  /** O desenho em andamento tem o que desfazer e refazer. */
  const [trail, setTrail] = useState([false, false]), onTrail = useCallback((a: boolean, b: boolean) => setTrail((t) => (t[0] === a && t[1] === b ? t : [a, b])), []);
  const [stepList, setStepList] = useState(false), [review, setReview] = useState<{ same: Match[]; fresh: Imported[]; go: (c: Choice[]) => void } | null>(null), [notSame, setNotSame] = useState<string[]>([]);
  /** Talhão com as linhas abertas para desenhar, e por qual a ferramenta abre. */
  const [rowing, setRowing] = useState<string | null>(null), [rowsAt, setRowsAt] = useState<string | null>(null);
  /** Há um desenho em andamento: nada na tela pode descartá-lo sem querer. */
  const busy = (tool !== 'pan' && tool !== 'erase' && points.length > 0) || (tool === 'rows' && !!rowing);
  const selected = fields.find((f) => f.id === selectedId) ?? null;
  const withPlaces = hasPlugin(user, 'locais');
  /** Sem o plugin o trajeto que já existe continua no mapa; o que sai são as ferramentas. */
  const withRoutes = hasPlugin(user, 'trajeto');
  const places = useMemo(() => (withPlaces || isPen ? data.places.filter((p) => p.farmId === data.farmId).sort((a, b) => placeTitle(a).localeCompare(placeTitle(b), 'pt-BR', { numeric: true })) : NO_PLACES), [data.places, data.farmId, withPlaces, isPen]);
  const mapPlaces = useMemo(() => (isPen ? withHeads(herd, data.farmId, places) : places), [isPen, herd, places, data.farmId]);
  const place = places.find((p) => p.id === selectedId) ?? null;
  const seenPlaces = useMemo(() => (showPlaces && showEdge ? mapPlaces : mapPlaces.filter((p) => (isEdge(p) ? showEdge : showPlaces))), [mapPlaces, showPlaces, showEdge]);
  // abriu pela lista algo que estava escondido: volta a aparecer
  useEffect(() => { if (place) (isEdge(place) ? setShowEdge : setShowPlaces)(true); }, [place?.id]);
  const plantingOf = (f: Field, seasonId = data.seasonId) => plantingAt(data, f.id, seasonId);
  const cropOf = (f: Field, seasonId = data.seasonId) => data.crops.find((c) => c.id === plantingOf(f, seasonId).cropId);
  const itemsOf = (seasonId: string): MapField[] => (seasonId === data.seasonId ? fields : everyField.filter((f) => isHere(data, f.id, seasonId))).map((field) => {
    const crop = cropOf(field, seasonId);
    return {
      field,
      color: crop?.color ?? NO_CROP_COLOR,
      dim: !!only && (crop?.id ?? NO_CROP) !== only,
      title: `Talhão ${field.number}${field.name ? ` (${field.name})` : ''} · ${crop?.name ?? 'Sem cultura'} · ${formatHa(hectares(field.geometry))}`,
    };
  });

  /** Linhas de plantio de cada talhão perene. A pintura pergunta a este livro em que rua o trator está. */
  const book = useMemo(() => { const b = rowBook(data); setBook(b); return b; }, [data.rows, data.fields, data.farms]), bookStamp = book.map((b) => b.set.id + b.stamp).join();
  const perennials = useMemo(() => fields.flatMap((field) => { const p = plantingOf(field), crop = data.crops.find((c) => c.id === p.cropId); return crop && inRows(crop) ? [{ field, crop, variety: p.variety, set: data.rows?.find((r) => r.id === field.id) }] : []; }), [fields, data.plantings, data.crops, data.seasons, data.seasonId, data.rows]);
  const farmRows = useMemo(() => book.filter((b) => fields.some((f) => f.id === b.set.id)), [book, fields]), rowLines = useMemo(() => rowFeatures(farmRows.filter((b) => b.set.id !== rowing)), [farmRows, rowing]);
  const plainItems = useMemo(() => itemsOf(data.seasonId), [fields, data.plantings, data.crops, data.seasons, data.seasonId, only]);
  const services = useServices(user, bookStamp), [seedlings, reloadSeedlings] = useSeedlings(!!user && perennials.length > 0);
  /** Conferindo as ruas de um serviço: o painel do lado e o que ele pinta. */
  const [streets, setStreets] = useState<Service | null>(null), [streetShape, setStreetShape] = useState<Feature[] | null>(null);
  const work = useWorking(user, services, (text) => setToast({ text }));
  /** Antes de cada início, o que pode fazer o celular parar de gravar. */
  const gate = useFieldReady();
  const working = work.view;
  /** Serviço aberto do histórico: o mapa mostra só o que foi feito nele. */
  const [past, setPast] = useState<{ service: Service; shape: Feature } | null>(null);
  useClosedLoad(user, services.list.filter((s) => s.status === 'feito' || s.terminou_em).length + '');
  const shut = useClosed();
  const [touring, setTouring] = useState<boolean | null>(null);
  const openItems = useMemo(() => (past ? plainItems.map((i) => (i.field.id === past.service.campo ? { ...i, color: '#e6dfd2', dim: false } : { ...i, dim: true })) : tool === 'rows' ? plainItems.map((i) => (perennials.some((p) => p.field.id === i.field.id) ? { ...i, dim: !!rowing && rowing !== i.field.id } : { ...i, color: '#b9b4ab', dim: true })) : plainItems), [plainItems, past, tool === 'rows', rowing, perennials]);
  /** Pulverizado há pouco: vermelho, com a hora em que abre. */
  const items = useMemo(() => (!shut.size || past || tool === 'rows' ? openItems : openItems.map((i) => { const c = shut.get(i.field.id); return c ? { ...i, shut: `Fechado até ${closedText(c.ate)}` } : i; })), [openItems, shut]);
  useEffect(() => setPast(null), [data.farmId, data.seasonId]);
  const crewDots = useMemo(() => services.crew.filter((c) => Date.now() - Date.parse(c.mudou_em) < 3e5).map((c): Feature => ({ type: 'Feature', properties: { id: c.por, name: c.nome.split(' ')[0], icon: `machine-${services.list.find((s) => s.id === c.servico)?.tipo ?? 'preparo'}` }, geometry: { type: 'Point', coordinates: [c.lng, c.lat] } })), [services.crew, services.list]);
  const feed = useFeed(user, watching), tanks = useTanks(user, box.items);
  const nameOf = (seasonId: string) => data.seasons.find((x) => x.id === seasonId)?.name ?? '';
  const other = versus && versus !== data.seasonId && nameOf(versus) ? versus : null;
  const compare = useMemo(() => (other ? { items: itemsOf(other), left: nameOf(data.seasonId), right: nameOf(other) } : null), [other, everyField, fields, data.plantings, data.crops, data.seasons, data.seasonId, only]);
  function startCompare() {
    const at = data.seasons.findIndex((x) => x.id === data.seasonId);
    setSelectedId(null);
    setSheet(false);
    setVersus((data.seasons[at + 1] ?? data.seasons[at - 1])?.id ?? null);
  }

  const rowCrops = new Set(farmRows.map((b) => plantingAt(data, b.set.id, data.seasonId).cropId));
  const legend = useMemo(() => {
    const sum = new Map<string, { ha: number; n: number }>();
    for (const f of fields) {
      const id = cropOf(f)?.id ?? NO_CROP;
      const s = sum.get(id) ?? { ha: 0, n: 0 };
      sum.set(id, { ha: s.ha + hectares(f.geometry), n: s.n + 1 });
    }
    return [...data.crops, { id: NO_CROP, name: 'Sem cultura', color: NO_CROP_COLOR, unit: '' }]
      .map((c) => ({ ...c, ha: 0, n: 0, ...sum.get(c.id) }))
      .sort((a, b) => b.ha - a.ha);
  }, [fields, data.plantings, data.crops, data.seasons, data.seasonId]);
  const total = legend.reduce((s, c) => s + c.ha, 0);
  const saving = useMemo(() => ({ sync: store.sync, dirty: store.dirty, on: !!user }), [store.sync, store.dirty, !!user]);
  /** Culturas sem área ficam recolhidas: empurravam para baixo o satélite, o trajeto e a divisa. */
  const [allCrops, setAllCrops] = useState(false), /** Criadas agora: ficam à vista mesmo sem área. */ [newCrops, setNewCrops] = useState<string[]>([]), idleCrops = legend.filter((c) => !c.n && c.id !== NO_CROP && !newCrops.includes(c.id)).length;

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  // o talhão em edição pode sumir ao desfazer ou trocar de fazenda
  useEffect(() => { if ((tool === 'edit' && !selected && !place) || (tool === 'split' && !selected) || (tool === 'place' && !place && !placing)) setTool('pan'); }, [selected, place, placing, tool]);

  // os talhões da empresa podem chegar depois de o mapa abrir
  const empty = !fields.length && !route.length && !places.length;
  const wasEmpty = useRef(empty);
  useEffect(() => {
    if (wasEmpty.current && !empty && !selectedId) map.current?.fit(fields, route, places);
    wasEmpty.current = empty;
  }, [empty, data.farmId]);

  /** Com um desenho aberto, desfaz o ponto. Fora dele, a última ação desta pessoa. */
  function undo(n = 1) {
    if (!free) return map.current?.undoPoint();
    let text = '';
    for (let i = 0; i < n; i++) { text = store.undo() || text; if (!text.startsWith('Desfeito')) break; }
    if (text) setToast({ text, redo: text.startsWith('Desfeito') });
  }
  function redo() {
    if (!free) return map.current?.redoPoint();
    const text = store.redo();
    if (text) setToast({ text });
  }
  /** Desenhando ou ajustando a rede de energia, que é linha. */
  const wiring = (tool === 'zone' && placing === POWER && !powerArea) || (tool === 'edit' && !!place && !!wireOf(place));
  const free = tool === 'pan' || tool === 'erase' || (tool === 'rows' && !rowing), canUndo = free ? store.canUndo : trail[0], canRedo = free ? store.canRedo : trail[1];

  /** Há canto marcado, ou contorno mexido, que ainda não foi salvo. */
  const undrawn = tool === 'edit' ? trail[0] : ['draw', 'route', 'split', 'zone'].includes(tool) && points.length > 1;
  useUnsaved(() => undrawn);
  function leaveTool() {
    const out = () => { setPlacing(null); setTool('pan'); };
    if (!undrawn) return out();
    setDialog({ title: 'Sair sem salvar?', text: tool === 'edit' ? 'O que você mudou no contorno ainda não foi guardado.' : 'Os pontos que você marcou ainda não foram guardados.', ok: 'Sair sem salvar', run: out, stay: tool === 'edit' ? 'Continuar ajustando' : 'Continuar desenhando' });
  }

  const keys = useRef((_: KeyboardEvent) => {});
  keys.current = (e) => {
    if (dialog || document.querySelector('dialog[open]') || (tool === 'rows' && rowing)) return;
    if (e.key === 'Escape') {
      if (menu) setMenu(false);
      else if (versus) setVersus(null);
      else if (tool !== 'pan') { if (!busy || tool === 'edit') leaveTool(); }
      else { setSelectedId(null); setRoad(null); }
      return;
    }
    if ((e.target as HTMLElement).closest('input, textarea, select')) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (viewOnly && free) return;
      if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      if (k === 'y') { e.preventDefault(); redo(); }
    } else if (e.key === 'Delete' && tool === 'pan' && !viewOnly) {
      if (selected) askRemove(selected);
      if (place) removePlace(place);
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);

  /** Só o botão da tela salva um desenho. Se algo estiver errado, ele continua aberto para corrigir. */
  function saveSketch() {
    if (tool === 'route') {
      setRoute(addPath(route, points));
      setTool('pan');
      setToast({ text: 'Trajeto salvo.', undo: true });
      return;
    }
    if (tool === 'split') return splitField(points);
    if (tool === 'place') return savePlace({ type: 'Point', coordinates: points[0].map((n) => +n.toFixed(7)) });
    if (wiring) return savePlace(foldLine(points));
    const ring = [...points, points[0]];
    const geometry = cleanPolygon({ type: 'Polygon', coordinates: tool === 'edit' && selected ? [ring, ...selected.geometry.coordinates.slice(1)] : [ring] });
    if (!geometry) return setToast({ text: 'O contorno cruza a si mesmo. Arraste os pontos para corrigir antes de salvar.' });
    if (tool === 'zone' && placing === EDGE) { setPlacing(null); setTool('pan'); return saveEdge(geometry); }
    if (tool === 'zone' || (tool === 'edit' && place)) return savePlace(geometry);
    const own = (tool === 'edit' && selected) || undefined, below = under(geometry, fields.filter((f) => f.id !== own?.id));
    if (!below.length) return keepField(geometry, own);
    const cut = trimmed(geometry, below.map((x) => x.f)), twice = below.reduce((n, x) => n + x.m2, 0) / 10000, who = below.slice(0, 3).map((x) => x.f.number).join(', ').replace(/, ([^,]*)$/, ' e $1');
    const anyway = () => keepField(geometry, own);
    setDialog({
      title: `Este desenho passa por cima do ${who}`, text: `São ${formatHa(twice)} repetidos. Salvando assim, a área da fazenda soma duas vezes.`, stay: 'Voltar ao desenho',
      ...(cut ? { ok: 'Tirar a parte repetida', run: () => keepField(cut, own), alt: { label: 'Salvar assim mesmo', run: anyway } } : { ok: 'Salvar assim mesmo', run: anyway }),
    });
  }
  /** Cabe no contrato? Se não, explica antes de salvar: o desenho continua na tela. */
  function fitsPlan(more: number): boolean {
    const top = use.usage?.itens.find((i) => i.item === 'area')?.teto, now = data.fields.filter((f) => !f.arquivado).reduce((t, f) => t + hectares(f.geometry), 0);
    if (!top || more <= 0 || now + more <= top * 1.01) return true;
    setDialog({ title: `O plano da fazenda vai até ${amount('area', top)}`, text: `Hoje são ${amount('area', now)}, e com este desenho seriam ${amount('area', now + more)}. Arquive um talhão que não usa mais, ou peça mais área ao suporte.`, stay: 'Voltar', ok: 'Falar com o suporte', run: () => { window.open(whats('Olá! Quero aumentar a área do plano da nossa fazenda.'), '_blank', 'noreferrer'); } });
    return false;
  }
  /** Guarda o contorno mudado, ou cria o talhão, e diz o que ficou. */
  function keepField(geometry: Polygon, own?: Field) {
    if (own) {
      patchField(own.id, { geometry });
      setToast({ text: `Contorno do ${own.number} salvo: ${formatHa(hectares(geometry))}.`, undo: true });
    } else {
      if (!fitsPlan(hectares(geometry))) return;
      const id = uid(), number = nextNumber(everyField);
      change((d) => ({ ...startHere({ ...d, fields: [...d.fields, { id, farmId: d.farmId, number, name: '', soil: '', geometry }] }, [id], d.seasonId) }));
      setOnly(null);
      fresh.current = id;
      setSheet(narrow);
      setSelectedId(id);
      setToast({ text: `Talhão ${number} criado: ${formatHa(hectares(geometry))}.`, undo: true });
    }
    setTool('pan');
  }

  /** Muda a posição do local aberto ou cria o que está sendo marcado. */
  function savePlace(geometry: Place['geometry']) {
    if (place) patchPlace(place.id, { geometry });
    else {
      const id = uid();
      change((d) => ({ ...d, places: [...d.places, { id, farmId: d.farmId, type: placing ?? 'outro', ...(placing === POWER && powerArea && geometry.type === 'Polygon' && { forma: 'area' as const }), name: '', phone: '', notes: '', geometry }] }));
      setShowPlaces(true);
      fresh.current = id;
      setSheet(narrow);
      setSelectedId(id);
    }
    setPlacing(null);
    setTool('pan');
  }

  /** Uma divisa por fazenda: a nova entra no lugar da que havia. */
  const edge = data.places.find((p) => p.farmId === data.farmId && isEdge(p));
  function saveEdge(geometry: Polygon) {
    change((d) => ({ ...d, places: edge ? d.places.map((p) => (p.id === edge.id ? { ...p, geometry } : p)) : [...d.places, { id: uid(), farmId: d.farmId, type: EDGE, name: '', phone: '', notes: '', geometry }] }));
    setPanel(null);
    setShowPlaces(true);
    setToast({ text: edge ? 'Divisa trocada.' : 'Divisa no mapa. Para mudar, clique nela ou abra o menu Talhões e áreas.', undo: true });
    map.current?.fit(fields, route, [{ id: '', farmId: '', type: EDGE, name: '', phone: '', notes: '', geometry }]);
  }

  function patchPlace(id: string, patch: Partial<Place>, tag?: string) {
    change((d) => ({ ...d, places: d.places.map((p) => (p.id === id ? { ...p, ...patch } : p)) }), tag);
  }

  function removePlace(p: Place) {
    change((d) => ({ ...d, places: d.places.filter((x) => x.id !== p.id) }));
    setSelectedId(null);
    setToast({ text: `${placeTitle(p)}: excluído do mapa.`, undo: true });
  }

  function setRoute(next: Path[]) {
    setFarmRoute(data.farmId, next);
  }

  function splitField(line: Position[]) {
    if (!selected) return;
    const parts = splitPolygon(selected.geometry, { type: 'LineString', coordinates: line });
    if (parts.length < 2) return setToast({ text: 'A linha não cruza o talhão. Marque de um lado ao outro.' });
    setTool('pan');
    const base = selected;
    const made = parts.map((geometry, i): Field => ({ ...base, id: uid(), number: base.number + String.fromCharCode(65 + i), geometry }));
    const keep = hasPast(pastOf(base.id));
    change((d) => {
      const out = splitHere(d, base, made);
      if (!keep || out.fields.some((f) => f.id === base.id)) return out;
      // já teve ordem ou serviço: o talhão inteiro fica no arquivo, com as culturas dele
      return setArchived({ ...out, fields: [...out.fields, base], plantings: { ...Object.fromEntries(Object.entries(d.plantings).filter(([k]) => k.startsWith(`${base.id}|`))), ...out.plantings } }, base.id, true);
    });
    setSelectedId(made[0].id);
    setToast({ text: `Talhão ${base.number} dividido em ${made.length}.`, undo: true });
  }

  function patchField(id: string, patch: Partial<Field>, tag?: string) {
    change((d) => ({ ...d, fields: d.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)) }), tag);
  }

  function patchPlanting(id: string, patch: Partial<Planting>, tag?: string) {
    change((d) => patched(d, id, patch), tag);
  }

  /** O que já foi feito no talhão, em todas as safras. */
  const pastOf = (id: string): FieldPast => ({ orders: orders.list.filter((o) => o.campo === id).length, works: services.list.filter((x) => x.campo === id && !x.local && x.inicio_em && !x.bracal).length, soil: new Set(soil.rows.filter((r) => r.campo === id).map((r) => r.data)).size, planted: plantedIn(data, id) });
  const pastText = (p: FieldPast) => [p.orders && `${p.orders} ${p.orders === 1 ? 'ordem de serviço' : 'ordens de serviço'}`, p.works && `${p.works} ${p.works === 1 ? 'mapa pintado' : 'mapas pintados'}`, p.soil && `${p.soil} ${p.soil === 1 ? 'análise de solo' : 'análises de solo'}`, p.planted && 'as culturas de cada safra'].filter((x): x is string => !!x);
  /** Com qualquer histórico, o talhão é arquivado. Só o desenho feito por engano, sem nada, é excluído. */
  function askRemove(f: Field) {
    const name = season.name, inSeason = /^safr/i.test(name) ? name : `safra ${name}`, kept = pastText(pastOf(f.id));
    const alt = { label: 'Tirar só desta safra', run: () => { change((d) => setPresent(d, f.id, d.seasonId, false)); setSelectedId(null); setToast({ text: `Talhão ${f.number} saiu da ${inSeason}. Nas outras continua igual.`, undo: true }); } };
    if (kept.length) return setDialog({
      title: `Arquivar o talhão ${f.number}?`, ok: 'Arquivar', alt,
      text: <>O desenho sai do mapa. Isto continua guardado:<span className="kept">{kept.map((k) => <b key={k}>{k[0].toUpperCase() + k.slice(1)}</b>)}</span>Ele fica em Arquivados, no menu Talhões e áreas. Dá para abrir a pasta e trazer de volta quando quiser.</>,
      run: () => { change((d) => setArchived(d, f.id, true)); setSelectedId(null); setToast({ text: `Talhão ${f.number} arquivado. O histórico continua guardado.`, undo: true }); },
    });
    setDialog({ title: `Excluir o talhão ${f.number}?`, text: 'Ele nunca teve ordem, serviço, análise nem plantio registrado. O desenho sai de todas as safras.', ok: 'Excluir', alt, run: () => removeField(f) });
  }
  function removeField(f: Field) {
    change((d) => ({ ...d, fields: d.fields.filter((x) => x.id !== f.id), plantings: Object.fromEntries(Object.entries(d.plantings).filter(([k]) => !k.startsWith(f.id + '|'))) }));
    setSelectedId(null);
    setToast({ text: `Talhão ${f.number} excluído.`, undo: true });
  }
  function bringBack(f: Field) {
    change((d) => setPresent(setArchived(d, f.id, false), f.id, d.seasonId, true));
    setToast({ text: `Talhão ${f.number} voltou para o mapa, com o histórico dele.`, undo: true });
    setTimeout(() => map.current?.fit([f]), 80);
  }

  function openFarm(id: string, d: Data = data) {
    store.view({ farmId: id });
    setSelectedId(null);
    setOnly(null);
    setTool('pan');
    setGoal(null);
    if (id === data.farmId) map.current?.fit(d.fields.filter((f) => f.farmId === id), d.farms.find((f) => f.id === id)?.route, (d.places ?? []).filter((p) => p.farmId === id));
    // outra fazenda ou curral: o mapa vai até lá
    else { const f = d.fields.filter((x) => x.farmId === id), r = d.farms.find((x) => x.id === id)?.route, p = (d.places ?? []).filter((x) => x.farmId === id); if (f.length || r?.length || p.length) setTimeout(() => map.current?.fit(f, r, p), 60); }
  }

  // navegação pelo trajeto, a partir da bolinha azul
  const target = useMemo(() => {
    const f = fields.find((x) => x.id === goal), p = places.find((x) => x.id === goal);
    if (f) return { name: `Talhão ${f.number}`, ring: f.geometry.coordinates[0] };
    if (!p) return null;
    const [x, y] = placeCenter(p), e = 0.00005; // um ponto vira um quadradinho de uns 10 m
    return { name: placeTitle(p), ring: p.geometry.type === 'Polygon' ? p.geometry.coordinates[0] : [[x - e, y - e], [x + e, y - e], [x + e, y + e], [x - e, y + e], [x - e, y - e]] };
  }, [fields, places, goal]);
  const guide = useMemo(() => (here && target && route.length ? guideTo(route, here, target.ring) : null), [here, target, route]);
  const offRoute = here && route.length ? nearest(route, here)!.dist : null;
  function navigateTo(id: string) {
    setGoal(id);
    setSelectedId(null);
    setSheet(false);
    map.current?.locate();
  }
  // a tela não apaga durante a navegação
  useEffect(() => {
    if (!goal) return;
    let lock: WakeLockSentinel | undefined, on = true;
    const ask = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => { if (on) lock = l; else l.release(); }, () => {}); };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => { on = false; document.removeEventListener('visibilitychange', ask); lock?.release(); };
  }, [goal]);

  // gravar andando: plugin do aplicativo, e só para quem edita os mapas
  const { rec, start: startRec, clear: clearRec } = useRecorder(isApp && user && canEdit(user) ? user.id : undefined, (text) => setToast({ text }));
  function record() {
    setGoal(null);
    setSelectedId(null);
    setSheet(false);
    map.current?.locate();
    startRec(rec?.farmId ?? data.farmId);
  }

  /** Junta percursos ao trajeto da fazenda. Se não encostarem, pergunta antes de ligar em linha reta. */
  function joinTracks(base: Path[], tracks: Path[], finish: (next: Path[]) => void, keep: string) {
    const m = mergeTracks(base, tracks);
    if (!m.gap) return finish(m.route);
    setDialog({
      title: 'O caminho não encosta no trajeto', text: `Faltam ${formatMeters(m.gap)} para chegar à linha vermelha. A fazenda tem um trajeto só, então as partes precisam estar ligadas. ${keep}`,
      ok: 'Ligar em linha reta', run: () => finish(mergeTracks(base, tracks, true).route),
    });
  }
  const setFarmRoute = (farmId: string, next: Path[]) => change((d) => ({ ...d, farms: d.farms.map((f) => (f.id === farmId ? withRoute(f, next) : f)) }));

  function saveRecording() {
    if (!rec) return;
    const base = data.farms.find((f) => f.id === rec.farmId)?.route ?? [];
    joinTracks(base, [rec.points], (next) => {
      const more = routeLength(next) - routeLength(base);
      if (more < 5) { clearRec(); return setToast({ text: 'Este caminho já estava no trajeto. Nada mudou.' }); }
      setFarmRoute(rec.farmId, next);
      clearRec();
      setToast({ text: `Trajeto salvo, com mais ${formatMeters(more)}.`, undo: true });
    }, 'Para ligar pelo caminho certo, cancele e continue andando até a linha.');
  }
  const dropRecording = () => {
    if (!rec || pathLength(rec.points) < 20) return clearRec();
    setDialog({ title: 'Descartar a gravação?', text: `Os ${formatMeters(pathLength(rec.points))} gravados serão perdidos.`, ok: 'Descartar', run: clearRec });
  };

  /** No desktop, sugere gravar em campo antes de desenhar à mão. */
  function startRoute() {
    const draw = () => { setSelectedId(null); setTool('route'); };
    if (read(ROUTE_TIP)) return draw();
    setDialog({
      title: 'O caminho fica melhor gravado andando',
      text: 'Para navegar com precisão depois, percorra o caminho de verdade. No aplicativo Android, abra as ferramentas do mapa e toque em Gravar trajeto andando. Ou grave com um GPS tipo Garmin e importe o arquivo GPX. Desenhado à mão, ele pode ficar alguns metros fora do lugar.',
      ok: 'Importar do GPS', run: () => file.current?.click(), alt: { label: 'Desenhar mesmo assim', run: draw }, mute: ROUTE_TIP,
    });
  }

  const newFarm = () => (withHerd ? setPanel('novo-mapa') : askFarm());
  function createPen(name: string) {
    const id = uid();
    change((d) => ({ ...d, farms: [...d.farms, { id, name, tipo: 'curral' }], farmId: id }));
    setSelectedId(null); setOnly(null); setVersus(null); setTool('pan');
    setToast({ text: inHerd ? `${name} criado. Já dá para cadastrar os animais.` : 'Curral criado. Ele fica na Pecuária.' });
  }
  const askFarm = () => setDialog({
    title: 'Nova fazenda', label: 'Nome da fazenda', ok: 'Criar fazenda', bad: (v) => (data.farms.some((x) => bare(x.name) === bare(v)) ? 'Já existe uma propriedade com este nome.' : ''),
    run: createFarm,
  });
  function createFarm(name: string) {
    const id = uid();
    change((d) => ({ ...d, farms: [...d.farms, { id, name }], farmId: id }));
    setSelectedId(null);
    setOnly(null);
    setToast({ text: 'Vá até a fazenda no mapa e desenhe o primeiro talhão. Na lupa, dá para colar as coordenadas.' });
  }
  const deleteFarm = (id: string) => {
    const gone = data.farms.find((f) => f.id === id)!, pen = gone.tipo === 'curral', inside = pen ? countHeads(id, herd.animals, herd.lots).total : 0;
    if (pen && (!herd.ready || inside)) return setToast({ text: inside ? `${gone.name} tem ${heads(inside)}. Mude de curral ou dê baixa antes de excluir.` : 'Ainda estou carregando os animais. Tente de novo em alguns segundos.' });
    if (!pen && id === (user?.principal ?? mainFarm(data))) return setToast({ text: `${gone.name} é a fazenda principal da empresa e não pode ser excluída.` });
    const own = data.fields.filter((f) => f.farmId === id), ids = new Set(own.map((f) => f.id)), used = own.filter((f) => hasPast(pastOf(f.id))).length;
    if (used) return setDialog({
      title: `Arquivar ${gone.name}?`, text: `${used === 1 ? 'Um talhão dela já tem' : `${used} talhões dela já têm`} histórico, e histórico não se apaga. A fazenda sai do mapa e das listas, com tudo guardado. Para trazer de volta, abra Propriedades.`, ok: 'Arquivar fazenda',
      run: () => { change((d) => setFarmArchived(d, id, true)); if (id === data.farmId) openFarm(farms.find((f) => f.id !== id && f.tipo !== 'curral')!.id); setToast({ text: `${gone.name} arquivada.`, undo: true }); },
    });
    setDialog({
      title: `Excluir ${gone.name}?`, text: pen ? 'O desenho das áreas e dos pontos dele será excluído. O histórico dos animais que passaram por ele deixa de aparecer.' : `${!ids.size ? 'O' : ids.size === 1 ? 'O talhão dela, o' : `Os ${ids.size} talhões dela, o`} trajeto, os locais e o histórico de safras serão excluídos.`, ok: pen ? 'Excluir curral' : 'Excluir fazenda',
      run: () => {
        const rest = data.farms.filter((f) => f.id !== id);
        const next = id === data.farmId ? (rest.find((f) => f.tipo !== 'curral') ?? rest[0]).id : data.farmId;
        change((d) => ({
          ...d, farms: rest, farmId: next, fields: d.fields.filter((f) => !ids.has(f.id)), places: d.places.filter((p) => p.farmId !== id),
          plantings: Object.fromEntries(Object.entries(d.plantings).filter(([k]) => !ids.has(k.split('|')[0]))),
        }));
        if (next !== data.farmId) openFarm(next);
        setToast({ text: pen ? 'Curral excluído.' : 'Fazenda excluída.', undo: true });
      },
    });
  };
  const { recent, old: oldSeasons } = splitSeasons(data.seasons);
  const newSeason = () => setDialog({
    title: 'Nova safra', label: 'Nome da safra', ok: 'Criar safra', bad: (v) => (data.seasons.some((x) => bare(x.name) === bare(v)) ? 'Já existe uma safra com este nome.' : ''),
    run: (name) => {
      const id = uid();
      change((d) => ({ ...d, seasons: [...d.seasons, { id, name }], seasonId: id }));
      setToast({ text: `${name} criada e aberta.${canBackup ? ' Aproveite e guarde uma cópia da safra que acabou, em Arquivo.' : ''}`, undo: true });
    },
  });
  const newCrop = () => setDialog({
    title: 'Nova cultura', label: 'Nome da cultura', ok: 'Criar cultura', bad: (v) => (data.crops.some((x) => bare(x.name) === bare(v)) ? 'Esta cultura já existe.' : ''),
    run: (name) => {
      const id = uid();
      change((d) => ({ ...d, crops: [...d.crops, { id, name, color: freeColor(d.crops), unit: 'sc/ha' }] }));
      setNewCrops((l) => [...l, id]);
      setToast({ text: `${name} criada. Agora escolha em qual talhão ela vai.`, undo: true });
    },
  });

  const earth = () => toKml(data, fields, (f) => cropOf(f)?.color ?? NO_CROP_COLOR, (f) => cropOf(f)?.name ?? 'Sem cultura', places.map((p) => ({ name: placeTitle(p), type: placeType(p.type).name, color: placeType(p.type).color, geometry: p.geometry })));
  function download(name: string, type: string, text: string) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMenu(false);
  }

  async function importFile(f: File) {
    setMenu(false);
    try {
      const { found, lines, json } = await readMapFile(f);
      if (isData(json)) {
        const lost = data.fields.filter((x) => hasPast(pastOf(x.id)) && !json.fields.some((y) => y.id === x.id)).length;
        return setDialog({
          title: 'Restaurar backup?', text: `As fazendas e os talhões atuais serão substituídos pelos do arquivo.${lost ? ` ${lost === 1 ? 'Um talhão com histórico não está' : `${lost} talhões com histórico não estão`} no arquivo e ${lost === 1 ? 'vai' : 'vão'} para Arquivados.` : ''}`, ok: 'Restaurar',
          // o que tem histórico e não está no arquivo não some: fica arquivado
          run: () => { change((d) => { const kept = d.fields.filter((x) => hasPast(pastOf(x.id)) && !json.fields.some((y) => y.id === x.id)); return kept.reduce((n, x) => setArchived(n, x.id, true), { ...json, fields: [...json.fields, ...kept], farms: [...json.farms, ...d.farms.filter((g) => !json.farms.some((h) => h.id === g.id) && kept.some((x) => x.farmId === g.id))], plantings: { ...Object.fromEntries(Object.entries(d.plantings).filter(([k]) => kept.some((x) => k.startsWith(`${x.id}|`)))), ...json.plantings } }); }); openFarm(json.farmId, json); setToast({ text: 'Backup restaurado.', undo: true }); },
        });
      }
      if (!found.length && !lines.length) return setToast({ text: 'Nenhum talhão ou trajeto encontrado no arquivo.' });
      const { same, fresh } = matchFields(found, data.fields.filter((x) => x.farmId === data.farmId));
      // talhão que já existe aqui: pergunta antes, para não ficar um em cima do outro
      if (same.length) return setReview({ same, fresh, go: (c) => { setReview(null); bring(fresh, lines, same, c); } });
      bring(fresh, lines, [], []);
    } catch {
      setToast({ text: 'Não consegui ler o arquivo. Use KML, KMZ, GPX, GeoJSON ou um backup deste app.' });
    }
  }
  /** Põe no mapa o que veio do arquivo: o que é novo, e o desenho novo do que já existia. */
  function bring(fresh: Imported[], lines: Path[], same: Match[], choice: Choice[]) {
    const own = data.farmId, redo = same.filter((_, i) => choice[i] === 'contorno'), add = [...fresh, ...same.filter((_, i) => choice[i] === 'novo').map((m) => m.item)];
    let n = Number(nextNumber(everyField));
    const taken = new Set(data.fields.filter((x) => x.farmId === own).map((x) => x.number));
    const made = add.map((x): Field => { const short = x.name && x.name.length <= 8 && !taken.has(x.name); return { id: uid(), farmId: own, ...(short ? { number: x.name, name: '' } : { number: String(n++), name: x.name }), soil: '', geometry: x.geometry }; });
    if (!fitsPlan(made.reduce((t, f) => t + hectares(f.geometry), 0))) return;
    const apply = (imported: Path[] | null) => {
      if (!made.length && !redo.length && !imported) return setToast({ text: 'Nada mudou no mapa.' });
      change((d) => {
        const moved = { ...d, fields: [...d.fields.map((x) => { const m = redo.find((y) => y.old.id === x.id); if (!m) return x; const { arquivado: _, ...rest } = x; return { ...rest, geometry: m.item.geometry }; }), ...made] };
        const back = redo.filter((m) => m.old.arquivado).reduce((x, m) => setPresent(x, m.old.id, d.seasonId, true), startHere(moved, made.map((x) => x.id), d.seasonId));
        return { ...back, farms: imported ? d.farms.map((x) => (x.id === own ? withRoute(x, imported) : x)) : d.farms };
      });
      map.current?.fit([...made, ...redo.map((m) => ({ ...m.old, geometry: m.item.geometry }))], imported ?? []);
      const parts = [made.length && `${made.length} ${made.length === 1 ? 'talhão novo' : 'talhões novos'}`, redo.length && `${redo.length} ${redo.length === 1 ? 'contorno atualizado' : 'contornos atualizados'}`, imported && `trajeto de ${formatMeters(routeLength(imported))}`].filter(Boolean);
      setToast({ text: `Importado: ${parts.join(' e ')}.`, undo: true });
    };
    if (lines.length && !withRoutes) {
      if (!made.length && !redo.length) return setToast({ text: 'O arquivo tem um trajeto. Para importar, a empresa precisa das Rotas: fale com o suporte.' });
      return apply(null);
    }
    if (!lines.length) return apply(null);
    const join = (base: Path[]) => joinTracks(base, lines, apply, 'Você também pode cancelar e importar um percurso que chegue até ela.');
    if (!route.length) return join([]);
    setDialog({
      title: 'Juntar ao trajeto?', text: `A fazenda já tem um trajeto de ${formatMeters(routeLength(route))}. O caminho do arquivo pode ser ligado a ele ou ficar no lugar dele.`,
      ok: 'Juntar ao trajeto', run: () => join(route), alt: { label: 'Substituir', run: () => join([]) },
    });
  }

  /** Resultado da busca: abre a fazenda, se for outra, e mostra o talhão. Desenhando, só leva o mapa até lá. */
  function openHit(h: Hit) {
    if (h.kind === 'farm') return h.farm.id === data.farmId ? map.current?.fit(fields, route, places) : openFarm(h.farm.id);
    if (h.farm.id !== data.farmId) openFarm(h.farm.id);
    if (tool === 'pan') { setOnly(null); setSheet(false); setSelectedId(h.field.id); }
    setTimeout(() => map.current?.fit([h.field]), operator ? 280 : 80);
  }

  const signOut = () => setDialog({
    title: 'Sair da conta?', text: (box.items.length ? `Atenção: ${box.items.length === 1 ? 'há 1 lançamento' : `há ${box.items.length} lançamentos`} que ainda não ${box.items.length === 1 ? 'foi enviado' : 'foram enviados'}. Fica guardado neste celular até você entrar de novo. ` : '') + (user?.venceEm ? `${notes.drafts.length ? `Atenção: ${notes.waiting ? 'há anotação que ainda não foi enviada' : 'há anotação começada'}. Saindo agora, ela é apagada deste celular. ` : ''}Para voltar, use o mesmo número. Ele vale até ${until(user.venceEm)}.` : `${user && unsentMeters(user.id) ? `Ainda faltam enviar ${formatMeters(unsentMeters(user.id))} de pintura. Ela fica guardada neste celular e segue sozinha quando houver internet, mesmo com você fora da conta. ` : ''}Os mapas continuam salvos na empresa. Para voltar, você vai precisar da empresa, do usuário e da senha.`), ok: 'Sair',
    run: async () => {
      try {
        if (!(await store.syncNow()) && !store.reader) return setToast({ text: 'Ainda há alterações não enviadas. Conecte-se à internet antes de sair.' });
        await onSignOut();
      } catch {
        setToast({ text: truth('Não consegui sair. Verifique a internet e tente de novo.') });
      }
    },
  });
  const adm = user?.papel === 'ADM', canBackup = !!cloud && !isApp && (adm || user?.papel === 'EDITOR'), use = useUsage(user);
  /** Faz: desenha, programa, envia laudo, liga a TV. */
  const edits = !!user && canEdit(user);
  /** Só vê e navega: sem menu, sem notificações e sem exportar. */
  const visitor = user?.funcao === 'VISITANTE', notes = useNotes(user);
  /** Satélite é de quem mapeia: visitante, operador e técnico navegam no fundo branco, sem baixar imagem. */
  const plain = user?.papel === 'TECNICO' || watching;
  const soil = useSoil(user);
  // análises e ordens são da safra em que foram feitas: a safra nova começa limpa
  const soilRows = useMemo(() => soil.rows.filter((r) => seasonOf(data, r) === data.seasonId), [soil.rows, data.seasons, data.seasonId]);
  const [soilField, setSoilField] = useState<string>();
  const orders = useOrders(user);
  /** Talhão da colheita que acabou de ser fechada. */
  /** Ordem que está sendo fechada. */
  const [closing, setClosing] = useState<Order | null>(null);
  /** De onde a tela de Perdas foi aberta. */
  const [lossFrom, setLossFrom] = useState<'toneis' | null>(null);
  /** O relatório aberto, em cima de qualquer tela. */
  const [reporting, setReporting] = useState<Service | null>(null);
  /** Só troca com tudo enviado, e sem serviço andando: nada se perde no caminho. */
  const swap = onAct && (async (field: boolean) => {
    if (work.view) return setToast({ text: 'Pare o serviço antes de voltar.' });
    if (field && !(await store.syncNow()) && store.dirty) return setToast({ text: 'Ainda há alterações não enviadas. Espere sincronizar e tente de novo.' });
    onAct(field);
  });
  const occ = useOccurrences(user);
  const [ended, setEnded] = useState<{ title: string; text: string; ordem: string } | null>(null);
  const [printing, setPrinting] = useState<{ o: Order; w?: Service } | null>(null);
  const linked = useMemo<Services>(() => ({ ...services, orderOf: (s) => (s.ordem ? orders.list.find((o) => o.id === s.ordem) : undefined), print: (o, x) => { const w = x ?? services.list.find((s) => s.ordem === o.id); if (w && !w.bracal && !w.local && w.inicio_em) setReporting(w); else setPrinting({ o, w }); }, troublesOf: (o) => { const w = services.list.find((s) => s.ordem === o.id)?.id; return occ.list.filter((x) => x.ordem === o.id || (!!w && x.servico === w)); }, closeOrder: canCare(user) ? setClosing : undefined, report: setReporting, streets: !narrow && canCare(user) ? (s) => { setSelectedId(null); setPanel(null); setStreets(s); const f = data.fields.find((x) => x.id === s.campo); if (f) setTimeout(() => map.current?.fit([f], [], [], 700, 19), 250); } : undefined }), [narrow, services, orders.list, occ.list, user]);
  const seasonOrders = useMemo(() => orders.list.filter((o) => seasonOf(data, o) === data.seasonId), [orders.list, data.seasons, data.seasonId]);
  const recorded = useMemo(() => new Set([...soil.rows, ...orders.list].map((x) => seasonOf(data, x))), [soil.rows, orders.list, data.seasons]);
  /** Vazio mostra as ordens de todos os talhões. */
  const [orderField, setOrderField] = useState<string>();
  const [forgot, setForgot] = useState(false);
  /** Pela Lista de serviços: por dia, e o operador abre a própria OS. */
  const lista = isLista(user), routines = useRoutines(user), support = useSupport(worker), chiefs = useChiefs(worker && services.on);
  const spoken = useSettled(work.queued, ['ocorrencia_abrir', 'ocorrencia_fechar', 'rotina_marcar'], (q) => (q.name === 'rotina_marcar' ? !!routines.marks.find((m) => m.rotina === q.args.p_rotina && m.dia === q.args.p_dia)?.feita === q.args.p_feita : occ.list.some((o) => o.id === q.args.p_id && (q.name === 'ocorrencia_abrir' || !!o.fim_em))), () => { occ.reload(); routines.reload(); });
  /** Tela própria: sem menu, só a conta dele. Técnico é o nome antigo. */
  const operator = worker;
  /** Abre direto no formulário de programar. */
  const [planning, setPlanning] = useState(false);
  const nowWorking = services.boss ? services.list.filter((s) => s.status === 'andando' && !s.bracal) : [];
  /** Serviços já avisados à chefia, e se ela quis ver de perto. */
  const [told, setTold] = useState<string[]>([]), /** Vendo só as máquinas ligadas: pelo aviso, volta sozinho quando todas param; pelo menu, espera. */ [close, setClose] = useState<false | 'aviso' | 'menu'>(false), /** No ao vivo, a máquina que ele escolheu. Vazio mostra todas. */ [eye, setEye] = useState<string | null>(null), eyed = nowWorking.find((s) => s.id === eye);
  const fresher = watching ? nowWorking.filter((s) => !told.includes(s.id)) : [], workKey = nowWorking.map((s) => s.id).join();
  /** A pintura só aparece ao vivo, no histórico (`past`) e para quem está executando. No mapa parado, só a cor da cultura. */
  const showing = inView(working?.service.id, close ? (eyed ? [eyed.id] : nowWorking.map((s) => s.id)) : []).join();
  const [greenStreet, setGreenStreet] = useState<number | null>(null);
  const painted = useMemo(() => (streets && streetShape ? streetShape : past ? [past.shape] : showing ? workOf(services, working, data.seasonId, data.crops, showing.split(',')) : []), [past, showing, showing && services, working, data.seasonId, data.crops, streets, streetShape]);
  /** A rua que o operador está escolhendo, em verde por cima da pintura. */
  const shown = useMemo(() => (greenStreet && working?.row ? [...painted, greenOf(working.row, greenStreet)] : painted), [painted, greenStreet, working?.row]);
  const nearWork = () => { const f = data.fields.filter((x) => (eyed ? [eyed] : nowWorking).some((s) => s.campo === x.id)); if (f.length) map.current?.fit(f); };
  // vendo de perto: acompanha quem entra e quem sai, e volta à fazenda quando todos param
  useEffect(() => {
    if (!close) return;
    if (nowWorking.length) { nearWork(); return; }
    if (close === 'menu') return;
    setClose(false);
    setToast({ text: 'O serviço parou. A pintura fica guardada na ordem de serviço.' });
    map.current?.fit(fields, route, places);
  }, [workKey, close, eyed?.id]);
  /** Entra no ao vivo, em todas as máquinas ou em uma. */
  const goLive = (id: string | null, how: 'aviso' | 'menu') => {
    const s = nowWorking.find((x) => x.id === id), f = data.fields.find((x) => x.id === s?.campo);
    if (s && f) store.view({ farmId: f.farmId, ...(data.seasons.some((x) => x.id === s.safra) && { seasonId: s.safra }) });
    setTold([...told, ...nowWorking.map((x) => x.id)]);
    setPast(null); setPanel(null); setSelectedId(null); setEye(id); setClose(close || how);
  };
  const wholeFarm = () => { setEye(null); setTold([...told, ...nowWorking.map((s) => s.id)]); setClose(false); setSelectedId(null); map.current?.fit(fields, route, places); };
  function showWork(campo: string) {
    const f = data.fields.find((x) => x.id === campo), s = services.list.find((x) => x.campo === campo && x.status === 'andando' && !x.bracal);
    if (!f) return;
    store.view({ farmId: f.farmId, ...(s && data.seasons.some((x) => x.id === s.safra) && { seasonId: s.safra }) });
    setPanel(null);
    setSheet(false);
    setSelectedId(campo);
    setTimeout(() => map.current?.fit([f]), 80);
  }
  /** O que o operador tem para fazer, de qualquer safra: ele não escolhe safra. */
  const opened = useRef<string | null>(null);
  const chores = operator ? [...services.list, ...work.fresh.filter((x) => !services.list.some((y) => y.id === x.id))].map((s) => (work.marks[s.id] ? { ...s, ...work.marks[s.id] } : s)).filter((s) => s.status !== 'feito' && (!s.operador || s.operador === user!.id || !!s.equipe?.some((e) => e.id === user!.id)) && (!!s.local || data.fields.some((f) => f.id === s.campo))).sort((a, b) => (lista ? 0 : a.dia.localeCompare(b.dia)) || (a.prioridade ?? 2) - (b.prioridade ?? 2) || a.criado_em.localeCompare(b.criado_em)) : [];
  /** A Lista no celular: rotinas de hoje, abrir a própria OS e o produto usado. Tudo funciona sem sinal. */
  /** Contar falhas e replantar: as linhas e as falhas ficam no celular, para um dia inteiro sem sinal. */
  const gaps = useGaps(user && user.papel !== 'SUPORTE' ? user : null, book.length > 0 && services.on, chores.filter((s) => gapJob(s)).map((s) => s.id), (text) => setToast({ text }));
  const [counting, setCounting] = useState<string | null>(null), [gapsAt, setGapsAt] = useState<string | null>(null), [fromGaps, setFromGaps] = useState<string | null>(null);
  const countJob = chores.find((s) => s.id === counting), countRow = countJob && book.find((b) => b.set.id === countJob.campo), gapRow = gapsAt ? book.find((b) => b.set.id === gapsAt) : undefined;
  const countOf = (s: Service) => (gapJob(s) && book.some((b) => b.set.id === s.campo) ? gapJob(s) : null);
  useEffect(() => setGapsAt(null), [data.farmId, tool]);
  const kit: ListKit | undefined = operator && lista && orders.on ? {
    support, places: [...new Set([...orders.list.flatMap((o) => (o.local ? [o.local] : [])), ...data.places.filter((p) => p.farmId === data.farmId && !isEdge(p)).map(placeTitle)])],
    routines: routines.list.filter((r) => falls(r, today()) && mineRoutine(r, user!.id)).map((r) => { const wait = spoken.find((q) => q.key === `rotina:${r.id}:${today()}`), m = routines.marks.find((x) => x.rotina === r.id && x.dia === today()); return { r, done: wait ? wait.args.p_feita === true : !!m?.feita, pending: !!wait && work.queued.includes(wait as (typeof work.queued)[number]) }; }),
    onRoutine: (r, done) => { work.later(`rotina:${r.id}:${today()}`, 'rotina_marcar', { p_rotina: r.id, p_dia: today(), p_feita: done, p_em: new Date().toISOString() }).then(routines.reload); },
    onUsed: (s, l) => { if (s.ordem) work.later(`produto:${s.ordem}`, 'ordem_produtos_usados', { p_id: s.ordem, p_produtos: l }).then(orders.reload); },
    onOpen: (o) => {
      const ordem = crypto.randomUUID(), id = crypto.randomUUID(), now = new Date().toISOString(), f = data.fields.find((x) => x.id === o.campo), dia = o.yesterday ? plus(today(), -1) : today();
      ownOs.current.add(id);
      const s: Service = { id, campo: f?.id ?? 'local', local: o.local, safra: data.seasonId, tipo: o.paint?.kind ?? 'outro', cultura: null, largura: o.paint?.largura ?? 3, contorno: f?.geometry as Polygon, dia, status: o.done ? 'parado' : 'programado', feito: o.done ? 100 : 0, operador: user!.id, nome: o.oque, bracal: !o.paint, ordem, criado_em: now, inicio_em: o.done ? now : null, fim_em: null, mudou_em: now, terminou_em: o.done ? now : null };
      work.open(ordem, { servico: id, campo: o.campo, local: o.local, oque: o.oque, tipo: o.tipo, dia, feito: o.done, safra: data.seasonId, em: now, ...(o.paint && { maquina_no_talhao: true, kind: o.paint.kind, largura: o.paint.largura }) }, s).then(orders.reload);
      setToast({ text: o.done ? `Registrado: ${o.oque}. O Escritório confere.` : `OS aberta: ${o.oque}.` });
      if (!o.done) { if (o.paint) gate.ask(() => { pickChore(s, true); work.start(s); }); else { work.mark(s, 'inicio'); pickChore(s, !!f); } }
    },
  } : undefined;
  /** O botão vermelho. O que foi dito sem sinal já vale na tela, e vai com a hora certa quando der. */
  const trouble: TroubleKit | undefined = operator && services.on && occ.on ? (() => {
    const told = spoken.filter((q) => q.name === 'ocorrencia_abrir').map((q): Occurrence => { const p = q.args.p as Record<string, any>; return { id: q.args.p_id as string, motivo: p.motivo, gravidade: p.motivo === 'acidente' ? 'acidente' : p.seria ? 'seria' : 'simples', texto: p.texto, parado: p.parado, servico: p.servico, ordem: null, maquina: p.maquina, maquina_nome: support.maquinas.find((m) => m.id === p.maquina)?.nome ?? '', campo: null, local: null, pessoa: user!.id, pessoa_nome: user!.nome, inicio_em: p.em, fim_em: null, fim_por: null, conferida_em: null, conferida_por: null, notas: [] }; });
    const over = new Set(spoken.filter((q) => q.name === 'ocorrencia_fechar').map((q) => q.args.p_id)), all = [...told.filter((o) => !occ.list.some((x) => x.id === o.id)), ...occ.list];
    const back = (o: Occurrence) => { const s = chores.find((x) => x.id === o.servico); if (!s) return; if (s.bracal) work.mark(s, 'inicio'); else gate.ask(() => { pickChore(s, true); work.start(s); }); };
    const close = (o: Occurrence, nota: string | null = null) => { work.later(`oc:${o.id}:fechar`, 'ocorrencia_fechar', { p_id: o.id, p_em: new Date().toISOString(), p_nota: nota }).then(occ.reload); };
    return {
      mine: all.find((o) => o.pessoa === user!.id && !o.fim_em && !over.has(o.id)) ?? null, machines: support.maquinas, phones: chiefs, machineOf: (s) => (s && linked.orderOf?.(s)?.maquina) ?? null,
      onOpen: (o, s) => {
        const id = crypto.randomUUID(), em = new Date().toISOString();
        // parar pela ocorrência guarda a pintura e o motivo; voltar continua da mesma folha
        if (o.parado && s) { if (working) { work.stop(); work.say(s, false, motiveName(o.motivo)); } else if (s.bracal && s.fazendo?.some((x) => x.id === user!.id)) { work.mark(s, 'pausa'); work.say(s, false, motiveName(o.motivo)); } }
        work.later(`oc:${id}:abrir`, 'ocorrencia_abrir', { p_id: id, p: { ...o, servico: s?.id ?? null, em } }).then(occ.reload);
        setToast({ text: `${motiveName(o.motivo)}: o Escritório e a chefia ${navigator.onLine ? 'foram avisados' : 'serão avisados quando houver sinal'}.` });
      },
      onDone: (o, again) => { close(o); if (again) back(o); },
      onSwap: (o, m) => { const name = support.maquinas.find((x) => x.id === m)?.nome ?? 'outra máquina'; if (o.servico) work.later(`troca:${o.servico}`, 'servico_trocar_maquina', { p_servico: o.servico, p_maquina: m }).then(orders.reload); close(o, `Continuou com ${name}`); back(o); },
    };
  })() : undefined;
  const boss = !operator && !visitor && occ.on, openOcc = boss ? occ.list.filter((o) => !o.fim_em) : [], checkOcc = boss ? occ.list.filter(unseen) : [], wasSeen = useSeen(user?.id, panel === 'ocorrencias', [...openOcc, ...checkOcc].map((o) => o.id)), newOcc = openOcc.filter((o) => !wasSeen(o.id)), newCheck = checkOcc.filter((o) => !wasSeen(`${o.id}`));
  const occWhere = (o: Occurrence) => o.local ?? (data.fields.find((f) => f.id === o.campo) ? `talhão ${data.fields.find((f) => f.id === o.campo)!.number}` : '');
  useArrival(boss, occ.ready, openOcc.map((o) => o.id), (ids) => { const o = openOcc.find((x) => ids.includes(x.id)); if (o) setToast({ text: `Ocorrência: ${[o.maquina_nome, motiveName(o.motivo).toLowerCase(), occWhere(o)].filter(Boolean).join(', ')}.` }); });
  /** Serviço que ele abriu na barra. */
  const [task, setTask] = useState<string | null>(null);
  /** Abre na lista. Com `onMap`, mostra o talhão no mapa. */
  function pickChore(s: Service | null, onMap = false) {
    const f = data.fields.find((x) => x.id === s?.campo);
    setSheet(false);
    setTask(s?.id ?? null);
    if (!f || !s || !onMap) return setSelectedId(null);
    if (f.farmId !== data.farmId || s.safra !== data.seasonId) store.view({ farmId: f.farmId, ...(data.seasons.some((x) => x.id === s.safra) && { seasonId: s.safra }) });
    setSelectedId(f.id);
    // depois de a folha assentar: ela diz quanto do mapa está à vista
    setTimeout(() => map.current?.fit([f]), 280);
  }
  // com o aplicativo fechado, o Android pergunta de tempos em tempos se chegou serviço
  useEffect(() => {
    if (!operator || !services.on || !user) return;
    watchForNews(user.id);
    const seen = () => newsSeen();
    document.addEventListener('visibilitychange', seen);
    const t = setInterval(seen, 60000);
    return () => { document.removeEventListener('visibilitychange', seen); clearInterval(t); };
  }, [operator, services.on, user?.id]);
  /** As que ele mesmo abriu não são novidade para ele. */
  const ownOs = useRef(new Set<string>());
  useArrival(!!operator, !!services.ready, chores.filter((s) => !ownOs.current.has(s.id)).map((s) => s.id), (ids) => {
    const list = chores.filter((x) => ids.includes(x.id)), s = list[0];
    if (!s) return;
    notify(list.length > 1 ? `${list.length} serviços novos` : `Serviço novo: ${titleOf(s)}`, list.map((x) => `${list.length > 1 ? `${titleOf(x)}, ` : ''}${x.local ?? `talhão ${data.fields.find((f) => f.id === x.campo)?.number}`}${x.prioridade === 1 ? ', urgente' : ''}`).join('\n'));
    if (list.length > 1) { setToast({ text: `Chegaram ${list.length} serviços ${lista ? 'na sua lista' : 'no seu cronograma'}.` }); if (!working && !panel) pickChore(null); return; }
    setToast({ text: `Novo serviço: ${s.local ?? `talhão ${data.fields.find((f) => f.id === s.campo)?.number}`}, ${titleOf(s).toLowerCase()}${s.dia > today() ? `, para ${s.dia.split('-').reverse().join('/')}` : ''}.` });
    if (!working && !panel) pickChore(s, true);
  });
  // o Escritório conferiu e devolveu
  /** Disse que terminou: confirma na hora, e diz o que vem depois. */
  const delivered = (s: Service) => setToast({ text: `Entregue: ${titleOf(s)}, ${s.local ?? `talhão ${data.fields.find((f) => f.id === s.campo)?.number}`}. ${navigator.onLine ? 'O Escritório vai conferir e finalizar.' : 'Vai para o Escritório quando houver sinal.'}` });
  /** O histórico do próprio operador. */
  const mine = useMine(user, !!operator && orders.on, `${orders.list.length}:${orders.list.filter((o) => !o.aberta).length}`);
  /** O Escritório finalizou: o serviço sai da lista dele, e ele fica sabendo onde está. */
  useArrival(!!operator, !!services.ready, operator ? services.list.filter((s) => s.status === 'feito' && (s.operador === user!.id || s.equipe?.some((e) => e.id === user!.id))).map((s) => s.id) : [], (ids) => { const s = services.list.find((x) => ids.includes(x.id)); if (s) setToast({ text: `${ids.length > 1 ? `${ids.length} serviços seus foram finalizados` : `Finalizado pelo Escritório: ${titleOf(s)}, ${s.local ?? `talhão ${data.fields.find((f) => f.id === s.campo)?.number}`}`}. Está em Meu histórico.` }); });
  useArrival(!!operator, !!services.ready, chores.filter((s) => s.devolvido && s.feito < 100).map((s) => `${s.id}:${s.devolvido}`), (keys) => { const s = chores.find((x) => keys.includes(`${x.id}:${x.devolvido}`)); if (s) setToast({ text: `O Escritório devolveu um serviço: ${titleOf(s).toLowerCase()}.` }); });
  // um serviço só para fazer: já vem aberto na lista. Uma vez por serviço
  /** O talhão do serviço que está gravando. */
  const workingField = working?.service.campo;
  /** Cronograma com horário: avisos ao operador, conferência e mudança de serviço. Na Lista, nada disto. */
  const hours = useHours(user), [starting, setStarting] = useState<{ s: Service; go: () => void } | null>(null), [changing, setChanging] = useState<{ s?: Service } | null>(null), [hourOf, setHourOf] = useState<Service | null>(null), [troubled, setTroubled] = useState(false), [fromChange, setFromChange] = useState<Change | null>(null), workers = useOperators(!!boss && hours.on) ?? [], mainPeople = useHeads(operator && hours.on), changesOn = hours.on && !hours.hours.some((h) => !h.mudancas && h.fazenda === data.farmId);
  /** Antes de pulverizar, ou de entrar em talhão fechado: o EPI. Depois, o horário. */
  const gear = useGear((s, itens, falta) => { const em = new Date().toISOString(); work.later(`epi:${s.id}:${em}`, 'servico_epi', { p_id: s.id, p_em: em, p_itens: itens, p_falta: falta }); }, () => setToast({ text: 'O Escritório foi avisado. Quando estiver com o EPI, toque em Iniciar de novo.' }));
  const startJob = (s: Service, go: () => void) => gear.ask(s, () => onTime(s, go));
  const onTime = (s: Service, go: () => void) => (hours.on && hours.hours.length ? setStarting({ s, go }) : go());
  const hourWait = boss && hours.on ? hours.spans.filter((x) => x.situacao === 'conferir').length + hours.changes.filter((c) => c.origem === 'operador' && c.situacao === 'aberta').length : 0;
  const waiting = operator && !working && chores.length === 1 ? chores[0] : null;
  useEffect(() => {
    if (!waiting || opened.current === waiting.id || panel || selectedId) return;
    opened.current = waiting.id;
    pickChore(waiting, true);
  }, [waiting?.id, panel, selectedId]);
  // a folha muda de altura ao começar e ao parar: o talhão volta a caber no que sobrou do mapa. Reabriu no meio do serviço: vai até ele
  useEffect(() => {
    if (!operator || !services.ready) return;
    if (working && !selectedId) pickChore(working.service, true);
    else setTimeout(() => (selected ? map.current?.fit([selected]) : map.current?.fit(fields, route, places)), 300);
  }, [!!working, !!services.ready]);
  const fieldAll = selected ? services.list.filter((s) => s.campo === selected.id && s.safra === data.seasonId) : [];
  const fieldWork = selected ? services.list.filter((s) => s.campo === selected.id && isOpen(s)) : [];
  /** O celular pinta sempre. Só quando ficou em dúvida entre duas ruas é que pergunta, com a rua em verde no mapa. */
  const [sureOf, setSureOf] = useState('');
  const streetNow = () => {
    if (!working?.lanes) return undefined;
    const { lanes, folha, service: s } = working, w = lanes.went.filter((x) => x.who === folha).at(-1), key = `${s.id}:${folha}@${w?.m}`;
    if (!w?.doubt || w.long < 20 || sureOf === key || !lanes.streets.some((x) => x.k === w.k)) return undefined;
    return { id: key, k: w.k, last: lanes.streets[lanes.streets.length - 1].k, onPick: setGreenStreet, onSay: (n: number) => { const old = fixesOf(s.id) ?? {}, at = `${folha}@${w.m}`, shift = Math.round((w.shift + n - w.k) * 10) / 10; setSureOf(key); setFixes({ [s.id]: { ...old, desvios: { ...old.desvios, [at]: shift } } }); work.later(`ruas:${s.id}:${at}`, 'ruas_corrigir', { p_servico: s.id, p_desvios: { [at]: shift } }); } };
  };
  const openWork = selected && fieldWork.length > 0 && <OpenWork list={fieldWork} services={linked} crops={data.crops} working={working} number={selected.number} />;
  async function recallWork(s: Service) {
    const shape = await services.recall(s);
    setPanel(null);
    setSheet(false);
    setTool('pan');
    setPast({ service: s, shape: { ...shape, properties: { ...shape.properties, color: s.tipo === 'colheita' ? '#6f6b66' : colorOf(s, data.crops) } } });
    const f = data.fields.find((x) => x.id === s.campo);
    if (f) setTimeout(() => map.current?.fit([f]), 80);
  }
  /** Fechar um plantio de cultura perene pergunta quantas mudas foram. */
  const fitsOf = (o: Order) => { const w = services.list.find((s) => s.ordem === o.id), f = data.fields.find((x) => x.id === o.campo), crop = f && cropOf(f), row = book.find((b) => b.set.id === o.campo); return !o.local && crop && inRows(crop) && (w?.tipo === 'plantio' || /^plantio/i.test(o.tipo)) ? (row ? summaryOf(row).plants : 0) : undefined; };
  const ownRows = selected ? book.find((b) => b.set.id === selected.id) : undefined, editRows = !narrow && edits && !reader && withRoutes ? () => { setSelectedId(null); setRowsAt(selected!.id); setTool('rows'); } : undefined;
  /** Falha contada ou rua corrigida está presa ao número da linha: nesses talhões a numeração não anda. O suporte não vê as falhas, então nunca anda para ele. */
  const rowPicks = useMemo(() => perennials.map((p) => ({ ...p, marked: user?.papel === 'SUPORTE' || gaps.gaps.some((g) => g.campo === p.field.id) || services.list.some((s) => s.campo === p.field.id && Object.keys(fixesOf(s.id)?.marcas ?? {}).length > 0) })), [perennials, gaps.gaps, services.list, user?.papel]);
  /** A planta do talhão. O visitante não leva nada para fora. */
  const [plantaOf, setPlantaOf] = useState<string | null>(null), plantaField = data.fields.find((f) => f.id === plantaOf), onPrint = selected && !visitor ? () => setPlantaOf(selected.id) : undefined;
  const plantOf = (f: Field) => {
    const last = services.list.filter((s) => s.campo === f.id && s.inicio_em && s.status === 'feito').sort((a, b) => (b.fim_em ?? b.mudou_em).localeCompare(a.fim_em ?? a.mudou_em))[0];
    return plantaInput(data, f, { rows: book.find((b) => b.set.id === f.id), planted: seedlings.filter((m) => m.campo === f.id).reduce((k, m) => k + m.quantidade, 0), last: last && `${titleOf(last)}, ${daysOf(last)}`, here: data.fields.filter((x) => x.farmId === f.farmId && !x.arquivado && isHere(data, x.id, data.seasonId)) });
  };
  const planta = useMemo(() => (plantaField ? plantOf(plantaField) : null), [plantaField, book]);
  /** A mesma planta, para sair junto do relatório da ordem. */
  const reportCampo = visitor ? undefined : reporting ? (reporting.local ? undefined : reporting.campo) : printing && !printing.o.local ? printing.o.campo : undefined, reportField = data.fields.find((f) => f.id === reportCampo);
  const reportPlan = useMemo(() => (reportField ? plantOf(reportField) : null), [reportField, book]);
  const folders = selected && <>{shut.get(selected.id) && <ClosedCard key={`shut-${selected.id}`} closed={shut.get(selected.id)!} number={selected.number} farm={farm.name} print={!visitor && !operator} />}{(ownRows || (editRows && perennials.some((p) => p.field.id === selected.id))) && <RowsFieldInfo planted={seedlings.filter((m) => m.campo === selected.id).reduce((n, m) => n + m.quantidade, 0)} row={ownRows} ha={hectares(selected.geometry)} gaps={gaps.gaps} onGaps={!narrow && services.boss ? () => { setSelectedId(null); setGapsAt(selected.id); setTimeout(() => map.current?.fit([selected], [], [], 700, 19), 250); } : undefined} onEdit={editRows} onFolder={orders.on ? () => { setOrderField(selected.id); setPanel('os'); } : undefined} />}{openWork && <section className="sv-lines">{openWork}</section>}<FieldFolders work={services.on ? { n: fieldAll.length, last: fieldAll[0] ? daysOf(fieldAll[0]).split(' a ').at(-1)! : '' } : undefined} onWork={() => setPanel('servicos-talhao')} notes={notes.on ? { n: notes.writer ? new Set([...notes.list.filter((n) => n.campo === selected.id).map((n) => n.id), ...notes.drafts.filter((d) => d.campo === selected.id && (d.texto || d.files.length)).map((d) => d.id)]).size : notes.list.filter((n) => n.campo === selected.id).length, write: notes.writer } : undefined} onNotes={() => setPanel(notes.writer ? 'anota' : 'anotacoes')} key={selected.id} soil={soil.on ? soilRows.filter((r) => r.campo === selected.id) : undefined} orders={orders.on ? seasonOrders.filter((o) => o.campo === selected.id) : undefined}
    onSoil={() => { setSoilField(selected.id); setPanel(edits ? 'solo' : 'solo-ver'); }} onOrders={() => { setOrderField(selected.id); setPanel('os'); }} /></>;
  // o suporte desativou um plugin com a tela dele aberta: volta para o mapa
  const had = useRef(user?.plugins ?? []);
  useEffect(() => { const now = user?.plugins ?? [], lost = had.current.some((p) => !now.includes(p)); had.current = now; if (lost && user) { setPanel(null); setTool((t) => (['route', 'erase', 'place', 'zone'].includes(t) ? 'pan' : t)); } }, [user?.plugins?.join()]);
  /** Perdas soma tonéis, estoque e ordenha: basta um deles. Só Escritório e chefia. */
  const canLose = boss && (tanks.on || hasPlugin(user, 'estoque') || herd.on);
  const joined = services.manage && orders.on && canCare(user), /** Serviços mandados antes de a Ordem de serviço ser ativada: continuam ao alcance até encerrar. */ loose = joined ? services.list.filter((s) => isOpen(s) && !s.ordem).length : 0, /** Máquinas e empresas servem também a Silos e tonéis. */ registers = canCare(user) || (edits && tanks.on), registerItem = { icon: 'list', label: 'Cadastros', run: () => setPanel('os-cadastros') } as const;
  const newOrder = () => { setOrderField(undefined); setPanel('os-registro'); };
  const herdItems: MenuItem[] = inHerd && !operator ? [{ title: 'Pecuária' }, { icon: 'home', label: 'Início da Pecuária', run: () => { setPanel(null); setHerdView('inicio'); } } as const, ...(['animais', 'lotes', 'saude', 'trato', 'leite', 'custos', ...(herd.manage ? ['equipe'] : [])] as HerdTab[]).map((t) => ({ icon: ({ animais: 'cow', lotes: 'list', saude: 'heart', trato: 'silo', leite: 'drop', custos: 'money', equipe: 'users' } as const)[t], label: HERD_TABS[t], run: () => openHerd(t) })), ...(checks.list.length ? [{ icon: 'alert', label: 'Para conferir', count: checks.list.length, run: () => { setPanel(null); setHerdView('inicio'); } } as const] : []), 'line'] : [];
  /** No mapa do curral, o menu é o da pecuária: o que é de talhão fica no mapa da fazenda. */
  const cropMenu = !inHerd;
  const menuItems: MenuItem[] = [
    // com a Ordem de serviço, é ela que manda o serviço para o operador: um caminho só
    ...herdItems,
    ...(cropMenu && services.manage && !joined ? [{ title: 'Serviço no campo' }, { icon: 'tool', label: 'Programar serviço', run: () => { setPlanning(true); setPanel('servicos'); } }, { icon: 'list', label: 'Serviços em aberto', run: () => { setPlanning(false); setPanel('servicos'); } }, 'line'] as const : []),
    ...(cropMenu && loose > 0 ? [{ icon: 'list', label: 'Serviços sem ordem', count: loose, run: () => { setPlanning(false); setPanel('servicos'); } }, 'line'] as const : []),
    ...(user && !isPen && (fields.length || archived.length || places.length) ? [{ icon: 'layers', label: 'Talhões e áreas', run: () => setPanel('lists') } as const] : []),
    ...(user && !reader ? [{ icon: 'home', label: 'Propriedades', run: () => setPanel('registry') } as const] : []),
    ...(watching ? [
      ...(cropMenu && services.on ? [{ icon: 'eye', label: 'Acompanhar ao vivo', count: nowWorking.length, run: () => { goLive(null, 'menu'); if (narrow && !handy) setSheet(!nowWorking.length); } } as const] : []),
      ...(cropMenu && orders.on && !canCare(user) ? [{ icon: 'tool', label: lista ? 'Histórico de trabalho' : 'Ordens de serviço', count: orders.list.filter((o) => o.aberta || (o.exclusao && !o.exclusao.recusou)).length, run: () => { setOrderField(undefined); setPanel('os'); } }, { icon: 'money', label: 'Custos por talhão', run: () => { setOrderField(undefined); setPanel('os-custos'); } }] as const : []),
      ...(tanks.on && !orders.on ? [{ icon: 'money', label: 'Diesel por frota', run: () => setPanel('frota') } as const] : []),
      ...(canLose ? [{ icon: 'waste', label: 'Perdas', run: () => setPanel('perdas') } as const] : []),
      { icon: 'audit', label: 'Auditoria', run: () => setPanel('audit') },
      ...(fields.length ? [{ icon: 'print', label: 'Imprimir o mapa', desk: true, run: () => setPanel('print') } as const] : []),
      ...(canBackup ? [{ icon: 'down', label: 'Guardar cópia completa', desk: true, run: () => setPanel('backup') } as const] : []),
      'line', { icon: 'users', label: 'Usuários da empresa', run: () => setPanel('team') }, 'line',
    ] as MenuItem[] : edits ? [{ icon: 'users', label: 'Usuários da empresa', run: () => setPanel('team') }, { icon: 'audit', label: 'Auditoria', run: () => setPanel('audit') }] as const : []),
    ...(edits && tanks.on ? [{ icon: 'silo', label: 'Silos e tonéis', count: tanks.asked.length, run: () => setPanel('toneis') } as const] : []),
    ...(edits && canLose ? [{ icon: 'waste', label: 'Perdas', run: () => setPanel('perdas') } as const] : []),
    ...(registers && (inHerd || !canCare(user)) ? [registerItem] : []),
    ...(cropMenu && edits && soil.on ? [{ icon: 'soil', label: 'Análise de solo', run: () => { setSoilField(undefined); setPanel('solo'); } } as const] : []),
    ...(inHerd && canCare(user) ? [{ icon: 'box', label: 'Estoque', run: () => setPanel('estoque') } as const] : []),
    ...(cropMenu && canCare(user) ? ['line', { title: lista ? 'Serviços' : 'Ordem de serviço' }, { icon: 'tool', label: lista ? 'Novo serviço' : 'Registro de OS', count: orders.list.filter((o) => o.aberta).length, run: newOrder }, { icon: 'file', label: lista ? 'Histórico de trabalho' : 'Histórico de OS', run: () => { setOrderField(undefined); setPanel('os'); } }, ...(services.manage && joined ? [{ icon: 'eye', label: 'Serviços em aberto', run: () => { setPlanning(false); setPanel('servicos'); } } as const] : []), registerItem, { icon: 'box', label: 'Estoque', run: () => setPanel('estoque') }, ...(seesCosts(user!) ? [{ icon: 'money', label: 'Custos por talhão', run: () => { setOrderField(undefined); setPanel('os-custos'); } } as const] : []), 'line'] as const : []),
    ...(edits && hasPlugin(user, 'tv') ? [{ icon: 'tv', label: 'TV da fazenda', desk: true, run: () => setPanel('tv') } as const] : []),
    ...(cropMenu && boss ? [{ icon: 'alert', label: 'Ocorrências', count: newOcc.length + newCheck.length, run: () => setPanel('ocorrencias') } as const] : []),
    ...(cropMenu && boss && hours.on ? [{ icon: 'hours', label: 'Horário e conferência', count: hourWait, run: () => setPanel('horario') } as const] : []),
    ...(use.on ? [{ icon: 'box', label: 'Uso do plano', count: use.usage?.excesso ? 1 : 0, run: () => setPanel('uso') } as const] : []),
    { icon: 'bell', label: 'Notificações', run: () => setPanel('notices') },
    ...(sector.both && !visitor ? [{ icon: inHerd ? 'route' : 'cow', label: `Ir para a ${SECTOR[sector.other]}`, run: () => setAsking(true) } as const] : []),
    ...(cropMenu || watching ? [{ icon: 'chart', label: 'Resumo da fazenda', run: () => setPanel('summary') } as const] : []),
    { icon: sun ? 'moon' : 'sun', label: sun ? 'Tela escura' : 'Tela clara', run: () => setSun(!sun) },
    ...(narrow ? [{ icon: 'sync', label: 'Sincronizar agora', run: () => { store.syncNow().then((ok) => setToast({ text: ok ? 'Tudo sincronizado.' : truth('Não consegui sincronizar. Verifique a internet.') })); } } as const] : []),
    ...(isApp ? [{ icon: 'down', label: 'Procurar atualização', run: () => { findUpdate().then((r) => (r ? setRelease(r) : setToast({ text: 'Você já está na versão mais nova.' })), () => setToast({ text: 'Não consegui verificar. Confira a internet.' })); } } as const] : []),
    'line',
    ...(swap ? [{ icon: 'play', label: 'Vou trabalhar agora', run: () => swap(true) } as const] : []),
    { icon: 'user', label: 'Minha conta', run: () => setPanel('operador') },
    { icon: 'key', label: 'Trocar senha', run: onPassword },
    { icon: 'audit', label: 'Termos e privacidade', run: () => setPanel('terms') },
    { icon: 'exit', label: 'Sair', run: signOut },
  ];
  const mapTab = () => { setPanel(null); setSheet(false); if (close) return wholeFarm(); setSelectedId(null); setTimeout(() => map.current?.fit(fields, route, places), 120); };
  const toFinish = orders.list.filter((o) => o.aberta), toCheck = services.list.filter((s) => s.bracal && s.feito >= 100 && isOpen(s)), sick = herd.on ? herd.animals.filter((a) => a.saude !== 'saudavel').length : 0, low = tanks.on ? tanks.list.map((t) => fillOf(t, tanks.stock)).filter(isLow) : [];
  const handsNow = services.boss ? services.list.filter((s) => handsOn(s).length > 0) : [];
  const nextDays = handy && edits && !isPen ? upcoming(fields, plantingOf).slice(0, 3) : [];
  /** Menu de baixo do Escritório e da chefia: dois de cada lado, conforme o que a empresa usa. */
  const tabs: Tab[] = [
    inHerd ? { id: 'mapa', icon: 'home', label: 'Início', run: () => { setPanel(null); setSheet(false); setHerdView('inicio'); } } : { id: 'mapa', icon: 'map', label: 'Mapa', run: mapTab },
    isPen && herd.on ? { id: 'pecuaria', icon: 'cow', label: 'Animais', run: () => openHerd('animais') } : watching && canCare(user) ? { id: 'os', icon: 'tool', label: 'Lista', count: toFinish.length, run: newOrder } : watching ? (orders.on ? { id: 'os', icon: 'tool', label: 'Ordens', count: orders.list.filter((o) => o.exclusao && !o.exclusao.recusou).length, run: () => { setOrderField(undefined); setPanel('os'); } } : { id: 'team', icon: 'users', label: 'Usuários', run: () => setPanel('team') }) : canCare(user) ? { id: 'os', icon: 'tool', label: 'Ordens', count: toFinish.length + toCheck.filter((s) => !s.ordem).length, run: newOrder } : services.manage ? { id: 'servicos', icon: 'tool', label: 'Serviços', run: () => { setPlanning(false); setPanel('servicos'); } } : { id: 'registry', icon: 'home', label: 'Fazendas', run: () => setPanel('registry') },
    watching ? { id: 'audit', icon: 'eye', label: 'Auditoria', run: () => setPanel('audit') } : tanks.on ? { id: 'toneis', icon: 'silo', label: 'Tonéis', count: tanks.asked.length + low.length, run: () => setPanel('toneis') } : soil.on ? { id: 'solo', icon: 'soil', label: 'Solo', run: () => { setSoilField(undefined); setPanel('solo'); } } : { id: 'summary', icon: 'chart', label: 'Resumo', run: () => setPanel('summary') },
    { id: 'menu', icon: 'menu', label: 'Mais', run: () => { setSheet(false); setPanel(panel === 'menu' ? null : 'menu'); } },
  ];
  const phoneNav = handy && visitor && panel === 'anota' ? null : handy && visitor ? <PhoneNav tabs={[{ id: 'mapa', icon: 'map', label: 'Mapa', run: mapTab }, { id: 'summary', icon: 'chart', label: 'Resumo', run: () => setPanel('summary') }, { id: 'where', icon: 'home', label: 'Fazenda', run: () => setPanel('where') }, { id: 'sair', icon: 'exit', label: 'Sair', run: signOut }]} on={panel === 'summary' ? 'summary' : 'mapa'} ball={{ icon: 'note', label: 'Escrever anotação', edit: true, run: () => { setSheet(false); setPanel('anota'); } }} /> : handy && !operator && !visitor ? <PhoneNav tabs={tabs} on={panel === 'menu' ? 'menu' : panel === 'toneis' ? 'toneis' : panel === 'pecuaria' ? (isPen ? 'pecuaria' : '') : panel === 'solo' ? 'solo' : panel === 'servicos' ? 'servicos' : panel === 'os' || panel === 'os-registro' ? 'os' : panel && panel !== 'edit' && panel !== 'where' && panel !== 'hoje' ? '' : close ? '' : 'mapa'}
    ball={edits ? { icon: 'draw', label: 'Ferramentas do mapa', edit: true, open: panel === 'edit', run: () => { setSheet(false); setSelectedId(null); setPanel(panel === 'edit' ? null : 'edit'); } } : services.on ? { icon: 'tv', label: 'Ver ao vivo', open: !!close && !panel, run: () => (close && !panel ? wholeFarm() : (setSheet(false), goLive(null, 'menu'))) } : { icon: 'chart', label: 'Resumo da fazenda', run: () => setPanel('summary') }} /> : null;
  const sideOpen = narrow || !folded || !!selected || !!place || !!roadLine;
  function fold(v: boolean) {
    setFolded(v);
    write(FOLDED, v);
    if (v) setSelectedId(null);
  }
  const season = data.seasons.find((s) => s.id === data.seasonId)!;
  // em tela de celular a ficha abre para consulta, e o Escritório toca em Editar para mudar
  const viewOnly = reader || (narrow && !editing);
  // o que acabou de ser criado abre para preencher; o que já existia abre para consulta
  useEffect(() => { setEditing(!!selectedId && sheet && fresh.current === selectedId); fresh.current = null; }, [selectedId, sheet]);
  /** Já existiu um talhão com este número, e está arquivado: pergunta se é o mesmo. */
  const older = selected && !reader && !notSame.includes(selected.id) && !hasPast(pastOf(selected.id)) ? oldOne(data, selected) : undefined;
  const drawing = tool !== 'pan';
  const newer = useNewer(!drawing && !panel && !dialog && !working && !rec && !goal && !selectedId && !busy && store.sync === 'ok' && !store.dirty);
  const canNavigate = route.length > 0 && !rec;
  const history = !selected ? [] : data.seasons.filter((s) => s.id !== data.seasonId && isHere(data, selected.id, s.id)).flatMap((s) => {
              const p = plantingAt(data, selected.id, s.id);
              const crop = data.crops.find((c) => c.id === p.cropId);
              return crop ? [{ season: s.name, crop, yield: p.yield }] : [];
            });

  const begin = (t: Tool) => { setSelectedId(null); setSheet(false); setPlacing(null); setTool(t); };
  const editTools: EditTool[] = isPen ? [
    { icon: 'draw', label: 'Desenhar área ou marcar ponto', text: 'Estábulo, piquete, cocho, bebedouro, poço', run: () => { setSheet(false); setPanel('picker'); } },
    { icon: 'list', label: 'Fazendas e currais', text: 'Crie, abra e exclua', run: () => setPanel('registry') },
  ] : [
    { icon: 'draw', label: 'Desenhar talhão', text: 'Toque nos cantos, em cima da foto', run: () => begin('draw') },
    ...(withRoutes ? [
      ...(isApp && !rec ? [{ icon: 'tool', label: 'Gravar trajeto andando', text: 'O jeito mais preciso, com o GPS', run: record } as const] : []),
      { icon: 'route', label: 'Desenhar trajeto', text: 'Marque o caminho com toques', run: () => { setSheet(false); isApp ? begin('route') : startRoute(); } },
      { icon: 'erase', label: 'Apagar trajeto', text: 'Tire um trecho ou tudo', disabled: !route.length, run: () => begin('erase') },
    ] as EditTool[] : []),
    ...(withPlaces ? [{ icon: 'special', label: 'Especiais', text: 'Divisa, mata, represa, sede, porteira', run: () => { setSheet(false); setPanel('picker'); } } as const] : []),
    { icon: 'list', label: 'Fazendas, safras e culturas', text: 'Crie, renomeie e escolha cores', run: () => setPanel('registry') },
    { icon: 'down', label: 'Importar arquivo', text: 'KML, GPX ou cópia baixada antes', desk: true, run: () => file.current?.click() },
  ];

  const toolButton = (t: Tool, icon: ReactNode, label: string, disabled = false, hint = 'Selecione um talhão primeiro') => (
    <button className={tool === t || (t === 'place' && tool === 'zone') ? 'on' : ''} aria-pressed={tool === t} disabled={disabled || (busy && tool !== t)} title={disabled ? hint : label} onClick={() => {
      if (busy) return;
      if (t === 'route' && tool !== 'route') return startRoute();
      if (t === 'place' && tool !== 'place' && tool !== 'zone') return setPanel('picker');
      if (t === 'draw' || t === 'route' || t === 'erase' || t === 'rows') setSelectedId(null);
      setRowsAt(null);
      setPlacing(null);
      setTool(tool === t || (t === 'place' && tool === 'zone') ? 'pan' : t);
    }}>
      {icon}<span>{label}</span>
    </button>
  );

  const mapFold = (
          <Fold on={narrow} id="mapa" title="Mapa" sum="Cores e o que aparece" head={<h2>Mapa</h2>}>
            {!isPen && fields.length > 0 && data.seasons.length > 1 && <div className="row"><button disabled={!!goal || !!rec} onClick={startCompare}>Comparar duas safras</button></div>}
            {!plain && <><p id="fundo">Fundo do mapa</p>
            <div className="switch ground" role="radiogroup" aria-labelledby="fundo">{GROUNDS.map(([g, name]) => <button key={g} role="radio" aria-checked={ground === g} onClick={() => { setGround(g); write(GROUND, g); }}>{name}</button>)}</div></>}
            {!plain && ground !== 'satelite' && !reader && <p className="empty">Ao desenhar, o satélite volta sozinho.</p>}
            <label className="slider">Intensidade das cores<input type="range" min="0" max="1" step="0.05" value={opacity} onChange={(e) => setOpacity(+e.target.value)} /></label>
            {!plain && <label className="check"><input type="checkbox" disabled={ground !== 'satelite'} checked={names && ground === 'satelite'} onChange={(e) => setNames(e.target.checked)} />Estradas e nomes de lugares</label>}
            <label className="check"><input type="checkbox" checked={sun} onChange={(e) => setSun(e.target.checked)} />{handy ? 'Tela clara, para ler no sol' : 'Tela clara'}</label>
            {route.length > 0 && <label className="check"><input type="checkbox" checked={showRoute} onChange={(e) => setShowRoute(e.target.checked)} />Trajeto</label>}
            {edge && !isPen && <label className="check"><input type="checkbox" checked={showEdge} onChange={(e) => setShowEdge(e.target.checked)} />Divisa da propriedade</label>}
            {places.some((p) => !isEdge(p)) && <label className="check"><input type="checkbox" checked={showPlaces} onChange={(e) => setShowPlaces(e.target.checked)} />{isPen ? 'Áreas e pontos' : 'Áreas especiais e pontos'}</label>}
            {route.length > 0 && <p className="track"><i />Trajeto de {formatMeters(routeLength(route))}{here && offRoute !== null && `, a ${formatMeters(offRoute)} de você`}</p>}
          </Fold>
  );
  const noFields = store.first ? 'Baixando o mapa da fazenda. Com internet fraca pode demorar.' : adm && !isApp && store.reader ? 'Nenhum talhão ainda. Quem desenha é o Escritório. Você libera um em Usuários da empresa.' : reader ? 'Os talhões ainda não foram desenhados.' : away.length ? 'Nenhum talhão ativo nesta safra.' : 'Nenhum talhão ainda. Use Desenhar ou importe um KML em Arquivo.';
  /** Especiais, talhões, fora da safra e arquivados. No celular ficam na folha; no computador, em Talhões e áreas, no menu. */
  const lists = (close: () => void, whole = false) => <>
          {places.length > 0 && (
            <Fold on={narrow && !whole} id="locais" title="Especiais" sum={`${places.length} ${places.length === 1 ? 'marcado' : 'marcados'}`} head={<h2>Especiais</h2>}>
              <ul className="list spots">
                {places.map((p) => (
                  <li key={p.id}><button onClick={() => { close(); setShowPlaces(true); setSelectedId(p.id); map.current?.fit([], [], [p]); }}>
                    <PlaceIcon type={p.type} size={26} /><span>{placeTitle(p)}</span><span>{p.geometry.type === 'Polygon' && !isEdge(p) && !wireOf(p) ? formatHa(hectares(p.geometry)) : ''}</span>
                  </button></li>
                ))}
              </ul>
            </Fold>
          )}
          <Fold on={narrow && !whole} id="talhoes" title="Talhões" sum={fields.length ? `${fields.length} na lista` : 'Nenhum'} head={<h2>Talhões</h2>}>
            {fields.length ? (
              <ul className="list">
                {fields.map((f) => (
                  <li key={f.id}><button onClick={() => { close(); setSelectedId(f.id); map.current?.fit([f]); }}>
                    <i style={{ background: cropOf(f)?.color ?? NO_CROP_COLOR }} /><b>{f.number}</b><span>{f.name || cropOf(f)?.name || 'Sem cultura'}</span><span>{formatHa(hectares(f.geometry))}</span>
                  </button></li>
                ))}
              </ul>
            ) : <p className="empty">{noFields}</p>}
            {!reader && away.length > 0 && <><h3 className="away">Fora desta safra</h3><ul className="list away-list">{away.map((f) => <li key={f.id}><b>{f.number}</b><span>{f.name || formatHa(hectares(f.geometry))}</span><button aria-label={`Ativar o talhão ${f.number}`} onClick={() => { change((d) => setPresent(d, f.id, d.seasonId, true)); setToast({ text: `Talhão ${f.number} ativado nesta safra.`, undo: true }); }}>Ativar</button></li>)}</ul></>}
            {!reader && archived.length > 0 && <><h3 className="away">Arquivados</h3><ul className="list away-list kept-list">{archived.map((f) => <li key={f.id}><b>{f.number}</b><span>{pastText(pastOf(f.id))[0] ?? formatHa(hectares(f.geometry))}</span>{orders.on && (adm || canCare(user)) && <button aria-label={`Abrir a pasta do ${f.number}`} onClick={() => { setOrderField(f.id); setPanel('os'); }}>Abrir</button>}<button aria-label={`Trazer de volta o ${f.number}`} onClick={() => bringBack(f)}>Trazer de volta</button></li>)}</ul></>}
          </Fold>
  </>;
  const penTanks = tanks.list.filter((t) => t.centro === data.farmId), farmTanks = tanks.list.filter((t) => !t.centro || t.centro === data.farmId || !farms.some((f) => f.id === t.centro));
  const areaHerd = isPen && herd.on && place ? <AreaHerd onTurn={() => setTurning({ pen: data.farmId, from: place.id })} herd={herd} place={place} onOpen={(id) => openHerd('animais', id)} /> : undefined;

  return (
    <PageNav value={phoneNav}>
    <div className={`app${reader ? ' reader' : ''}${rec || target ? ' going' : ''}${drawing ? ' drawing' : ''}${sideOpen || tool === 'rows' ? '' : ' folded'}${tool === 'rows' || streets || gapRow ? ' rowing' : ''}${user?.papel === 'ADM' ? ' adm' : ''}${watching ? ' watching' : ''}${handy ? ' phone-ui' : ''}${operator ? ' worker' : ''}`}>
      <header>
        {visitor && !handy && <button className="burger" aria-label="Sair" title="Sair" disabled={busy} onClick={signOut}><Icon name="exit" /></button>}
        {operator && <button className="burger op-who" aria-label="Minha conta" title="Minha conta" disabled={busy} onClick={() => setPanel('operador')}><span className="op-face">{face(user!.nome)}<i className={store.sync} /></span><span className="op-name"><b>{user!.nome.split(' ')[0]}</b>{data.farms.find((f) => f.id === data.farmId)?.name}</span></button>}
        {handy && !operator && <button className="burger op-who" aria-label="Minha conta" title="Minha conta" disabled={busy || !!rec} onClick={() => setPanel(visitor ? 'where' : 'operador')}><span className="op-face">{logo ? <img src={logo} alt="" /> : face(user!.nome)}<i className={store.sync === 'ok' && store.dirty ? 'busy' : store.sync} /></span><span className="op-name"><b><span>{farm.name}</span><Icon name="down" /></b>{isPen ? 'Curral' : data.seasons.find((x) => x.id === data.seasonId)?.name}</span></button>}
        {user && !visitor && !handy && <button className="burger" aria-label="Abrir menu" disabled={busy} onClick={() => setPanel('menu')}><Icon name="menu" />{narrow && <i className={store.sync === 'ok' && store.dirty ? 'busy' : store.sync} />}</button>}
        <Brand size={30} />
        <h1>Syncronag Maps</h1>
        {sector.both && !handy && !visitor && !operator && <button className={`sector-top to-${inHerd ? 'pecuaria' : 'pecuaria'}`} disabled={busy} onClick={() => (inHerd ? setHerdView('inicio') : setAsking(true))}><Icon name="cow" />{inHerd ? 'Voltar à Pecuária' : 'Pecuária'}</button>}
        <label className="pick"><span>{isPen ? 'Curral' : 'Fazenda'}</span>
          <select aria-label="Fazenda" disabled={busy || !!rec} value={data.farmId} onChange={(e) => (e.target.value === '+' ? newFarm() : openFarm(e.target.value))}>
            {(inHerd ? pens : fieldFarms).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            {!reader && <option value="+">{inHerd ? '+ Novo curral' : '+ Nova fazenda'}</option>}
          </select>
        </label>
        {!isPen && <label className="pick"><span>Safra</span>
          <select aria-label="Safra" value={data.seasonId} onChange={(e) => (e.target.value === '+' ? newSeason() : store.view({ seasonId: e.target.value }))}>
            {recent.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            {oldSeasons.length > 0 && <optgroup label="Safras antigas">{oldSeasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>}
            {!reader && <option value="+">+ Nova safra</option>}
          </select>
        </label>}
        {narrow && <button className="find" aria-label="Buscar talhão" aria-expanded={finding} onClick={() => setFinding(!finding)}><Icon name="search" /></button>}
        <Search data={shownData} open={finding} onlyHere={tool !== 'pan'} colorOf={(f) => cropOf(f)?.color ?? NO_CROP_COLOR} onHit={openHit} onPoint={(at) => map.current?.goTo(at, 15)} onClose={() => setFinding(false)} />
        <div hidden={visitor || operator || watching || isPen} className={adm && !isApp ? 'menu export' : 'menu desk'}>
          <button disabled={tool !== 'pan'} aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="file" /> Arquivo</button>
          {menu && <>
            <div className="shade" onClick={() => setMenu(false)} />
            <div className="menu-list">
              <button disabled={!fields.length} onClick={() => { setMenu(false); setPanel('print'); }}>Imprimir mapa ou salvar em PDF</button>
              {!reader && <button onClick={() => file.current?.click()}>Importar talhões, trajeto ou backup</button>}
              <button onClick={() => download('talhoes.kml', 'application/vnd.google-earth.kml+xml', earth())}>Exportar KML para o Google Earth</button>
              <button onClick={() => download('syncronag-maps-backup.json', 'application/json', JSON.stringify(data))}>Baixar só o mapa, para importar depois</button>
              {canBackup && <button onClick={() => { setMenu(false); setPanel('backup'); }}>Guardar cópia completa da fazenda</button>}
            </div>
          </>}
          <input ref={file} type="file" accept={isMobile ? undefined : MAP_FILES} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importFile(f); }} />
        </div>
        {user ? <>
          {!handy && user.papel === 'EDITOR' && use.usage && <UsageRing usage={use.usage} disabled={busy} onClick={() => setPanel('uso')} />}
          {!visitor && <Notices user={user} quiet={tool !== 'pan' || !!goal || !!rec || !!panel || !!dialog || !!store.guest} open={panel === 'notices'} setOpen={(v) => setPanel(v ? 'notices' : null)} />}
          <SyncStatus sync={store.sync} dirty={store.dirty} onSync={store.syncNow} />
        </> : <button className="primary" onClick={onLogin}>Entrar</button>}
      </header>

      <main>
        <MapView walk={isPen ? walk : null} ref={map} items={close && nowWorking.length ? items.map((i) => ((eyed ? [eyed] : nowWorking).some((s) => s.campo === i.field.id) ? i : { ...i, dim: true })) : items} rows={rowLines} numbered={gapsAt ?? streets?.campo ?? working?.service.campo ?? null} work={shown} crew={past ? NO_CREW : crewDots} ground={ground} plain={plain} sun={sun && worker} compare={tool === 'pan' ? compare : null} route={showRoute || tool === 'route' || tool === 'rows' || tool === 'erase' || target ? route : NO_ROUTE} widths={widths} thins={thins} lineOn={road} onLine={withRoutes && !isPen && !reader && !rec && !target && !close && !past ? (n) => { setSelectedId(null); setRoad(n); setSheet(narrow); } : undefined} onTrail={onTrail} placing={placing} powerArea={powerArea} track={rec && rec.farmId === data.farmId ? rec.points : NO_TRACK} guide={guide?.path ?? null} selectedId={selectedId} tool={tool} opacity={rowing ? Math.min(opacity, 0.3) : opacity} names={names} places={close ? NO_PLACES : seenPlaces} onSelect={(id) => {
          setRoad(null);
          setSelectedId(id);
          setSheet(!!id && !(operator && (working ? working.service.campo === id : chores.some((c) => c.campo === id))));
          const f = fields.find((x) => x.id === id), p = places.find((x) => x.id === id);
          if (narrow && (f || p)) map.current?.reveal(f ? labelPoint(f.geometry) : placeCenter(p!));
        }} onPoints={setPoints} onPicked={setPicked} onErase={(line, seg) => setRoute(removeSegment(route, line, seg))} onPosition={setHere} onNotice={(text) => { if (!rec || !text.startsWith('Sem sinal')) setToast({ text }); }} />

        {!other && <nav className="tools desk" aria-label="Ferramentas">
          {toolButton('pan', <Icon name="cursor" />, 'Navegar')}
          {!isPen && toolButton('draw', <Icon name="draw" />, 'Desenhar')}
          {isPen && toolButton('place', <Icon name="draw" />, 'Área')}
          {toolButton('edit', <Icon name="edit" />, 'Contorno', !selected && !(place && isArea(place)))}
          {!isPen && toolButton('split', <Icon name="split" />, 'Dividir', !selected)}
          {withRoutes && !isPen && toolButton('route', <Icon name="route" />, 'Trajeto')}
          {withRoutes && !isPen && perennials.length > 0 && toolButton('rows', <Icon name="rows" />, 'Linhas')}
          {withPlaces && !isPen && toolButton('place', <Icon name="special" />, 'Especiais')}
          {withRoutes && !isPen && toolButton('erase', <Icon name="erase" />, 'Apagar', !route.length, 'Apaga trechos do trajeto. Ainda não há trajeto')}
          <hr />
          <HoldButton disabled={!canUndo} title="Desfazer (Ctrl+Z). Segure para ver as últimas 7" onClick={() => undo()} onHold={free ? () => setStepList(true) : undefined}><Icon name="undo" /><span>Desfazer</span></HoldButton>
          <button disabled={!canRedo} title="Refazer (Ctrl+Y)" onClick={redo}><Icon name="redo" /><span>Refazer</span></button>
          <hr />
          <button disabled={!fields.length && !route.length && !places.length} title={isPen ? 'Enquadrar o curral' : 'Enquadrar a fazenda'} onClick={() => map.current?.fit(fields, route, places)}><Icon name="fit" /><span>Enquadrar</span></button>
        </nav>}

        {other && (
          <div className="help versus">
            <label>Comparar com<select value={other} onChange={(e) => setVersus(e.target.value)}>{data.seasons.filter((x) => x.id !== data.seasonId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <button onClick={() => setVersus(null)}>Fechar</button>
          </div>
        )}
        {narrow && !drawing && (operator || !handy) && <button className="sun" aria-pressed={worker ? undefined : sun} aria-label={sun ? 'Tela escura' : 'Tela clara'} onClick={() => setSun(!sun)}><Icon name={sun ? 'moon' : 'sun'} /></button>}
        {tool !== 'pan' && tool !== 'rows' && (
          <div className="help" role="status">
            <p>{wiring ? (tool === 'edit' ? (narrow ? 'Arraste os pontos. Arraste um ponto branco para criar outro. Toque em um ponto para poder apagar.' : HELP_WIRE[1]) : `${narrow ? 'Toque' : 'Clique'} de poste em poste, seguindo a rede. Arraste um ponto para corrigir.`) : placing === EDGE && tool === 'zone' ? `${narrow ? 'Toque' : 'Clique'} em volta da fazenda, canto por canto. Fica só a linha.` : (narrow && HELP_TOUCH[tool]) || HELP[tool]}</p>
            <div className="row">
              {SAVE[tool] && <button className="primary" disabled={points.length < (wiring ? 2 : SAVE[tool][1])} onClick={saveSketch}>{wiring ? 'Salvar linha' : <>{placing === EDGE && tool === 'zone' ? 'Salvar divisa' : SAVE[tool][0]}</>}</button>}
              {picked && <button className="danger" onClick={() => map.current?.removePoint()}>Apagar ponto</button>}
              {!picked && trail[0] && tool !== 'place' && <button onClick={() => undo()}>Desfazer ponto</button>}
              {!picked && trail[1] && tool !== 'place' && <button onClick={redo}>Refazer ponto</button>}
              {tool === 'erase' ? <>
                <button className="danger" onClick={() => { setRoute([]); setTool('pan'); setToast({ text: 'Trajeto apagado.', undo: true }); }}>Apagar tudo</button>
                <button className="primary" onClick={() => setTool('pan')}>Concluir</button>
              </> : <button onClick={leaveTool}>Cancelar</button>}
            </div>
          </div>
        )}
        {target && (
          <div className="help nav" role="status">
            <p>
              <b>{target.name}{guide && guide.remaining + guide.gap > 40 ? `: ${formatMeters(guide.remaining + guide.gap)}` : ''}</b>
              {!here ? 'Procurando sua localização' : guide && guide.off > 40 ? `Você está a ${formatMeters(guide.off)} da linha vermelha.` : guide && guide.remaining < 25 ? (guide.gap > 25 ? `Fim do trajeto. O destino está a ${formatMeters(guide.gap)}.` : 'Você chegou.') : guide && guide.gap > 25 ? `Siga a linha vermelha. Ela termina a ${formatMeters(guide.gap)} do destino.` : 'Siga a linha vermelha.'}
            </p>
            <button onClick={() => setGoal(null)}>Encerrar</button>
          </div>
        )}
        {narrow && only && !sheet && <button className="chip" onClick={() => setOnly(null)}>Só {legend.find((c) => c.id === only)?.name}<Icon name="close" /></button>}
        {rec && (
          <div className="help nav rec" role="status">
            <p>
              <b>{rec.state === 'on' && <i />}{formatMeters(pathLength(rec.points))}</b>
              {rec.state === 'paused' ? 'Gravação interrompida' : rec.accuracy === null ? 'Procurando GPS' : rec.accuracy > 25 ? `Sinal fraco (${Math.round(rec.accuracy)} m). Procure um local aberto.` : `Gravando, precisão de ${Math.round(rec.accuracy)} m. A tela pode apagar.`}
            </p>
            <div className="row">
              {rec.state === 'paused' && <button onClick={record}>Continuar</button>}
              <button className="primary" disabled={rec.points.length < 2} onClick={saveRecording}>Salvar</button>
              <button onClick={dropRecording}>Descartar</button>
            </div>
          </div>
        )}
        {toast && (
          <div className={operator ? 'toast high' : 'toast'} role="status">
            <p>{toast.text}</p>
            {toast.report && services.list.some((s) => s.id === toast.report) && <button onClick={() => { setReporting(services.list.find((s) => s.id === toast.report)!); setToast(null); }}>Ver o relatório</button>}
            {toast.undo && free && <button onClick={() => undo()}>Desfazer</button>}
            {toast.redo && free && store.canRedo && <button onClick={redo}>Refazer</button>}
            {toast.redo && free && store.canUndo && <button onClick={() => { setToast(null); setStepList(true); }}>Ver as últimas</button>}
          </div>
        )}
      </main>

      {narrow && !handy && !reader && !sheet && !drawing && !goal && !rec && !other && <button className="edit-map" onClick={() => setPanel('edit')}><Icon name="draw" />Editar mapa</button>}
      {panel === 'edit' && !handy && <EditSheet tools={editTools} undo={store.canUndo ? () => undo() : undefined} redo={store.canRedo ? redo : undefined} steps={store.canUndo ? () => { setPanel(null); setStepList(true); } : undefined} onClose={() => setPanel(null)} />}
      {narrow && !sheet && !drawing && <button className="info" aria-label={selected ? `Informações do talhão ${selected.number}` : place ? `Informações: ${placeTitle(place)}` : 'Informações da fazenda'} onClick={() => setSheet(true)}>{handy ? <Icon name="info" /> : 'i'}</button>}
      {handy && narrow && !plain && !sheet && !drawing && !other && <button className="layers" aria-label={ground === 'satelite' ? 'Mudar para o fundo branco' : 'Mudar para o satélite'} onClick={() => { const g = ground === 'satelite' ? 'branco' : 'satelite'; setGround(g); write(GROUND, g); }}><Icon name="layers" /></button>}
      {handy && !operator && !visitor && !sheet && !drawing && !goal && !rec && !past && !other && !close && (edits && !isPen ? services.on && <LiveButton n={nowWorking.length} onClick={() => goLive(null, 'menu')} /> : <TodayButton n={isPen ? sick : nowWorking.length + handsNow.length} onClick={() => setPanel(panel === 'hoje' ? null : 'hoje')} />)}
      {(newOcc.length > 0 || newCheck.length > 0) && !panel && !drawing && !sheet && !goal && !past && (() => { const o = newOcc[0] ?? newCheck[0], more = newOcc.length + newCheck.length - 1; return <button className={newOcc.length ? 'oc-alert' : 'oc-alert yellow'} onClick={() => setPanel('ocorrencias')}><Icon name="alert" /><span><b>{[o.maquina_nome, motiveName(o.motivo).toLowerCase()].filter(Boolean).join(', ')}</b>{[occWhere(o), newOcc.length ? since(o) : 'resolvida, falta conferir a máquina', more > 0 && `e mais ${more}`].filter(Boolean).join(', ')}</span></button>; })()}
      {boss && panel === 'ocorrencias' && <OccurrencePage list={occ.list} orders={orders.list} where={occWhere} reload={occ.reload} onNote={said} onBack={() => setPanel(null)} />}
      {fresher.length > 0 && !close && !past && !goal && !panel && <LiveCall list={fresher} data={data} crops={data.crops} services={services} onYes={() => { goLive(null, 'aviso'); setSheet(false); }} onNo={() => setTold([...told, ...fresher.map((s) => s.id)])} />}
      {services.boss && close && !past && !panel && !(narrow && sheet) && (!handy || edits || nowWorking.length > 1) && <LiveBar leave={!watching} list={nowWorking} on={eyed?.id ?? null} data={data} services={services} onPick={(id) => goLive(id, 'menu')} onExit={wholeFarm} />}
      {operator && services.on && !working && !goal && !past && <AskAlerts />}
      {operator && services.on && !working && !goal && !past && !panel && <AskBattery />}
      {operator && panel === 'saida' && <OperatorTanks me={user!.id} places={data.places.filter((p) => p.farmId === data.farmId).map(placeTitle)} list={tanks.list} load={tanks.load} onBack={() => setPanel(null)} />}
      {operator && !goal && !past && !rec && <OperatorHome onHistory={orders.on ? () => setPanel('meu-historico') : undefined} counts={(s) => { const what = countOf(s); return what ? { label: what === 'contar' ? 'Contar' : 'Plantar', open: () => setCounting(s.id) } : undefined; }} street={streetNow()} onChanged={changesOn ? (x) => setChanging({ s: x }) : undefined} askHour={(x) => { if (hours.spans.some((h) => h.servico === x.id && h.pessoa === user!.id && h.situacao === 'aberta')) setHourOf(x); }} onReport={setReporting} kit={kit} trouble={trouble} orderOf={(s) => linked.orderOf?.(s)} on={services.on} me={user!.id} task={task} list={chores} fields={data.fields} crops={data.crops} working={working} selected={selectedId} out={tanks.list.length ? (canEnter(tanks.list, user!.id) ? 'Entrada e saída' : 'Saída') : ''}
        onPick={(s) => pickChore(s, true)} onMark={(s, a) => { if (a === 'inicio' && s.status === 'programado' && isHalted()) return; const go = () => { work.mark(s, a); if (a === 'fim') delivered(s); if (a === 'inicio' && countOf(s)) setCounting(s.id); }; if (a === 'inicio') gear.ask(s, go); else go(); }} onStart={(s) => s.status === 'programado' && isHalted() ? undefined : startJob(s, () => gate.ask(() => { pickChore(s, true); work.start(s); }))} onStop={work.stop} onSay={(s, done, why, at) => { work.say(s, done, why, at); if (done) delivered(s); }} onOut={() => setPanel('saida')} onHerd={sector.both || herdView === 'servicos' ? () => (inHerd ? setHerdView('inicio') : setAsking(true)) : undefined} onAccount={() => setPanel('operador')}
        onWhole={() => { setSheet(false); setTimeout(() => map.current?.fit(fields, route, places), 260); }} onRoute={canNavigate ? navigateTo : undefined} />}
      {handy && !operator && !drawing && !goal && !rec && !past && !other && <PhoneHome nav={sheet ? undefined : phoneNav} onHerd={sector.both && !visitor && !inHerd && !panel ? () => setAsking(true) : undefined} sick={sick}>
        {panel === 'edit' ? <Tools tools={editTools} undo={store.canUndo ? () => undo() : undefined} redo={store.canRedo ? redo : undefined} steps={store.canUndo ? () => { setPanel(null); setStepList(true); } : undefined} onClose={() => setPanel(null)} onDesk={(label, run) => setDesk({ label, run })} />
          : panel === 'menu' ? <MorePage user={user!} logo={logo} items={menuItems} onAccount={() => setPanel('operador')} onDesk={(label, run) => setDesk({ label, run })} onClose={() => setPanel(null)} />
          : visitor ? !sheet && <VisitBar until={user!.venceEm ? until(user!.venceEm) : 'o fim do prazo'} waiting={notes.waiting} />
          : panel === 'hoje' && isPen ? <Over title={farm.name} sub="Curral" onClose={() => setPanel(null)}><PenPanel onTurn={() => { setPanel(null); setTurning({ pen: data.farmId }); }} herd={herd} id={data.farmId} places={places} canDraw={!reader} map={null} onOpen={(t) => openHerd(t)} onPlace={(p) => { setPanel(null); setShowPlaces(true); setSelectedId(p.id); map.current?.fit([], [], [p]); }} tanks={penTanks.length > 0 && <section><h2>Silos e tonéis</h2><div className="silos">{penTanks.map((t) => <TankCard key={t.id} filled={fillOf(t, tanks.stock)} />)}</div></section>} /></Over>
          : panel === 'hoje' && watching ? <Over title="A fazenda hoje" head={nowWorking.length ? <><i className="beat" />Em andamento</> : undefined} link={nowWorking.length ? 'Ver ao vivo' : undefined} onLink={() => goLive(null, 'menu')} onClose={() => setPanel(null)}>
            <Panel live={false} onWhole={wholeFarm} data={data} fields={fields} tanks={{ ...tanks, list: farmTanks }} working={nowWorking} services={services} orders={orders.on ? seasonOrders : undefined} plantingOf={plantingOf} on={eyed?.id} onField={(id) => goLive(id, 'menu')} onCosts={() => { setOrderField(undefined); setPanel('os-custos'); }} onOrders={() => { setOrderField(undefined); setPanel('os'); }} />
            <Recent list={feed} onOpen={() => setPanel('audit')} />
          </Over>
          : watching && close ? <Sheet title={nowWorking.length ? <><i className="beat" />Em andamento</> : 'Nenhuma operação ao vivo no momento'} link="Sair do ao vivo" onLink={wholeFarm}>
            <Panel live onWhole={wholeFarm} data={data} fields={fields} tanks={{ ...tanks, list: farmTanks }} working={nowWorking} services={services} orders={orders.on ? seasonOrders : undefined} plantingOf={plantingOf} on={eyed?.id} onField={(id) => goLive(id, 'menu')} onCosts={() => { setOrderField(undefined); setPanel('os-custos'); }} onOrders={() => { setOrderField(undefined); setPanel('os'); }} />
          </Sheet>
          : openWork && panel !== 'hoje' ? <Sheet title={`Talhão ${selected!.number}`} link="Ver a ficha" onLink={() => setSheet(true)}>{openWork}</Sheet>
          : edits && !isPen && !fields.length && !panel && !sheet ? <div className="opbar visit hint"><span role="status">{store.first ? <><b>Baixando o mapa da fazenda</b><br />Com internet fraca pode demorar. Não precisa mexer.</> : 'Nenhum talhão ainda. Toque no botão laranja e em Desenhar talhão.'}</span></div> : null}
      </PhoneHome>}
      {desk && <DeskNotice label={desk.label} onOpen={desk.run} onClose={() => setDesk(null)} />}
      {past && !drawing && !streets && <div className="recall" role="status"><KindArt kind={past.service.tipo} color={colorOf(past.service, data.crops)} /><span><b>Talhão {data.fields.find((f) => f.id === past.service.campo)?.number}{covers(past.service) && `, ${pct(past.shape.properties?.ruas ? past.shape.properties.percent : (services.list.find((x) => x.id === past.service.id) ?? past.service).feito)} feito`}</b><small>{titleOf(past.service)}, {daysOf(past.service)}{covers(past.service) && '. O que está claro ficou sem passar'}.</small></span>{past.shape.properties?.ruas && services.manage && !narrow && !streets && <button onClick={() => setStreets(past.service)}>Corrigir ruas</button>}<button onClick={() => { setPast(null); setStreets(null); }}>Fechar</button></div>}
      {services.manage && narrow && !handy && !sheet && !drawing && !goal && !past && openWork && <section className="opbar boss"><h3>Talhão {selected!.number}</h3>{openWork}</section>}
      {nowWorking.length > 0 && !handy && !close && (!watching || (narrow && !fresher.length)) && !past && !drawing && !goal && !(narrow && sheet) && <div className="now-working">{nowWorking.slice(0, 4).map((s) => <button key={s.id} onClick={() => goLive(s.id, 'menu')}><KindArt kind={s.tipo} color={colorOf(s, data.crops)} /><b>{data.fields.find((f) => f.id === s.campo)?.number ?? '?'}</b><span>{doneIn(s, s.feito)}</span></button>)}</div>}
      {!narrow && <button className="fold" disabled={busy} aria-expanded={sideOpen} aria-label={sideOpen ? 'Recolher o painel' : 'Abrir o painel'} title={sideOpen ? 'Recolher o painel' : 'Abrir o painel'} onClick={() => fold(sideOpen)}><Icon name={sideOpen ? 'next' : 'back'} /></button>}
      {countJob && countRow && user && <Counter key={countJob.id} s={countJob} number={data.fields.find((f) => f.id === countJob.campo)?.number ?? ''} row={countRow} me={user} gaps={gaps} onClose={() => setCounting(null)} onPause={() => { work.mark(countJob, 'pausa'); setCounting(null); gaps.flush(); }} onDone={() => { work.mark(countJob, 'fim'); setCounting(null); gaps.flush(); }} />}
      {gapRow && tool === 'pan' && !streets && <GapsPanel key={gapRow.set.id} row={gapRow} number={data.fields.find((f) => f.id === gapsAt)?.number ?? ''} gaps={gaps} map={map} save={download} onClose={() => setGapsAt(null)} onReplant={orders.on && canCare(user) ? () => { setFromGaps(gapsAt); setGapsAt(null); setPanel('os-registro'); } : undefined} />}
      {streets && tool === 'pan' && <StreetsPanel key={streets.id} s={streets} number={data.fields.find((f) => f.id === streets.campo)?.number ?? ''} color={streets.tipo === 'colheita' ? '#6f6b66' : colorOf(streets, data.crops)} map={map} live={services.paint[streets.id]} onShape={setStreetShape} onClose={() => { const w = streets; setStreets(null); if (past?.service.id === w.id) recallWork(services.list.find((x) => x.id === w.id) ?? w).catch(() => {}); }} onSaved={services.load} />}
      {tool === 'rows' && <RowsTool key={rowsAt ?? data.farmId} map={map} farm={farm} list={rowPicks} start={rowsAt} onBusy={setRowing} onNotice={(text) => setToast({ text })} ask={(title, text, ok, run) => setDialog({ title, text, ok, run })}
        onSave={(set) => { change((d) => ({ ...d, rows: [...(d.rows ?? []).filter((r) => r.id !== set.id), set] })); setToast({ text: `Linhas do ${data.fields.find((f) => f.id === set.id)?.number} salvas.`, undo: true }); }}
        onClose={() => { const back = rowsAt; setRowsAt(null); setTool('pan'); if (back) setSelectedId(back); }} />}
      <SaveState.Provider value={saving}><aside inert={busy || !sideOpen} className={sheet && !(narrow && drawing) ? 'open' : ''}>
        {narrow && (
          <div className="sheet-bar">
            {roadLine ? <button onClick={() => setRoad(null)}><Icon name="back" />Voltar</button> : selected || place ? <button onClick={() => setSelectedId(null)}><Icon name="back" />{place ? 'Voltar' : 'Culturas'}</button> : <b>Informações</b>}
            <button onClick={() => setSheet(false)}><Icon name="down" />Minimizar</button>
          </div>
        )}
        {!store.saved && <p className="warn">O navegador não está salvando. Baixe um backup em Arquivo antes de fechar.</p>}
        {roadLine ? <RoadForm key={road} farm={farm} line={roadLine} onClose={() => { setRoad(null); if (narrow) setSheet(false); }}
          onSave={(m, thin) => { change((d) => ({ ...d, farms: d.farms.map((f) => (f.id === farm.id ? withWidth(f, roadLine, m, thin) : f)) })); setRoad(null); setSheet(false); setToast({ text: `Esta estrada: ${m.toLocaleString('pt-BR')} m${thin ? ', só a linha vermelha no mapa' : ''}.`, undo: true }); }}
          onAll={(m, thin) => { change((d) => ({ ...d, farms: d.farms.map((f) => (f.id === farm.id ? sameWidth(f, m, thin) : f)) })); setRoad(null); setSheet(false); setToast({ text: `Todos os trajetos com ${m.toLocaleString('pt-BR')} m${thin ? ', só a linha vermelha no mapa' : ''}.`, undo: true }); }} />
        : place ? (viewOnly
          ? <PlaceInfo extra={areaHerd} place={place} onEdit={reader ? undefined : () => setEditing(true)} onClose={narrow ? undefined : () => setSelectedId(null)} onNavigate={canNavigate && !isEdge(place) ? () => navigateTo(place.id) : undefined} />
          : <PlaceForm pen={isPen} extra={areaHerd} key={place.id} place={place} onPatch={(p, tag) => patchPlace(place.id, p, tag)} onReshape={() => { setSheet(false); setTool(isArea(place) ? 'edit' : 'place'); }} onDelete={() => removePlace(place)} onNavigate={canNavigate && !isEdge(place) ? () => navigateTo(place.id) : undefined} onClose={() => setSelectedId(null)} />
        ) : selected && viewOnly ? (
          <FieldInfo extra={folders} edit={reader ? undefined : { form: () => setEditing(true), shape: () => { setSheet(false); setTool('edit'); }, split: () => { setSheet(false); setTool('split'); } }} field={selected} planting={plantingOf(selected)} crop={cropOf(selected)} season={season.name} history={history} onClose={narrow ? undefined : () => setSelectedId(null)} onPrint={onPrint} onNavigate={canNavigate ? () => navigateTo(selected.id) : undefined} />
        ) : selected ? (
          <FieldForm
            key={selected.id + data.seasonId}
            extra={folders} field={selected} planting={plantingOf(selected)} crops={data.crops}
            season={season.name}
            history={history}
            duplicate={fields.some((f) => f.id !== selected.id && f.number === selected.number)}
            older={older && { number: older.number, text: pastText(pastOf(older.id)).join(', ') || 'só o desenho', onSame: () => { change((d) => continueWith(d, older.id, selected.id)); setSelectedId(older.id); setToast({ text: `É o mesmo ${older.number}: o histórico continua.`, undo: true }); }, onOther: () => setNotSame((l) => [...l, selected.id]) }}
            onField={(p, tag) => patchField(selected.id, p, tag)}
            onPlanting={(p, tag) => patchPlanting(selected.id, p, tag)}
            onPrint={onPrint} onNavigate={canNavigate ? () => navigateTo(selected.id) : undefined}
            onClose={() => setSelectedId(null)} onDelete={() => askRemove(selected)}
          />
        ) : isPen ? (
          <PenPanel onTurn={() => setTurning({ pen: data.farmId })} herd={herd} id={data.farmId} places={places} canDraw={!reader} map={mapFold} onOpen={(t) => openHerd(t)} onPlace={(p) => { setShowPlaces(true); setSelectedId(p.id); map.current?.fit([], [], [p]); }}
            tanks={!operator && penTanks.length > 0 && <section><h2>Silos e tonéis</h2><div className="silos">{penTanks.map((t) => <TankCard key={t.id} filled={fillOf(t, tanks.stock)} />)}</div></section>} />
        ) : watching && !handy ? (
          <Panel live={!!close} onWhole={wholeFarm} data={data} fields={fields} tanks={{ ...tanks, list: farmTanks }} working={nowWorking} services={services} orders={orders.on ? seasonOrders : undefined} plantingOf={plantingOf} on={eyed?.id} onField={(id) => { goLive(id, 'menu'); if (narrow) setSheet(false); }} onCosts={() => { setOrderField(undefined); setPanel('os-custos'); }} onOrders={() => { setOrderField(undefined); setPanel('os'); }} />
        ) : <>
          {user?.venceEm && <p className="visit-until">Visita liberada até {until(user.venceEm)}</p>}
          <Fold on={narrow} id="culturas" title="Culturas" sum={`${formatHa(total)} em ${fields.length} ${fields.length === 1 ? 'talhão' : 'talhões'}`} head={<><h2>Culturas</h2><p className="total"><b>{formatHa(total)}</b> em {fields.length} {fields.length === 1 ? 'talhão' : 'talhões'}</p></>}>
            <RowsCard rows={farmRows} cropOf={(id) => { const f = fields.find((x) => x.id === id); return f && cropOf(f); }} />
            <ul className="legend">
              {legend.filter((c) => c.n || newCrops.includes(c.id) || (!narrow && allCrops && c.id !== NO_CROP) || !fields.length).map((c) => (
                <li key={c.id} className={(only && only !== c.id ? 'off ' : '') + (c.n ? '' : 'unused')}>
                  {c.id === NO_CROP ? <i style={{ background: c.color }} /> : (
                    <input type="color" aria-label={`Cor de ${c.name}`} title={reader ? undefined : 'Trocar a cor'} disabled={reader} value={c.color} onChange={(e) => { const color = e.target.value; change((d) => ({ ...d, crops: d.crops.map((x) => (x.id === c.id ? { ...x, color } : x)) }), 'color' + c.id); }} />
                  )}
                  <button aria-pressed={only === c.id} disabled={!c.n} title="Destacar no mapa" onClick={() => setOnly(only === c.id ? null : c.id)}>
                    <span>{rowCrops.has(c.id) && <i className="rt-stripe" style={{ ['--c' as string]: c.color }} />}{c.name}{rowCrops.has(c.id) ? ', com linhas' : ''}</span><span>{c.n ? formatHa(c.ha) : newCrops.includes(c.id) ? 'nova' : ''}</span>
                  </button>
                </li>
              ))}
            </ul>
            {!narrow && fields.length > 0 && idleCrops > 0 && <button className="idle-crops" aria-expanded={allCrops} onClick={() => setAllCrops(!allCrops)}>{allCrops ? 'Esconder as culturas sem área' : idleCrops === 1 ? 'Mostrar a outra cultura' : `Mostrar as outras ${idleCrops} culturas`}</button>}
            <div className="row">
              <button className="desk" onClick={newCrop}>Nova cultura</button>
              {fields.length > 0 && <button onClick={() => setPanel('summary')}>Ver resumo</button>}
              {only && <button onClick={() => setOnly(null)}>Mostrar todas</button>}
            </div>
          </Fold>
          {mapFold}
          {handy && edits && nextDays.length > 0 && <Fold on={narrow} id="proximos" title="Próximos dias" sum={nextDays[0]} head={<h2>Próximos dias</h2>}><ul className="list">{nextDays.map((t) => <li key={t}>{t}</li>)}</ul></Fold>}
          {(narrow || !user) && lists(() => {})}
          {!narrow && user && !fields.length && <p className="empty">{noFields}</p>}
        </>}
      </aside></SaveState.Provider>
      {newer && <div className="newer" role="status"><span>Há uma versão nova.</span><button className="primary" onClick={() => location.reload()}>Atualizar</button></div>}
      {watching && !handy && <Ticker list={feed} onOpen={() => setPanel('audit')} />}

      {user && panel === 'menu' && !handy && <SideMenu user={user} logo={logo} onName={visitor ? undefined : () => setPanel('operador')} items={menuItems} onClose={() => setPanel(null)} />}
      {user && panel === 'account' && <MyAccount user={user} logo={logo} onPassword={() => { setPanel(null); onPassword(); }} onSaved={onAccount} onClose={() => setPanel(null)} />}
      {user && panel === 'team' && <TeamDialog me={user} onClose={() => setPanel(null)} />}
      {user && panel === 'audit' && <Modal title="Auditoria da empresa" onClose={() => setPanel(null)}><Audit me={user} company={{ codigo: user.empresa, nome: user.empresaNome }} /><div className="row"><button onClick={() => setPanel(null)}>Fechar</button></div></Modal>}
      {panel === 'lists' && <Modal wide title="Talhões e áreas" onClose={() => setPanel(null)}><div className="map-lists">{lists(() => setPanel(null), true)}</div></Modal>}
      {release && <UpdateDialog release={release} onClose={() => setRelease(null)} />}
      {panel === 'picker' && <PlacePicker pen={isPen} onPick={(type, area) => { setSelectedId(null); if (type === EDGE) return setPanel('divisa'); if (type === POWER && area) return setPanel('energia'); setPlacing(type); setTool(area ? 'zone' : 'place'); }} onClose={() => setPanel((p) => (p === 'picker' ? null : p))} />}
      {planta && <PlantaDialog input={planta} onClose={() => setPlantaOf(null)} />}
      {panel === 'energia' && !reader && <PowerPicker onClose={() => setPanel(null)} onPick={(area) => { setPanel(null); setPowerArea(area); setPlacing(POWER); setTool('zone'); }} />}
      {panel === 'divisa' && !reader && <DivisaDialog has={!!edge} fields={fields.map((f) => ({ geometry: f.geometry, color: cropOf(f)?.color ?? NO_CROP_COLOR }))} onDraw={() => { setPanel(null); setSheet(false); if (edge) { setShowPlaces(true); setSelectedId(edge.id); setTool('edit'); } else { setPlacing(EDGE); setTool('zone'); } }} onSave={saveEdge} onRemove={() => { setPanel(null); removePlace(edge!); }} onClose={() => setPanel(null)} />}
      {review && <ImportReview same={review.same} fresh={review.fresh.length} onOk={review.go} onClose={() => setReview(null)} />}
      {stepList && <StepsDialog steps={store.steps} onBack={(n) => { setStepList(false); undo(n); }} onClose={() => setStepList(false)} />}
      {panel === 'summary' && <Summary farm={farm.name} season={season.name} legend={legend} fields={fields} plantingOf={plantingOf} herd={watching && herd.on ? { heads: pens.reduce((n, x) => n + countHeads(x.id, herd.animals, herd.lots).total, 0), sick, held: herd.animals.filter((a) => held(a)).length, pens: pens.length } : undefined} onClose={() => setPanel(null)} />}
      {panel === 'uso' && <UsagePanel kit={use} onClose={() => setPanel(null)} />}
      {panel === 'backup' && <BackupDialog map={fields.length ? earth() : undefined} onClose={() => setPanel(null)} />}
      {panel === 'print' && <PrintMapDialog title={farm.name} season={season.name} legend={legend} fields={fields} logo={logo} plantingOf={plantingOf} cropOf={cropOf}
        snapshot={(w, h) => map.current!.snapshot(w, h, fields, showRoute ? route : NO_ROUTE, places.filter((p) => (isEdge(p) ? showEdge : showPlaces)))} onClose={() => setPanel(null)} />}
      {edits && soil.on && panel === 'solo' && <SoilPage company={user!.empresa} data={data} rows={soilRows} reload={soil.reload} first={soilField} onClose={() => setPanel(null)}
        onShow={(id) => { const f = data.fields.find((x) => x.id === id)!; setPanel(null); setGoal(null); if (f.farmId !== data.farmId) store.view({ farmId: f.farmId }); setSelectedId(id); setSheet(narrow); setTimeout(() => map.current?.fit([f])); }} />}
      {edits && hasPlugin(user, 'tv') && panel === 'tv' && <TvDialog user={user!} data={{ ...data, farms: fieldFarms, farmId: isPen ? fieldFarms[0]?.id ?? data.farmId : data.farmId }} code={new URLSearchParams(location.search).get('ligartv') ?? undefined} onClose={() => { setPanel(null); if (LINK_TV) window.history.replaceState(null, '', location.pathname); }} />}
      {soil.on && !edits && panel === 'solo-ver' && soilField && <SoilFolder season={season.name} rows={soilRows} campo={soilField} title={`Talhão ${data.fields.find((f) => f.id === soilField)?.number ?? ''}`} onBack={() => setPanel(null)} />}
      {gate.dialog}{gear.dialog}
      {visitor && handy && !panel && !dialog && !goal && !busy && (touring ?? !tourSeen(user!.id)) && <VisitTour id={user!.id} routed={canNavigate} hasField={fields.length > 0} again={!!touring} onField={(open) => { const f = open ? fields[0] : undefined; setSelectedId(f?.id ?? null); setSheet(!!f); if (f) map.current?.reveal(labelPoint(f.geometry)); }} onClose={() => setTouring(false)} />}
      {visitor && panel === 'anota' && <NoteForm notes={notes} fields={everyField.map((f) => ({ id: f.id, name: [f.number, f.name, cropOf(f)?.name.toLowerCase()].filter(Boolean).join(', ') }))} start={selected?.id} until={user!.venceEm ? whenNote(user!.venceEm) : 'o fim do prazo'} onNote={said} onBack={() => setPanel(null)} />}
      {selected && !visitor && panel === 'anotacoes' && <NotesPage title={`Talhão ${selected.number}`} list={notes.list.filter((n) => n.campo === selected.id)} notes={notes} canKeep={edits} onBack={() => setPanel(null)} />}
      {printing && user && <OrderPaper planta={reportPlan} user={user} order={printing.o} work={printing.w} troubles={linked.troublesOf!(printing.o)} place={printing.o.local ?? `Talhão ${data.fields.find((f) => f.id === printing.o.campo)?.number ?? 'excluído'}`} onClose={() => setPrinting(null)} />}
      {reporting && user && <WorkReportView planta={reportPlan} own={!!operator && !!reporting.ordem && mine.has(reporting.ordem)} troubles={linked.orderOf?.(reporting) && linked.troublesOf!(linked.orderOf(reporting)!)} key={reporting.id} user={user} service={services.list.find((s) => s.id === reporting.id) ?? reporting} order={linked.orderOf?.(reporting)} place={reporting.local ?? `Talhão ${data.fields.find((f) => f.id === reporting.campo)?.number ?? 'excluído'}`} crops={data.crops} onChanged={canCare(user) || edits ? services.load : undefined} onSee={operator ? undefined : (s) => { setReporting(null); setPanel(null); recallWork(s).catch(() => setToast({ text: truth('Não consegui abrir. Verifique a internet e tente de novo.') })); }} onClose={() => setReporting(null)} />}
      {closing && user && <CloseOrder user={user} order={closing} fits={fitsOf(closing)} field={closing.local ?? `Talhão ${data.fields.find((f) => f.id === closing.campo)?.number ?? 'excluído'}`} work={services.list.find((s) => s.ordem === closing.id)} onClose={() => setClosing(null)} onDone={async () => { const o = closing; setClosing(null); setEnded({ title: 'Serviço finalizado', text: `OS ${o.numero}, ${jobName(o)}, ${o.local ?? `talhão ${data.fields.find((f) => f.id === o.campo)?.number ?? 'excluído'}`}. Está guardada no Histórico.`, ordem: o.id }); reloadSeedlings(); await Promise.all([orders.reload(), services.load()]); }} />}
      {ended && <Closed title={ended.title} text={ended.text} onPrint={orders.list.some((o) => o.id === ended.ordem && !o.aberta) ? () => { const o = orders.list.find((x) => x.id === ended.ordem)!; setEnded(null); linked.print!(o); } : undefined} onClose={() => setEnded(null)} />}
      {user && orders.on && (panel === 'os' || panel === 'os-custos') && store.first && !data.fields.length && <Page icon="file" title={panel === 'os' ? 'Histórico de OS' : 'Custos'} back="Mapa" onBack={() => setPanel(null)}><p className="solo-soft" role="status">Baixando o mapa da fazenda. Com internet fraca pode demorar.</p></Page>}
      {user && orders.on && (panel === 'os' || panel === 'os-custos') && !(store.first && !data.fields.length) && <OrdersPage notes={notes.on ? notes : undefined} key={panel} costs={panel === 'os-custos'} data={data} user={user} orders={seasonOrders} every={orders.list} reload={orders.reload} field={orderField} services={linked} soil={soil.on ? soil.rows : undefined} onSoil={(id) => { setSoilField(id); setPanel(edits ? 'solo' : 'solo-ver'); }} onSee={recallWork} onNote={said} onBack={() => setPanel(null)} />}
      {user && orders.on && canCare(user) && panel === 'os-registro' && <RegisterPage key={fromChange?.id ?? fromGaps ?? 'novo'} seed={fromChange ? seedOf(fromChange) : fromGaps ? { campo: fromGaps, tipo: 'Replantio', observacao: '', local: '', hand: true } : undefined} onSeeded={(ordem) => { if (fromGaps) { setFromGaps(null); return; } const c = fromChange; setFromChange(null); if (c && ordem) cloud!.rpc('mudanca_os', { p_id: c.id, p_ordem: ordem }).then(hours.load); if (!ordem) setPanel('horario'); }} spots={tanks.list.map((t) => t.nome)} data={data} user={user} every={orders.list} reload={orders.reload} season={season.name} services={linked} routines={routines} onHistory={handy ? () => { setOrderField(undefined); setPanel('os'); } : undefined} onNote={said} onBack={() => setPanel(null)} />}
      {user && registers && panel === 'os-cadastros' && <Registers user={user} back="Mapa" onBack={() => setPanel(null)} />}
      {canLose && panel === 'perdas' && <LossesPage onBack={() => { setPanel(lossFrom); setLossFrom(null); }} />}
      {user && seesCosts(user) && tanks.on && panel === 'frota' && <Page icon="money" title="Diesel por frota" back="Mapa" onBack={() => setPanel(null)}><FleetCosts /></Page>}
      {user && canCare(user) && panel === 'estoque' && <Stock user={user} orders={new Map(orders.list.map((o) => [o.id, o.numero]))} back="Mapa" onBack={() => setPanel(null)} />}
      {selected && panel === 'servicos-talhao' && <PastWork list={fieldAll} services={linked} crops={data.crops} title={`Talhão ${selected.number}`} season={season.name} number={selected.number} onSee={recallWork} onBack={() => setPanel(null)} />}
      {edits && tanks.on && panel === 'toneis' && <TanksPage onLosses={() => { setLossFrom('toneis'); setPanel('perdas'); }} crops={data.crops.map((c) => c.name)} centers={farms.map((f) => ({ id: f.id, name: f.name, pen: f.tipo === 'curral' }))} here={data.farmId} cattle={withHerd} places={data.places.filter((p) => p.farmId === data.farmId).map(placeTitle)} tanks={tanks} onNote={said} onBack={() => setPanel(null)} />}
      {services.manage && panel === 'servicos' && <ServicesPage onOrder={joined ? newOrder : undefined} data={data} fields={fields} services={linked} planning={planning} onShow={(s) => (s.status === 'andando' && !s.bracal ? goLive(s.id, 'menu') : s.status === 'programado' || s.bracal ? showWork(s.campo) : recallWork(s).catch(() => setToast({ text: truth('Não consegui abrir. Verifique a internet e tente de novo.') })))} onBack={() => setPanel(null)} />}
      {user && panel === 'where' && <Where onTour={visitor && handy ? () => setTouring(true) : undefined} farms={inHerd ? pens : fieldFarms} farmId={data.farmId} sum={(f) => { const of = data.fields.filter((x) => x.farmId === f.id && isHere(data, x.id, data.seasonId)); return f.tipo === 'curral' ? `Curral${herd.on ? `, ${heads(countHeads(f.id, herd.animals, herd.lots).total)}` : ''}` : of.length ? `${of.length} ${of.length === 1 ? 'talhão' : 'talhões'}, ${formatHa(of.reduce((n, x) => n + hectares(x.geometry), 0))}` : 'Nenhum talhão'; }} seasons={isPen ? [] : data.seasons} seasonId={data.seasonId} onFarm={openFarm} onSeason={(id) => store.view({ seasonId: id })} onNewFarm={reader ? undefined : newFarm} onNewSeason={reader || isPen ? undefined : newSeason} onClose={() => setPanel(null)} />}
      {user && panel === 'operador' && <OperatorAccount onHistory={operator && orders.on ? () => setPanel('meu-historico') : undefined} onChanges={operator && hours.changes.some((c) => c.pessoa === user.id) ? () => setPanel('mudancas') : undefined} role={role} onAct={swap && (handy || role) ? () => { setPanel(null); swap(!role); } : undefined} user={user} where={[farm.name, !isPen && data.seasons.find((x) => x.id === data.seasonId)?.name].filter(Boolean).join(', ')} onWhere={() => setPanel('where')} onProfile={() => setPanel('account')} onPassword={() => { setPanel(null); onPassword(); }} onForgot={() => { setPanel(null); setForgot(true); }} onNotices={() => setPanel('notices')} onExit={() => { setPanel(null); signOut(); }} onClose={() => setPanel(null)} />}
      {user && forgot && <div className="over-app"><RecoverForm company={user.empresaNome} known={user} onBack={() => setForgot(false)} /></div>}
      {panel === 'terms' && <TermsDialog onClose={() => setPanel(null)} />}
      {panel === 'novo-mapa' && <NewFarmDialog onCreate={(name, pen) => (pen ? createPen(name) : createFarm(name))} onClose={() => setPanel(null)} />}
      {inHerd && herdView === 'inicio' && user && <HerdHome herd={herd} user={user} pens={pens} areas={herdAreas} box={box} checks={checks} handy={handy || operator} running={working ? `Talhão ${data.fields.find((f) => f.id === workingField)?.number ?? ''}`.trim() : undefined} onSwitch={sector.both ? { to: 'lavoura', run: () => setAsking(true) } : undefined} onMap={operator ? undefined : penMap} onOpen={openHerd} onTurn={(pen, who) => setTurning({ pen, from: who ? areaOf(who, herd.lots) : undefined, who })} onMenu={operator ? undefined : () => setPanel('menu')} onAccount={() => setPanel('operador')} onNote={said}
        jobs={operator ? chores.length : 0} onJobs={() => setHerdView('servicos')} trouble={trouble} onAddPen={herd.manage ? () => setPanel('novo-curral') : undefined} onSpot={herd.manage ? (x) => change((d) => ({ ...d, spots: [...(d.spots ?? []), x] })) : undefined} tanks={operator ? (tanks.list.length ? { label: canEnter(tanks.list, user.id) ? 'Entrada e saída de tonel' : 'Saída de tonel', run: () => setPanel('saida') } : undefined) : tanks.on ? { label: 'Silos e tonéis', run: () => setPanel('toneis') } : undefined} />}
      {inHerd && herdView === 'inicio' && handy && !operator && panel === 'menu' && <MorePage user={user!} logo={logo} items={menuItems} onAccount={() => setPanel('operador')} onDesk={(label, run) => setDesk({ label, run })} onClose={() => setPanel(null)} />}
      {!inHerd && operator && box.items.length > 0 && !panel && <button className="kept-chip" onClick={() => { flush(); }}><Icon name="sync" />{box.items.length} para enviar</button>}
      {operator && hours.on && !hourOf && !changing && !panel && <OperatorHours me={user!.id} kit={hours} mine={chores} fields={data.fields} working={working?.service} starting={starting} old={working ? undefined : chores.find((x) => unanswered(x, user!.id, farmNow().day))} later={work.later} onStarted={() => setStarting(null)} onStop={work.stop} onTrouble={() => setTroubled(true)} />}
      {troubled && trouble && <OpenOccurrence about="" machines={trouble.machines} machine={null} phones={trouble.phones} onSend={(o) => { trouble.onOpen(o); setTroubled(false); }} onClose={() => setTroubled(false)} />}
      {hourOf && (() => { const x = hours.spans.find((h) => h.servico === hourOf.id && h.pessoa === user!.id && h.situacao === 'aberta'); return x ? <AskHour s={hourOf} span={x} onSkip={() => setHourOf(null)} onSave={(p_fim) => { work.later(`hora:${x.servico}:${x.dia}`, 'hora_informar', { p_servico: x.servico, p_dia: x.dia, p_fim }); setHourOf(null); }} /> : null; })()}
      {changing && operator && <ChangeForm s={changing.s ?? chores.find((x) => x.status === 'andando')} fields={fields} chiefs={mainPeople} onClose={() => setChanging(null)} onSend={(x) => { const id = crypto.randomUUID(), s = changing.s ?? working?.service; if (working) work.stop(); work.later(`muda:${id}`, 'mudanca_avisar', { p_id: id, p_servico: s?.id ?? null, p_quem: x.quem, p_o_que: x.oque, p_campo: x.campo, p_onde: x.onde, p_em: new Date().toISOString() }); setChanging(null); setToast({ text: 'Avisado. Pode começar: não precisa esperar resposta.' }); }} />}
      {operator && user && orders.on && panel === 'meu-historico' && <OrdersPage mine data={data} user={user} orders={NO_ORDERS} every={orders.list.filter((o) => !o.aberta && mine.has(o.id))} reload={orders.reload} services={linked} onNote={said} onBack={() => setPanel(null)} />}
      {operator && panel === 'mudancas' && <MyChanges list={hours.changes.filter((c) => c.pessoa === user!.id)} onEnd={(c) => { work.later(`fim:${c.id}`, 'mudanca_terminou', { p_id: c.id, p_em: new Date().toISOString() }); setPanel(null); setToast({ text: 'Anotado.' }); }} onClose={() => setPanel(null)} />}
      {boss && hours.on && panel === 'horario' && <HoursPage kit={hours} farms={[...fieldFarms, ...pens]} fields={data.fields} services={services.list} orders={orders.list} troubles={occ.list} people={workers} me={user!.id} onNote={said} onOrder={(c) => { setFromChange(c); setPanel('os-registro'); }} onBack={() => setPanel(null)} />}
      {asking && <SectorAsk to={sector.other} running={working ? `O serviço do talhão ${data.fields.find((f) => f.id === workingField)?.number ?? ''}` : undefined} onGo={() => goSector(sector.other)} onClose={() => setAsking(false)} />}
      {panel === 'novo-curral' && <NewPen onCreate={createPen} onClose={() => setPanel(null)} />}
      {herd.on && panel === 'pecuaria' && <HerdPage back={herdView === 'mapa' ? 'Mapa' : 'Início'} cow={cow} queue={box.items} key={herdTab + (herdGoal ?? '') + (cow ?? '')} herd={herd} pens={pens} first={herdPen ?? data.farmId} tab={herdTab} goal={herdGoal} places={herdAreas} company={user!.empresaNome} onTurn={(from, who) => setTurning({ pen: who?.curral ?? herdPen ?? (isPen ? data.farmId : pens[0].id), from, who })} tanksOn={hasPlugin(user, 'toneis')} onPen={(id) => openFarm(id)} onNote={said} onBack={() => setPanel(null)} />}
      {turning && <TurnDialog herd={herd} pen={turning.pen} places={herdAreas} from={turning.from} who={turning.who} onClose={() => setTurning(null)} onDone={(t, text) => {
        // com o mapa do curral aberto, mostra os animais andando
        const both = data.places.filter((p) => p.id === t.de || p.id === t.para);
        setPanel(null); setToast({ text });
        if (herdView !== 'mapa' || both.length < 2) return;
        setSheet(false); setSelectedId(null); setTool('pan'); setShowPlaces(true);
        if (t.curral !== data.farmId) store.view({ farmId: t.curral });
        setTimeout(() => { map.current?.fit([], [], both, 700); herd.showTurn(t); }, 120);
      }} />}
      {panel === 'registry' && <Registry onUndo={() => { store.undo(); }} main={user?.principal ?? mainFarm(data) ?? ''} onRename={(id, name) => { change((d) => ({ ...d, farms: d.farms.map((f) => (f.id === id ? { ...f, name } : f)) })); setToast({ text: `Agora se chama ${name}.`, undo: true }); }} herd={withHerd} data={shownData} archived={data.farms.filter((f) => !farmAlive(f))} onRestore={(id) => { change((d) => setFarmArchived(d, id, false)); setToast({ text: `${data.farms.find((f) => f.id === id)?.name} voltou, com tudo guardado.`, undo: true }); }} recorded={recorded} change={change} onNewFarm={() => { setPanel(null); setTimeout(newFarm); }} onOpenFarm={(id) => { setPanel(null); openFarm(id); }} onDeleteFarm={(id) => { setPanel(null); deleteFarm(id); }} onClose={() => setPanel(null)} />}
      {store.unsent && <AskDialog title="Você tem mudanças que não foram enviadas" text="Agora só o Escritório grava nos mapas. Baixe o arquivo com as suas mudanças e passe a quem é do Escritório, que pode importar em Arquivo." ok="Baixar" run={() => download('mudancas-nao-enviadas.json', 'application/json', JSON.stringify(store.unsent))} onClose={store.forgetUnsent} />}
      {store.guest && !isApp && !user?.trocarSenha && <AskDialog title="Levar seus desenhos?" text={`Talhões desenhados na demonstração deste navegador: ${store.guest.fields.length}. Eles podem ir para ${user?.empresaNome}.`} ok="Levar para a empresa" run={() => store.adoptGuest()} onClose={store.skipGuest} />}
      {dialog && <AskDialog key={dialog.title} {...dialog} onClose={() => setDialog(null)} />}
    </div>
    </PageNav>
  );
}

/** Um toque faz a ação; segurar, ou o botão direito, abre a lista. */
function HoldButton({ onClick, onHold, children, ...p }: { disabled?: boolean; title: string; onClick: () => void; onHold?: () => void; children: ReactNode }) {
  const timer = useRef(0), held = useRef(false), stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  return <button {...p} onPointerDown={(e) => { held.current = false; if (e.button || !onHold) return; timer.current = window.setTimeout(() => { held.current = true; onHold(); }, 550); }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
    onContextMenu={(e) => { if (!onHold) return; e.preventDefault(); stop(); if (!held.current) onHold(); held.current = true; }} onClick={() => { if (held.current) { held.current = false; return; } onClick(); }}>{children}</button>;
}

/** Parte do painel que no celular fica recolhida, só com o total, e abre no toque. O aparelho lembra a escolha. */
function Fold({ on, id, title, sum, head, children }: { /** No computador fica tudo aberto, como sempre. */ on: boolean; id: string; title: string; sum: string; head: ReactNode; children: ReactNode }) {
  const key = `syncronag-maps:aberto:${id}`;
  const [open, setOpen] = useState(() => read(key) === true);
  if (!on) return <section>{head}{children}</section>;
  return (
    <section className="foldable">
      <h2><button aria-expanded={open} onClick={() => { setOpen(!open); write(key, !open); }}><span>{title}<small>{sum}</small></span><Icon name="down" /></button></h2>
      {open && children}
    </section>
  );
}

function AskDialog({ title, label, value = '', text, ok, run, alt, stay, bad, mute, onClose }: Dialog & { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [v, setV] = useState(value);
  const [quiet, setQuiet] = useState(false), wrong = label && v.trim() ? bad?.(v) : '';
  useEffect(() => { ref.current?.showModal(); if (document.activeElement?.classList.contains('modal-x')) ref.current?.querySelector<HTMLElement>('form button')?.focus(); }, []);
  // fecha antes de agir: a ação pode abrir outra pergunta
  const go = (fn: () => void) => { if (mute && quiet) write(mute, true); onClose(); fn(); };
  return (
    <dialog ref={ref} onCancel={onClose}>
      <header><h2>{title}</h2><button type="button" className="modal-x" aria-label="Fechar" onClick={onClose}><Icon name="close" /></button></header>
      <form onSubmit={(e) => { e.preventDefault(); if (label && (!v.trim() || wrong)) return; go(() => run(v.trim())); }}>
        {text && <p>{text}</p>}
        {label && <label>{label}<input autoFocus required maxLength={60} value={v} onChange={(e) => setV(e.target.value)} /></label>}
        {wrong && <p className="warn" role="alert">{wrong}</p>}
        {mute && <label className="check"><input type="checkbox" checked={quiet} onChange={(e) => setQuiet(e.target.checked)} />Não mostrar de novo</label>}
        {stay ? <div className="choices">{alt && <button className="primary">{ok}</button>}<button type="button" className={alt ? undefined : 'primary'} onClick={onClose}>{stay}</button>{alt ? <button type="button" onClick={() => go(alt.run)}>{alt.label}</button> : <button>{ok}</button>}</div>
          : <div className="row"><button className="primary">{ok}</button>{alt && <button type="button" onClick={() => go(alt.run)}>{alt.label}</button>}<button type="button" onClick={onClose}>Cancelar</button></div>}
      </form>
    </dialog>
  );
}
