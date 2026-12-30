import type * as maplibregl from 'maplibre-gl';
import type { Feature, Position } from 'geojson';

export type SketchOptions = {
  /** Contorno fechado (talhão), linha aberta ou um ponto só, mostrado com o símbolo `icon`. */
  shape: 'polygon' | 'line' | 'point';
  icon?: string;
  /** Contorno sem preencher: a divisa é só linha. */
  hollow?: boolean;
  color: string;
  points: Position[];
  /** Clique no mapa acrescenta um ponto. */
  append: boolean;
  /** Pontos podem ser arrastados, criados no meio de um lado e apagados com o botão direito. */
  drag: boolean;
  /** Ajusta ou recusa (null) um ponto novo. */
  accept?: (p: Position, points: Position[]) => Position | null;
  onChange: (points: Position[]) => void;
  /** No toque: um ponto foi escolhido, ou deixou de ser. */
  onPick?: (picked: boolean) => void;
};

/** Desenho sobre o mapa. Nunca termina sozinho: quem salva é o botão da tela. */
export class Sketch {
  points: Position[];
  private cursor: Position | null = null;
  private dragging = -1;
  /** Ponto tocado por último, que o botão da tela pode apagar. */
  private picked = -1;
  /** Hora do último toque: o navegador repete o toque como se fosse mouse, e isso não pode contar duas vezes. */
  private touched = 0;
  private off: (() => void)[] = [];
  /** Como o desenho estava antes de cada mudança, e o que foi desfeito. */
  private trail: Position[][] = [];
  private ahead: Position[][] = [];
  private last: Position[];

  constructor(private map: maplibregl.Map, private o: SketchOptions) {
    this.points = [...o.points];
    this.last = [...o.points];
    const on = (type: any, fn: (e: maplibregl.MapMouseEvent) => void) => {
      map.on(type, fn);
      this.off.push(() => map.off(type, fn));
    };
    map.doubleClickZoom.disable();
    on('click', (e) => this.click(e));
    on('mousedown', (e) => this.down(e));
    on('mousemove', (e) => this.move(e));
    on('mouseup', () => { if (this.dragging >= 0) { this.dragging = -1; this.changed(); } });
    on('touchstart', (e) => this.touch(e as any));
    on('touchmove', (e) => { if (this.dragging >= 0) { e.preventDefault(); this.touched = Date.now(); this.pick(-1); this.points[this.dragging] = [e.lngLat.lng, e.lngLat.lat]; this.draw(); } });
    for (const end of ['touchend', 'touchcancel']) on(end, () => { this.touched = Date.now(); if (this.dragging >= 0) { this.dragging = -1; this.changed(); } });
    on('mouseout', () => { this.cursor = null; this.draw(); });
    on('contextmenu', (e) => {
      // segurar o dedo num ponto, para arrastar, não é pedir para apagar
      if (this.byTouch()) return;
      const i = this.at(e.point);
      if (o.drag && i >= 0 && this.points.length > (o.append ? 0 : 3)) { this.points.splice(i, 1); this.changed(); }
    });
    this.draw();
  }

  private byTouch() { return Date.now() - this.touched < 1200; }
  private pick(i: number) {
    if (i === this.picked) return;
    this.picked = i;
    this.o.onPick?.(i >= 0);
  }

  /** O dedo encostou: em cima de um ponto, arrasta em vez de mover o mapa. */
  private touch(e: maplibregl.MapTouchEvent) {
    this.touched = Date.now();
    this.cursor = null;
    if (!this.o.drag || e.points.length !== 1) { this.dragging = -1; return; }
    let i = this.at(e.point);
    if (i < 0) {
      const m = this.middles(), k = this.hit(m, e.point, 20);
      if (k < 0) return this.pick(-1);
      this.points.splice(k + 1, 0, m[k]);
      i = k + 1;
    }
    e.preventDefault();
    this.dragging = i;
    this.pick(this.o.shape !== 'point' && this.points.length > (this.o.append ? 0 : 3) ? i : -1);
    this.draw();
  }

  removePicked() {
    if (this.picked < 0) return;
    this.points.splice(this.picked, 1);
    this.pick(-1);
    this.changed();
  }

  undo() { this.back(this.trail, this.ahead); }
  redo() { this.back(this.ahead, this.trail); }
  get canUndo() { return this.trail.length > 0; }
  get canRedo() { return this.ahead.length > 0; }
  private back(from: Position[][], to: Position[][]) {
    const p = from.pop();
    if (!p) return;
    this.pick(-1);
    to.push(this.last);
    this.points = [...p];
    this.last = [...p];
    this.o.onChange([...p]);
    this.draw();
  }

