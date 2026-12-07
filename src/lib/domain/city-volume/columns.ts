import { required } from '../../core/invariant';
import type { TerrainGrid } from '../terrain-grid';
import type { DistrictCell } from './districts';
import { cityVolumeConfig } from '../../../config/city-volume';
import type { Vec3 } from '../../core/geometry';
import type { LatticePoint } from './foundation';

/** One plan cell's keyed terrain ring, neighboring cells and nominal level count. */
export type StructuralColumn = Readonly<{
	planCellId: string;
	corners: readonly LatticePoint[];
	neighbors: readonly (string | null)[];
	levels: number;
	groundAtHub?: number;
}>;

function validateRing({ planCellId, corners }: StructuralColumn, positions: Map<string, Vec3>) {
	if (corners.length < 3) throw new RangeError('City columns require at least three corners');
	const ring = new Set<string>();
	for (const { id, position } of corners) {
		if (ring.has(id))
			throw new RangeError(`Duplicate city corner ID "${id}" in column "${planCellId}"`);
		ring.add(id);
		const [x, y, z] = position;
		if (position.length !== 3 || ![x, y, z].every(Number.isFinite))
			throw new RangeError('City corners require three finite coordinates');
		const shared = positions.get(id);
		if (shared && shared.some((value, axis) => value !== position[axis]))
			throw new RangeError(`Conflicting positions for city corner ID "${id}"`);
		positions.set(id, position);
	}
}

/** Checks the addresses and coordinates before any shared joints are allocated. */
export function validateColumns(columns: readonly StructuralColumn[], maxLevels: number) {
	if (!Number.isSafeInteger(maxLevels) || maxLevels < 1)
		throw new RangeError('Expected a positive whole city level cap');
	const cells = new Set<string>();
	const positions = new Map<string, Vec3>();
	for (const column of columns) {
		const { planCellId, levels } = column;
		if (cells.has(planCellId))
			throw new RangeError(`Duplicate city column cell ID "${planCellId}"`);
		cells.add(planCellId);
		if (!Number.isInteger(levels) || levels < 1 || levels > maxLevels)
			throw new RangeError(`City columns require 1–${maxLevels} whole levels`);
		if (column.groundAtHub !== undefined && !Number.isFinite(column.groundAtHub))
			throw new RangeError('Expected a finite column hub ground elevation');
		validateRing(column, positions);
	}
}

/** Returns validated columns in input order with immutable structural data. */
export function createStructuralColumns<C extends StructuralColumn>(
	columns: readonly C[],
	maxLevels: number = cityVolumeConfig.maximumColumnLevels
): readonly (StructuralColumn & Readonly<Omit<C, keyof StructuralColumn>>)[] {
	validateColumns(columns, maxLevels);
	const corners = new Map<LatticePoint, LatticePoint>();
	const freezeCorner = (corner: LatticePoint) => {
		let frozen = corners.get(corner);
		if (!frozen) {
			frozen = Object.freeze({ ...corner, position: Object.freeze([...corner.position] as Vec3) });
			corners.set(corner, frozen);
		}
		return frozen;
	};
	return Object.freeze(
		columns.map((column) =>
			Object.freeze({
				...column,
				corners: Object.freeze(column.corners.map(freezeCorner)),
				neighbors: Object.freeze([...column.neighbors])
			})
		)
	);
}

/** One column per plan cell, with its plan scope, district and terrain corners in world meters. */
export type CityColumn = StructuralColumn & DistrictCell & Readonly<{ planScope: string }>;

export function requireBuildableGrid(plan: TerrainGrid) {
	if (plan.cells.some(({ groundKind }) => groundKind !== undefined && groundKind !== 'dry'))
		throw new RangeError('Expected the clipped buildable grid');
}

type ColumnAssignment = Pick<DistrictCell, 'levels' | 'kind'> & Partial<DistrictCell>;
type AssignmentReader<A> = ((id: string) => A) | Readonly<{ cell(id: string): A }>;
type AddressedColumn<A> = StructuralColumn & A & Readonly<{ planScope: string }>;

/** Returns immutable columns in buildable grid order using the caller's cell assignments.
 * A district profile can supply the assignments through its cell reader. A grid containing
 * water throws. Each column retains its source scope, sampled corners and hub elevation. */
export function readCityColumns(
	plan: TerrainGrid,
	assignment: AssignmentReader<DistrictCell>,
	maxLevels?: number
): readonly CityColumn[];
export function readCityColumns(
	plan: TerrainGrid,
	assignment: AssignmentReader<ColumnAssignment>,
	maxLevels?: number
): readonly AddressedColumn<ColumnAssignment>[];
export function readCityColumns(
	plan: TerrainGrid,
	assignment: AssignmentReader<ColumnAssignment>,
	maxLevels?: number
): readonly AddressedColumn<ColumnAssignment>[] {
	requireBuildableGrid(plan);
	const vertices = new Map(plan.vertices.map((vertex) => [vertex.id, vertex]));
	return createStructuralColumns(
		plan.cells.map(({ id, vertexIds, neighbors, centerHeight }) => {
			const { districtId, densityRegionId, kind, levels } =
				typeof assignment === 'function' ? assignment(id) : assignment.cell(id);
			return {
				planCellId: id,
				planScope: plan.identity.scope,
				corners: vertexIds.map((key) => required(vertices.get(key), 'plan corner')),
				neighbors,
				groundAtHub: centerHeight,
				...(districtId === undefined ? {} : { districtId }),
				...(densityRegionId === undefined ? {} : { densityRegionId }),
				kind,
				levels
			};
		}),
		maxLevels
	);
}
