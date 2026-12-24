import type * as maplibregl from 'maplibre-gl';
import type { Feature, Position } from 'geojson';

export type SketchOptions = {
  /** Contorno fechado (talhão), linha aberta ou um ponto só, mostrado com o símbolo `icon`. */
  shape: 'polygon' | 'line' | 'point';
  icon?: string;
  color: string;
  points: Position[];
  /** Clique no mapa acrescenta um ponto. */
  append: boolean;
  /** Pontos podem ser arrastados, criados no meio de um lado e apagados com o botão direito. */
  drag: boolean;
  /** Ajusta ou recusa (null) um ponto novo. */
  accept?: (p: Position, points: Position[]) => Position | null;
  onChange: (points: Position[]) => void;
};

/** Desenho sobre o mapa. Nunca termina sozinho: quem salva é o botão da tela. */
export class Sketch {
  points: Position[];
  private cursor: Position | null = null;
  private dragging = -1;
  private off: (() => void)[] = [];

  constructor(private map: maplibregl.Map, private o: SketchOptions) {
    this.points = [...o.points];
    const on = (type: any, fn: (e: maplibregl.MapMouseEvent) => void) => {
      map.on(type, fn);
      this.off.push(() => map.off(type, fn));
    };
    map.doubleClickZoom.disable();
    on('click', (e) => this.click(e));
    on('mousedown', (e) => this.down(e));
    on('mousemove', (e) => this.move(e));
    on('mouseup', () => { if (this.dragging >= 0) { this.dragging = -1; this.changed(); } });
    on('mouseout', () => { this.cursor = null; this.draw(); });
    on('contextmenu', (e) => {
      const i = this.at(e.point);
      if (o.drag && i >= 0 && this.points.length > (o.append ? 0 : 3)) { this.points.splice(i, 1); this.changed(); }
    });
    this.draw();
  }

  undo() {
    if (!this.points.length) return;
    this.points.pop();
    this.changed();
  }

  stop() {
    this.off.forEach((f) => f());
    this.map.doubleClickZoom.enable();
    this.map.getCanvas().style.cursor = '';
    this.source()?.setData({ type: 'FeatureCollection', features: [] });
  }

  private source() { return this.map.getSource('sketch') as maplibregl.GeoJSONSource | undefined; }
  private changed() { this.o.onChange([...this.points]); this.draw(); }

  private hit(list: Position[], p: maplibregl.Point, radius: number) {
    let best = -1, min = radius;
    list.forEach((q, i) => {
      const s = this.map.project(q as [number, number]);
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d < min) { min = d; best = i; }
    });
    return best;
  }
  private at(p: maplibregl.Point) { return this.hit(this.points, this.o.shape === 'point' ? p.add(new (p.constructor as any)(0, 22)) : p, this.o.shape === 'point' ? 24 : 11); }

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
    if (!this.o.drag || e.originalEvent.button !== 0) return;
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
    if (shape === 'polygon' && n > 2) add('fill', { type: 'Polygon', coordinates: [[...pts, pts[0]]] });
    if (n > 1) add('line', { type: 'LineString', coordinates: shape === 'polygon' && !append ? [...pts, pts[0]] : pts });
    if (append && this.cursor && n && this.dragging < 0) add('next', { type: 'LineString', coordinates: [pts[n - 1], this.cursor, ...(shape === 'polygon' && n > 1 ? [pts[0]] : [])] });
    for (const p of this.middles()) add('middle', { type: 'Point', coordinates: p });
    pts.forEach((p) => add('point', { type: 'Point', coordinates: p }));
    this.source()?.setData({ type: 'FeatureCollection', features: f });
  }
}
