import { hectares } from '../geo';
import type { RowField } from '../linhas/book';
import { summaryOf } from '../linhas/book';
import { lengthOf, plane } from '../linhas/rows';
import { plantingAt } from '../planting';
import type { Data, Field } from '../types';
import { widthOf } from '../width';
import type { PlantaInput } from './sheet';

const n = (v: number, d = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }), day = (v?: string) => v?.split('-').reverse().join('/') ?? '';
/** Junta o que o sistema sabe do talhão, na safra aberta. Custo e salário nunca vão para o papel. */
export function plantaInput(d: Data, field: Field, x: { rows?: RowField; planted?: number; /** Último serviço feito, já escrito. */ last?: string; here: Field[] }, today = new Date()): PlantaInput {
  const farm = d.farms.find((f) => f.id === field.farmId)!, season = d.seasons.find((s) => s.id === d.seasonId), p = plantingAt(d, field.id, d.seasonId), crop = d.crops.find((c) => c.id === p.cropId), ha = hectares(field.geometry), { to } = plane(field.geometry.coordinates[0][0]), route = farm.route ?? [], sum = x.rows && summaryOf(x.rows);
  return {
    field, farm: farm.name, season: season?.name.replace(/^safra\s+/i, '') ?? '', ha, crop: crop?.name, rows: x.rows, route, widths: route.map((l) => widthOf(farm, l)), others: x.here.filter((f) => f.id !== field.id), places: d.places.filter((q) => q.farmId === field.farmId), day: today.toLocaleDateString('pt-BR'),
    facts: [['Cultura', crop?.name ?? 'Sem cultura'], ['Variedade', p.variety ?? ''], ['Situação', p.status ?? ''], ['Plantio', day(p.planted)], ['Colheita', day(p.harvest)], ['Solo', field.soil], ['Área', `${n(ha, 2)} ha`], ['Perímetro', `${n(lengthOf(field.geometry.coordinates[0].map(to)))} m`],
      ['Linhas', sum ? `${n(sum.rows)}, a cada ${n(x.rows!.set.dist, 2)} m` : ''], ['Mudas que cabem', sum ? `${n(sum.plants)}, a cada ${n(x.rows!.set.pes, 2)} m` : ''], ['Mudas plantadas', x.planted ? n(x.planted) : ''], ['Último serviço', x.last ?? '']],
  };
}
