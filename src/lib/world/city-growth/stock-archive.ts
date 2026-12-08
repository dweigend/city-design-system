import {
	isPointInsideSimpleRing,
	isSimplePolygon,
	measurePointSegmentDistance,
	readVertexMean,
	type Vec2
} from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { SandboxDataError } from '../../domain/sandbox-document';
import type { StoreyPlanes } from './building';
import { isStockUse, readEra } from './recipe';
import { freezeGeometry } from './infrastructure';
import { buildDatedStoreys } from './storey-build';
import type {
	CityGrowthPart,
	CityGrowthRecipe,
	CityGrowthSnapshot,
	CityStockChange
} from './types';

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

type StockBuilding = DatedStock['retiredBuildings'][number] | DatedStock['buildings'][number];
type ArchiveContext = Readonly<{
	year: number;
	recipe: CityGrowthRecipe;
	planes: StoreyPlanes;
	toleranceM: number;
}>;

type PartUse = Pick<CityGrowthPart, 'id' | 'kind' | 'builtYear' | 'use' | 'convertedYear'>;

function matchesPartUse(
	part: PartUse,
	building: StockBuilding,
	founded: boolean,
	throughYear: number,
	changes: readonly CityStockChange[]
) {
	// Each reachable use records whether its latest conversion can match the saved date.
	const possible = new Map<PartUse['use'], boolean>();
	const inherited = new Set([building.use]);
	const addUse = (use: PartUse['use']) => {
		if (!possible.has(use)) possible.set(use, part.convertedYear === undefined);
	};
	const matches = () => possible.get(part.use) === true;
	if (founded) addUse(building.use);
	for (const change of changes) {
		if (change.year > throughYear) break;
		if (change.kind === 'retire' && 'retiredYear' in building && change.year === throughYear) {
			// A ranked retirement may have selected a different holding earlier in the year.
			if (matches() || change.holdingId !== undefined) return matches();
			continue;
		}
		if (change.kind === 'infill' || change.kind === 'extend') {
			if (
				!founded &&
				change.year === part.builtYear &&
				(change.kind === 'infill' || part.kind === 'storey')
			) {
				if (change.kind === 'extend' && change.use === undefined) inherited.forEach(addUse);
				else addUse(change.use ?? building.use);
			}
			if (change.use !== undefined) inherited.add(change.use);
			continue;
		}
		if (change.kind !== 'convert') continue;
		inherited.add(change.use);
		if (part.kind !== 'storey' || (change.partId !== undefined && change.partId !== part.id))
			continue;
		const addressed = change.partId !== undefined || change.holdingId !== undefined;
		const eligible = [...possible.keys()].filter(
			(use) => use !== change.use && (change.fromUse === undefined || change.fromUse === use)
		);
		if (!eligible.length) continue;
		// A ranked conversion can select another holding. An addressed one must apply here.
		if (addressed) eligible.forEach((use) => possible.delete(use));
		if (change.year === part.convertedYear) possible.set(change.use, true);
		else if (!possible.has(change.use)) possible.set(change.use, false);
	}
	return !('retiredYear' in building) && matches();
}

