import { defaults } from '../../../config/tectonic-studies';
import { bodyPlacementDefaults } from '../../domain/module-body';
import { readGridPort } from './tectonic-grid';
import { south, west } from './tectonic-parts';
import type { TectonicRecipe } from './tectonic-run';
import type { Bay, TectonicSite } from './tectonic-site';

export const layeredBounds = /* Exact arithmetic: integer th-14 fixture address bounds. */ [
	-2, 2
] as const;
const inner = /* Exact arithmetic: integer upper-band bounds. */ [-1, 2] as const;
const crown = /* Exact arithmetic: integer crown bounds. */ [0, 2] as const;
const recess = /* Exact arithmetic: integer central foundation mask bounds. */ [-1, 1] as const;
const piers = /* Exact arithmetic: every other original bay in the plinth. */ [-2, 0, 2] as const;
const [plinth, band, upper] = ['plinth', 'band', 'upper'] as const;
const baseCount = /* Exact arithmetic: baseline th-14 plinth level count. */ 2;
const bandCount = /* Exact arithmetic: baseline th-14 band level count. */ 3;

const interval = ([start, end]: readonly [number, number]) =>
	Array.from({ length: end - start + 1 }, (_, step) => start + step);
export const baySquare = (bay: readonly [number, number]) => product(interval(bay));
const product = (indices: readonly number[]) =>
	indices.flatMap((x) => indices.map((y): Bay => [x, y]));

export function readLayeredTile(bay: Bay, level: number) {
	const [x, y] = bay;
	const inside = ([a, b]: readonly [number, number]) => x >= a && x <= b && y >= a && y <= b;
	if (level === 0)
		return inside(recess) || (piers.some((p) => p === x) && piers.some((p) => p === y))
			? plinth
			: 'air';
	if (level < baseCount) return plinth;
	if (level < baseCount + bandCount) return inside(inner) ? band : 'air';
	const bounds = level === defaults.stairProofStoreys - 1 ? crown : inner;
	return inside(bounds) ? upper : 'air';
}

export function layeredStair(site: TectonicSite): TectonicRecipe {
	const bays = baySquare(layeredBounds);
	const levels = defaults.stairProofStoreys;
	const occupancy = new Map(
		Array.from({ length: levels }, (_, level) =>
			bays.flatMap((bay) => {
				const tile = readLayeredTile(bay, level);
				return tile === 'air' ? [] : [[site.cell(bay, level), tile] as const];
			})
		).flat()
	);
	const stops = /* Exact arithmetic: baseline th-14 zigzag landing bay and level addresses. */ [
		[[2, -1], 4, south],
		[[-1, -1], 2, west],
		[[-1, 2], 4, west]
	] as const;
	return {
		occupancy,
		bodyPlacements: [plinth, band, upper].map((body) => ({ ...bodyPlacementDefaults, body })),
		stair: {
			id: 'band-zigzag',
			figure: 'zigzag',
			rail: false,
			stops: stops.map(([bay, level, direction]) => ({
				...readGridPort(site, occupancy, band, bay, level, direction),
				at: 'top'
			}))
		}
	};
}
