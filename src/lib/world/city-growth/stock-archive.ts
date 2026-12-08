import {
	isPointInsideSimpleRing,
	isSimplePolygon,
	measurePointSegmentDistance,
	readVertexMean,
	type Vec2
} from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { SandboxDataError } from '../../domain/sandbox-document';
import { freezeGeometry } from './infrastructure';
import { buildDatedStoreys } from './storey-build';
import type { CityGrowthPart, CityGrowthSnapshot } from './types';

export type DatedStock = Pick<
	CityGrowthSnapshot,
	| 'year'
	| 'datumZ'
	| 'lanes'
	| 'crossings'
	| 'squares'
	| 'rail'
	| 'stations'
	| 'retiredBuildings'
	| 'holdings'
	| 'buildings'
	| 'assets'
>;

function sameData(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
	if (Array.isArray(a) !== Array.isArray(b)) return false;
	const entries = (value: object) =>
		Object.entries(value as Record<string, unknown>).filter(([, entry]) => entry !== undefined);
	const fields = entries(a);
	const other = new Map(entries(b));
	return (
		fields.length === other.size && fields.every(([key, value]) => sameData(value, other.get(key)))
	);
}

function sameFields(saved: object, current: object, ignored: readonly string[]) {
	const fields = (value: object) =>
		Object.fromEntries(
			Object.entries(value as Record<string, unknown>).filter(([key]) => !ignored.includes(key))
		);
	return sameData(fields(saved), fields(current));
}

function fail(reason: string): never {
	throw new SandboxDataError('This handover belongs to a different dated stock town: ' + reason);
}

function object(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== 'object' || Array.isArray(value))
		return fail('expected an object');
	return value as Record<string, unknown>;
}

function orderedRecords<T extends { id: string }, U>(
	saved: unknown,
	current: readonly T[],
	read: (saved: Record<string, unknown>, expected: T) => U
): U[] {
	if (!Array.isArray(saved) || saved.length !== current.length) return fail('stock record count');
	return current.map((expected, index) => {
		const value = object(saved[index]);
		if (value.id !== expected.id) return fail('stock record identity');
		return read(value, expected);
	});
}

function readPolygon(
	value: unknown,
	holding: readonly Vec2[],
	toleranceM: number
): readonly Vec2[] {
	if (!Array.isArray(value) || !isSimplePolygon(value)) return fail('invalid polygon');
	const polygon = value as Vec2[];
	const inside = (point: Vec2) =>
		isPointInsideSimpleRing(point, holding) ||
		holding.some(
			(a, i) =>
				measurePointSegmentDistance(point, a, holding[(i + 1) % holding.length]) <= toleranceM
		);
	if (
		polygon.some(
			(point, i) =>
				!inside(point) || !inside(readVertexMean([point, polygon[(i + 1) % polygon.length]]))
		)
	)
		return fail('polygon outside its holding');
	return polygon;
}

function readHolding(
	value: Record<string, unknown>,
	expected: DatedStock['holdings'][number],
	toleranceM: number
): DatedStock['holdings'][number] {
	const { courtAccess } = value;
	if (!sameFields(value, expected, ['courtAccess'])) return fail('holding identity or boundary');
	if (courtAccess === undefined) return { ...expected, courtAccess: undefined };
	const { cellIds, polygons } = object(courtAccess);
	if (
		!Array.isArray(cellIds) ||
		!cellIds.length ||
		new Set(cellIds).size !== cellIds.length ||
		!cellIds.every(
			(id) => typeof id === 'string' && id.startsWith(encodeURIComponent(expected.id) + '/')
		) ||
		!Array.isArray(polygons) ||
		polygons.length !== cellIds.length
	)
		return fail('invalid court route');
	return {
		...expected,
		courtAccess: {
			cellIds,
			polygons: polygons.map((ring) => readPolygon(ring, expected.outline, toleranceM))
		}
	};
}

