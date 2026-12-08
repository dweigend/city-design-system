import { required } from '../../core/invariant';
import { Random } from '../../core/random';
import { readCellHops, readStoreyKey } from '../../domain/cell-space';
import { createDatedPrism, createPrismRun, type Construction, type StoreyPlanes } from './building';
import type { Burgage } from './burgage';
import type { CityGrowthPart } from './types';

export function readBurgageGround({ placed, frontId, rearId, groundByCell }: Burgage) {
	const front = required(groundByCell.get(frontId), 'front wing ground');
	const rear = required(groundByCell.get(rearId), 'rear wing ground');
	return Math.max(placed.space.baseZ, front.highest, rear.highest);
}

/** Constructs the selected cells as dated storeys. The event window's first floor is reserved
 * before applying the era's cell-hop setback and seeded upper-floor porosity. */
export function createCellConstruction(
	buildingId: string,
	burgage: Burgage,
	planes: StoreyPlanes,
	datumIndex: number,
	storeyCount: number,
	useByCell: ReadonlyMap<string, CityGrowthPart['use']>,
	construction: Construction
): readonly CityGrowthPart[] {
	const { space } = burgage.placed;
	const depth = construction.era.setbackDepth ?? 0;
	const ratio = construction.era.porosityRatio ?? 0;
	const front = space.cells.filter(({ sides }) => sides.some(({ frontage }) => frontage));
	const hops = readCellHops(
		space,
		front.map(({ id }) => id)
	);
	const counts = new Map(
		space.cells
			.filter(({ id }) => useByCell.has(id))
			.map(({ id }) => [
				id,
				depth > 0
					? Math.min(storeyCount, 1 + Math.floor((hops.get(id) ?? Infinity) / depth))
					: storeyCount
			])
	);
	const random = Random.create({ seed: construction.seed });
	const upper = [...counts].flatMap(([id, count]) =>
		Array.from({ length: count - 1 }, (_, index) => {
			const band = index + 1;
			const key = readStoreyKey(space.id, id, datumIndex + band);
			return { id, band, key, rank: random.derive('porosity/' + key).number() };
		})
	);
	const target = Math.round(ratio * upper.length);
	let removed = 0;
	upper.sort((a, b) => a.rank - b.rank || Number(a.key > b.key) - Number(a.key < b.key));
	while (removed < target) {
		const roof = upper.find(({ id, band }) => counts.get(id) === band + 1);
		if (!roof) break;
		counts.set(roof.id, roof.band);
		removed++;
	}
	const parts = space.cells.flatMap(({ id, quad }) => {
		const use = useByCell.get(id);
		return use === undefined
			? []
			: createPrismRun(
					buildingId,
					quad,
					datumIndex,
					required(counts.get(id), 'dated cell count'),
					planes,
					{
						...construction,
						use
					},
					id
				);
	});
	return Object.freeze(parts.sort((a, b) => a.datumIndex - b.datumIndex));
}

export function createWing(
	buildingId: string,
	burgage: Burgage,
	cellId: string,
	planes: StoreyPlanes,
	first: number,
	storeys: number,
	construction: Construction
): readonly CityGrowthPart[] {
	const storeyParts = createCellConstruction(
		buildingId,
		burgage,
		planes,
		first,
		storeys,
		new Map([[cellId, construction.use]]),
		construction
	);
	if (!storeyParts.length) return storeyParts;
	const [part] = storeyParts;
	if (part.shape.kind !== 'prism') throw new TypeError('Expected a wing prism');
	const { lowest } = required(burgage.groundByCell.get(cellId), 'wing ground');
	if (part.shape.base <= lowest) return storeyParts;
	const foundation = createDatedPrism(
		buildingId,
		'foundation',
		first,
		{
			...part.shape,
			base: lowest,
			top: part.shape.base
		},
		construction,
		cellId
	);
	return Object.freeze([foundation, ...storeyParts]);
}
