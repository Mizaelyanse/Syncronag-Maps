// Só a tela da TV, para navegador antigo de televisão. public/compat.js chama este arquivo quando o normal não abre.
import { plainPost } from './remendos';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../styles.css';
import { createRoot } from 'react-dom/client';
import { TvScreen } from './TvScreen';

// antes do Chrome 80 não existe worker em módulo; o arquivo do mapa, aqui, é comum
const Plain = window.Worker;
plainPost(Plain.prototype);
window.Worker = function (url: string | URL) { return new Plain(url); } as unknown as typeof Worker;
// até o Chrome 76 não se sabe a altura da letra, e os números dos talhões não saem: vai a medida aproximada
for (const kind of ['CanvasRenderingContext2D', 'OffscreenCanvasRenderingContext2D']) {
  const proto = (window as any)[kind]?.prototype, measure = proto?.measureText;
  if (!measure || (typeof TextMetrics !== 'undefined' && 'actualBoundingBoxAscent' in TextMetrics.prototype)) continue;
  proto.measureText = function (this: CanvasRenderingContext2D, text: string) {
    const { width } = measure.call(this, text), size = parseFloat(this.font.match(/([\d.]+)px/)?.[1] ?? '16');
    return { width, actualBoundingBoxLeft: 0, actualBoundingBoxRight: width, actualBoundingBoxAscent: size * 0.8, actualBoundingBoxDescent: size * 0.22 };
  };
}
// até o Chrome 83 o espaço entre itens em linha não existe: tv.css põe margem no lugar
const probe = document.createElement('div');
probe.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute';
probe.append(document.createElement('div'), document.createElement('div'));
document.body.append(probe);
if (probe.scrollHeight !== 1) document.documentElement.classList.add('no-gap');
probe.remove();
(window as any).__pronto = true;
createRoot(document.getElementById('root')!).render(<TvScreen />);