function readDatedPart<T extends CityGrowthPart>(
	value: unknown,
	expected: T,
	buildingId: string,
	holding: readonly Vec2[],
	toleranceM: number
): T {
	const record = object(value);
	const { id, cellId, shape: rawShape, bodyId } = record;
	const { shape } = expected;
	if (
		!sameFields(record, expected, ['id', 'cellId', 'shape', 'bodyId']) ||
		shape.kind !== 'prism' ||
		(expected.kind === 'foundation' && bodyId !== undefined) ||
		(cellId !== undefined && typeof cellId !== 'string')
	)
		return fail('part dates, use or kind');
	const key =
		cellId === undefined
			? encodeKey([buildingId, expected.kind, expected.datumIndex])
			: encodeKey([buildingId, cellId, expected.kind, expected.datumIndex]);
	const { polygon: ring, kind, base, top } = object(rawShape);
	if (
		id !== key ||
		kind !== 'prism' ||
		top !== shape.top ||
		typeof base !== 'number' ||
		!Number.isFinite(base) ||
		base >= shape.top ||
		(expected.kind === 'storey' && base !== shape.base)
	)
		return fail('part ID or vertical bounds');
	const polygon = readPolygon(ring, holding, toleranceM);
	return { ...record, shape: { kind, base, top, polygon } } as T;
}

function readBuilding<
	T extends DatedStock['retiredBuildings'][number] | DatedStock['buildings'][number]
>(
	value: Record<string, unknown>,
	expected: T,
	holding: readonly Vec2[] | undefined,
	toleranceM: number
): T {
	const { parts, seed } = value;
	const { parts: expectedParts, seed: expectedSeed } = expected;
	if (
		!holding ||
		!sameFields(value, expected, ['parts', 'seed', 'checks']) ||
		(seed !== undefined && seed !== expectedSeed) ||
		!Array.isArray(parts) ||
		parts.length !== expectedParts.length
	)
		return fail('building identity, dates, seed or edit count');
	const recorded = expectedParts.map((part, index) =>
		readDatedPart(parts[index], part, expected.id, holding, toleranceM)
	);
	if (new Set(recorded.map(({ id }) => id)).size !== recorded.length)
		return fail('duplicate dated part');
	const storeys = recorded.flatMap(({ id, kind, shape }) =>
		kind === 'storey' && shape.kind === 'prism' ? [{ id, shape }] : []
	);
	if (!storeys.length) return fail('missing occupied storeys');
	const built = buildDatedStoreys(storeys, expected.styleId, expectedSeed);
	return {
		...expected,
		seed: expectedSeed,
		checks: built.build.checks,
		parts: recorded.map((part) => {
			const bodyId = built.byStorey.get(part.id)?.bodyId;
			return bodyId ? { ...part, bodyId } : part;
		})
	};
}

/** Validates the carrier and dated edits against the reconstructed run, then fills in engine
 * metadata while keeping the historical cell routes, part IDs and metric geometry. */
export function readLegacyDatedStock(
	input: unknown,
	current: DatedStock,
	outlines: ReadonlyMap<string, readonly Vec2[]>,
	toleranceM: number
): DatedStock {
	const {
		holdings: savedHoldings,
		buildings: savedBuildings,
		retiredBuildings: savedRetired,
		...fixed
	} = object(input);
	const { holdings, buildings, retiredBuildings, ...expected } = current;
	const serialized: unknown = JSON.parse(JSON.stringify(expected));
	if (!sameData(fixed, serialized)) return fail('infrastructure, assets, year or datum');
	const read = <T extends DatedStock['retiredBuildings'][number] | DatedStock['buildings'][number]>(
		value: Record<string, unknown>,
		record: T
	) => readBuilding(value, record, outlines.get(record.holdingId), toleranceM);
	return freezeGeometry({
		...expected,
		holdings: orderedRecords(savedHoldings, holdings, (value, holding) =>
			readHolding(value, holding, toleranceM)
		),
		buildings: orderedRecords(savedBuildings, buildings, read),
		retiredBuildings: orderedRecords(savedRetired, retiredBuildings, read)
	});
}