  stop() {
    this.off.forEach((f) => f());
    this.map.doubleClickZoom.enable();
    this.map.getCanvas().style.cursor = '';
    this.source()?.setData({ type: 'FeatureCollection', features: [] });
  }

  private source() { return this.map.getSource('sketch') as maplibregl.GeoJSONSource | undefined; }
  private changed() {
    this.trail = [...this.trail.slice(-99), this.last];
    this.ahead = [];
    this.last = [...this.points];
    this.o.onChange([...this.points]);
    this.draw();
  }

  private hit(list: Position[], p: maplibregl.Point, radius: number) {
    let best = -1, min = radius;
    list.forEach((q, i) => {
      const s = this.map.project(q as [number, number]);
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d < min) { min = d; best = i; }
    });
    return best;
  }
  private at(p: maplibregl.Point) { return this.hit(this.points, this.o.shape === 'point' ? p.add(new (p.constructor as any)(0, 22)) : p, (this.o.shape === 'point' ? 24 : 11) * (this.byTouch() ? 2 : 1)); }

  /** Meio de cada lado. No desenho novo, o lado que fecha o contorno ainda não conta. */
  private middles(): Position[] {
    const n = this.points.length;
    if (!this.o.drag || n < 2) return [];
    const sides = this.o.shape === 'polygon' && !this.o.append ? n : n - 1;
    return Array.from({ length: sides }, (_, i) => {
      const a = this.points[i], b = this.points[(i + 1) % n];
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    });
  }

  private click(e: maplibregl.MapMouseEvent) {
    // em cima de um ponto existente não acontece nada, nem no primeiro
    if (!this.o.append || (this.o.drag ? this.at(e.point) : this.hit(this.points.slice(-1), e.point, 6)) >= 0) return;
    const p: Position = [e.lngLat.lng, e.lngLat.lat];
    const ok = this.o.accept ? this.o.accept(p, this.points) : p;
    if (!ok) return;
    if (this.o.shape === 'point') this.points = [ok];
    else this.points.push(ok);
    this.changed();
  }

  private down(e: maplibregl.MapMouseEvent) {
    if (!this.o.drag || e.originalEvent.button !== 0 || this.byTouch()) return;
    let i = this.at(e.point);
    if (i < 0) {
      const m = this.middles(), k = this.hit(m, e.point, 9);
      if (k < 0) return;
      this.points.splice(k + 1, 0, m[k]);
      i = k + 1;
    }
    e.preventDefault();
    this.dragging = i;
  }

  private move(e: maplibregl.MapMouseEvent) {
    if (this.byTouch()) return;
    const p: Position = [e.lngLat.lng, e.lngLat.lat];
    this.cursor = p;
    if (this.dragging >= 0) this.points[this.dragging] = p;
    const over = this.o.drag && (this.at(e.point) >= 0 || this.hit(this.middles(), e.point, 9) >= 0);
    this.map.getCanvas().style.cursor = over ? 'move' : this.o.append ? 'crosshair' : '';
    this.draw();
  }

  private draw() {
    const { shape, color, append, icon } = this.o, pts = this.points, n = pts.length;
    const f: Feature[] = [];
    const add = (role: string, geometry: any) => f.push({ type: 'Feature', properties: { role, color }, geometry });
    if (shape === 'point') {
      if (n) f.push({ type: 'Feature', properties: { role: 'pin', icon }, geometry: { type: 'Point', coordinates: pts[0] } });
      this.source()?.setData({ type: 'FeatureCollection', features: f });
      return;
    }
    if (shape === 'polygon' && !this.o.hollow && n > 2) add('fill', { type: 'Polygon', coordinates: [[...pts, pts[0]]] });
    if (n > 1) add('line', { type: 'LineString', coordinates: shape === 'polygon' && !append ? [...pts, pts[0]] : pts });
    if (append && this.cursor && n && this.dragging < 0) add('next', { type: 'LineString', coordinates: [pts[n - 1], this.cursor, ...(shape === 'polygon' && n > 1 ? [pts[0]] : [])] });
    for (const p of this.middles()) add('middle', { type: 'Point', coordinates: p });
    pts.forEach((p, i) => f.push({ type: 'Feature', properties: { role: 'point', color, picked: i === this.picked }, geometry: { type: 'Point', coordinates: p } }));
    this.source()?.setData({ type: 'FeatureCollection', features: f });
  }
}
