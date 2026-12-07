import { areaPaths, FillRule, intersect } from 'clipper2-ts';
import { measurePolygon, type Vec2 } from '../../../lib/core/geometry';
import { required } from '../../../lib/core/invariant';
import {
	readLevelIndex,
	type CityLattice,
	type StructuralColumn
} from '../../../lib/domain/city-volume';
import type { JointLoad } from '../../../lib/domain/structure';
import type { PlacedParcelHouse } from '../../../lib/world/city-growth';

export type HouseLoadBlock = Readonly<{
	columns: readonly StructuralColumn[];
	houses: readonly PlacedParcelHouse[];
}>;

type LoadOptions = Readonly<{ weightKNM3: number; linearToleranceM: number }>;

function readPlanShares(
	quad: readonly Vec2[],
	columns: HouseLoadBlock['columns'],
	toleranceM: number
) {
	if (columns.length === 1)
		return [
			{
				column: columns[0].planCellId,
				share: /* Exact arithmetic: a single column receives the whole load. */ 1
			}
		];
	const [ox, oy] = quad[0];
	// Use a local integer lattice with a quantum below the parcel contact tolerance.
	const quantumM = toleranceM / (2 * 2);
	const point = (x: number, y: number) => ({
		x: Math.round((x - ox) / quantumM),
		y: Math.round((y - oy) / quantumM)
	});
	const subject = [quad.map(([x, y]) => point(x, y))];
	const areas = columns.map(({ planCellId: column, corners }) => ({
		column,
		area: areaPaths(
			intersect(subject, [corners.map(({ position: [x, y] }) => point(x, y))], FillRule.NonZero)
		)
	}));
	const total = areas.reduce((sum, { area }) => sum + area, 0);
	if (!(total > 0)) throw new RangeError('Occupied fine cell has no structural column');
	return areas
		.filter(({ area }) => area > 0)
		.map(({ column, area }) => ({ column, share: area / total }));
}

function readBaySeats(lattice: CityLattice) {
	const elevations = new Map(lattice.nodes.map(({ id, position }) => [id, position[2]]));
	const bays = new Map(lattice.cells.map((bay) => [bay.id, bay]));
	const seats = new Map<string, Map<number, Set<string>>>();
	for (const { bay, faces } of lattice.solids) {
		const { planCellId, level } = required(bays.get(bay), 'structural bay');
		let levels = seats.get(planCellId);
		if (!levels) seats.set(planCellId, (levels = new Map<number, Set<string>>()));
		let joints = levels.get(level);
		if (!joints) levels.set(level, (joints = new Set()));
		for (const face of faces) for (const id of face) joints.add(id);
	}
	return new Map(
		Array.from(seats, ([column, levels]) => [
			column,
			new Map(
				Array.from(levels, ([level, joints]) => {
					const ids = [...joints].sort();
					const elevation = (id: string) => required(elevations.get(id), 'bearing joint');
					const top = Math.max(...ids.map(elevation));
					return [level, ids.filter((id) => elevation(id) === top)] as const;
				})
			)
		])
	);
}

type BandLoad = Readonly<{ column: string; level: number; forceKN: number }>;

/** Resolves built house volumes into coarse bay loads once, independently of the lattice.
 * All block members get their plan-area share, including those outside a cropped study. */
export function readHouseBandLoads(
	{ columns, houses }: HouseLoadBlock,
	{ weightKNM3, linearToleranceM }: LoadOptions,
	datumZ: number,
	levelHeightM: number
): readonly BandLoad[] {
	const totals = new Map<string, Map<number, number>>();
	for (const { build } of houses) {
		for (const { footprintM, bounds } of build.geometry.bodies) {
			const bottom = bounds.min[2];
			const top = bounds.max[2];
			const shares = readPlanShares(footprintM, columns, linearToleranceM);
			const weightKNM = measurePolygon(footprintM).area * weightKNM3;
			const first = Math.floor(readLevelIndex(datumZ, bottom, levelHeightM));
			const end = Math.ceil(readLevelIndex(datumZ, top, levelHeightM));
			for (const { column, share } of shares) {
				let levels = totals.get(column);
				if (!levels) totals.set(column, (levels = new Map<number, number>()));
				for (let level = first; level < end; level++) {
					const floorZ = datumZ + level * levelHeightM;
					const rise = Math.min(top, floorZ + levelHeightM) - Math.max(bottom, floorZ);
					if (rise <= linearToleranceM) continue;
					const forceKN = rise * weightKNM * share;
					levels.set(level, (levels.get(level) ?? 0) + forceKN);
				}
			}
		}
	}
	return [...totals].flatMap(([column, levels]) =>
		[...levels].map(([level, forceKN]) => ({ column, level, forceKN }))
	);
}

/** Distributes cached occupancy loads in kN to the top joints of each included lattice bay. */
export function readHouseOccupancyLoads(
	lattice: CityLattice,
	blocks: Iterable<readonly BandLoad[]>
): readonly JointLoad[] {
	const seats = readBaySeats(lattice);
	const totals = new Map<string, number>();
	for (const loads of blocks) {
		for (const { column, level, forceKN } of loads) {
			const levels = seats.get(column);
			if (!levels) continue;
			const joints = required(levels.get(level), 'occupied body bearing level');
			for (const joint of joints)
				totals.set(joint, (totals.get(joint) ?? 0) + forceKN / joints.length);
		}
	}
	return Object.freeze(
		[...totals.keys()]
			.sort()
			.map((joint) => Object.freeze({ joint, forceKN: required(totals.get(joint), 'joint load') }))
	);
}