function readDatedPart(
	value: unknown,
	building: StockBuilding,
	foundingCell: unknown,
	holding: readonly Vec2[],
	{ year, recipe, planes, toleranceM }: ArchiveContext
): CityGrowthPart {
	const {
		id,
		kind,
		cellId,
		datumIndex,
		builtYear,
		styleId,
		use,
		slot,
		convertedYear,
		phase,
		shape: rawShape,
		bodyId
	} = object(value);
	const retired = 'retiredYear' in building;
	const throughYear = retired ? building.retiredYear : year;
	if (
		(kind !== 'foundation' && kind !== 'storey') ||
		slot !== kind ||
		(cellId !== undefined &&
			(typeof cellId !== 'string' ||
				!cellId.startsWith(encodeURIComponent(building.holdingId) + '/'))) ||
		typeof datumIndex !== 'number' ||
		!Number.isSafeInteger(datumIndex) ||
		typeof builtYear !== 'number' ||
		!Number.isSafeInteger(builtYear) ||
		builtYear < building.builtYear ||
		builtYear > throughYear ||
		phase !== (retired ? undefined : builtYear === year ? 'addition' : 'retained') ||
		(bodyId !== undefined && (kind === 'foundation' || typeof bodyId !== 'string'))
	)
		return fail('part address, dates or kind');
	const key = encodeKey(
		cellId === undefined ? [building.id, kind, datumIndex] : [building.id, cellId, kind, datumIndex]
	);
	const changes = (recipe.stockChanges ?? []).filter(
		(change) => change.holdingId === undefined || change.holdingId === building.holdingId
	);
	// Settlement precedes stock changes, so a rear wing can share the founding year.
	const founded = builtYear === building.builtYear && cellId === foundingCell;
	const { styleId: eraStyle } = readEra(recipe, builtYear);
	if (
		styleId !== eraStyle ||
		(!founded &&
			!changes.some(
				(change) =>
					change.year === builtYear &&
					(change.kind === 'infill' || (change.kind === 'extend' && kind === 'storey'))
			))
	)
		return fail('part construction date or style');
	if (
		!isStockUse(use) ||
		(convertedYear !== undefined &&
			(typeof convertedYear !== 'number' ||
				!Number.isSafeInteger(convertedYear) ||
				convertedYear < builtYear ||
				convertedYear > throughYear)) ||
		!matchesPartUse(
			{ id: key, kind, builtYear, use, convertedYear },
			building,
			founded,
			throughYear,
			changes
		)
	)
		return fail('part conversion date or use');

	const { polygon: ring, kind: shapeKind, base, top } = object(rawShape);
	const floor = planes.atIndex(datumIndex);
	if (
		id !== key ||
		shapeKind !== 'prism' ||
		top !== (kind === 'foundation' ? floor : planes.atIndex(datumIndex + 1)) ||
		typeof base !== 'number' ||
		!Number.isFinite(base) ||
		!Number.isFinite(top) ||
		base >= top ||
		(kind === 'storey' && base !== floor)
	)
		return fail('part ID or vertical bounds');
	return {
		id,
		kind,
		slot: kind,
		datumIndex,
		builtYear,
		styleId: eraStyle,
		use,
		...(cellId !== undefined && { cellId }),
		...(typeof convertedYear === 'number' && { convertedYear }),
		...(phase !== undefined && { phase }),
		shape: { kind: shapeKind, base, top, polygon: readPolygon(ring, holding, toleranceM) }
	};
}

function readBuilding<T extends StockBuilding>(
	value: Record<string, unknown>,
	expected: T,
	holding: readonly Vec2[] | undefined,
	context: ArchiveContext
): T {
	const { parts, seed } = value;
	const { seed: expectedSeed } = expected;
	if (
		!holding ||
		!sameFields(value, expected, ['parts', 'seed', 'checks']) ||
		(seed !== undefined && seed !== expectedSeed) ||
		!Array.isArray(parts) ||
		!parts.length
	)
		return fail('building identity, dates or seed');
	const foundingCell = object(parts[0]).cellId;
	const recorded = parts.map((part) =>
		readDatedPart(part, expected, foundingCell, holding, context)
	);
	if (new Set(recorded.map(({ id }) => id)).size !== recorded.length)
		return fail('duplicate dated part');
	if (
		recorded[0]?.builtYear !== expected.builtYear ||
		recorded.some(({ builtYear }, index) => index > 0 && builtYear < recorded[index - 1].builtYear)
	)
		return fail('part construction order');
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
	recipe: CityGrowthRecipe,
	planes: StoreyPlanes,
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
	const context = { year: current.year, recipe, planes, toleranceM };
	const read = <T extends StockBuilding>(value: Record<string, unknown>, record: T) =>
		readBuilding(value, record, outlines.get(record.holdingId), context);
	return freezeGeometry({
		...expected,
		holdings: orderedRecords(savedHoldings, holdings, (value, holding) =>
			readHolding(value, holding, toleranceM)
		),
		buildings: orderedRecords(savedBuildings, buildings, read),
		retiredBuildings: orderedRecords(savedRetired, retiredBuildings, read)
	});
}
