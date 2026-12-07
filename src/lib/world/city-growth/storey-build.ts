import { convexHull, type Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import type { Part } from '../../core/object';
import {
	buildHouse,
	createHouseDocument,
	createHousePolygonContext,
	type HouseDocument,
	type StyleId
} from '../house';

type StoreyPrism = Extract<Part['shape'], { kind: 'prism' }>;
type DatedStorey = Readonly<{ id: string; shape: StoreyPrism }>;
type PrismPart = Extract<HouseDocument['parts'][number], { id: `prism-${number}` }>;

/** Builds one occupied building prefix through the house engine. World-meter prisms are
 * authored in construction order. Appending a storey keeps the earlier body and part IDs;
 * coincident floors and roofs provide compression bearings above the shared ground datum. */
export function buildDatedStoreys(storeys: readonly DatedStorey[], style: StyleId, seed: number) {
	const { shape: first } = required(storeys[0], 'first dated storey');
	const datumZ = Math.min(...storeys.map(({ shape }) => shape.base));
	const height = Math.max(...storeys.map(({ shape }) => shape.top)) - datumZ;
	const levelHeightM = Math.max(...storeys.map(({ shape }) => shape.top - shape.base));
	const at = first.polygon[0];
	const toLocal = ([x, y]: Vec2): Vec2 => [x - at[0], y - at[1]];
	const footprint = convexHull(storeys.flatMap(({ shape }) => shape.polygon.map(toLocal)));
	const parts = storeys.map(({ shape }, index): PrismPart => ({
		kind: 'mass',
		id: `prism-${index + 1}`,
		options: {
			type: 'prism',
			role: shape.base === datumZ ? 'base' : 'wing',
			outlineM: convexHull(shape.polygon.map(toLocal)),
			elevationM: shape.base - datumZ,
			heightM: shape.top - shape.base
		}
	}));
	const document: HouseDocument = {
		...createHouseDocument({
			seed,
			settings: {
				site: { kind: 'polygon', at, footprint },
				typology: 'row',
				base: 'authored',
				style,
				height
			}
		}),
		parts,
		addedPartCountsByType: { prism: parts.length }
	};
	const build = buildHouse(
		document,
		createHousePolygonContext(document, {
			sizing: { datumZ, levelHeightM, maxLevels: Math.ceil(height / levelHeightM) }
		})
	);
	const bodies = new Map(build.geometry.bodies.map((body) => [body.id, body]));
	const byStorey = new Map(
		storeys.map(({ id, shape }, index) => {
			const bodyId = parts[index].id;
			const { footprintM } = required(bodies.get(bodyId), 'built dated storey ' + id);
			return [
				id,
				{
					bodyId,
					shape: Object.freeze({
						...shape,
						polygon: Object.freeze(footprintM.map((point) => Object.freeze(point)))
					})
				}
			] as const;
		})
	);
	return { document, build, byStorey };
}
