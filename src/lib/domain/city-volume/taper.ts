import { taperDefaults as config } from '../../../config/city-volume';
import { readVertexMean, type Vec2, type Vec3 } from '../../core/geometry';
import { readFrameHub } from './frame-plan';
import { required } from '../../core/invariant';
import { encodeKey } from '../../core/ref';
import { columnPlanes, levelHeight, planeIndex, requireLevelSpacing } from './foundation';
import type { StructuralColumn } from './columns';
import {
	readPlaneColumns,
	readPlanTopology,
	type PlanRing,
	type PlanTopology
} from './plan-topology';

/** Horizontal meters a corner moves per level above the lowest column around it. */
export const taperStep = config.taperStepM;

type Bands = (id: string) => ReturnType<typeof columnPlanes>;
const noRetreat = (): Vec2 => /* Exact arithmetic: zero displacement. */ [0, 0];

/** Keeps both endpoints of every incident centre-fan triangle on its original side.
 * Each can move at most a third of the smaller endpoint altitude. The two linear
 * terms and the quadratic term can then change less than the original signed area. */
function cornerClearance({ columns, centres }: PlanTopology, { corner, cells }: PlanRing) {
	let clearance = Infinity;
	for (const id of cells) {
		const { corners } = required(columns.get(id), 'taper column');
		const [cx, cy] = required(centres.get(id), 'taper centre');
		const i = corners.findIndex(({ id }) => id === corner.id);
		const [ax, ay] = corner.position;
		const a = Math.hypot(ax - cx, ay - cy);
		for (const j of [(i + corners.length - 1) % corners.length, (i + 1) % corners.length]) {
			const [bx, by] = corners[j].position;
			const area2 = Math.abs((ax - cx) * (by - cy) - (ay - cy) * (bx - cx));
			const altitude = area2 / Math.max(a, Math.hypot(bx - cx, by - cy));
			clearance = Math.min(
				clearance,
				altitude / /* Exact arithmetic: bound on two linear terms and their product. */ 3
			);
		}
	}
	return clearance;
}

/** Retreat of one corner at one level: `taperStep` per level above the lowest column around it,
 * along the line to the mean centre of the columns that still reach that level. Open plan edges
 * count as the foundation cap. */
function cornerRetreat(topology: PlanTopology, bands: Bands, stepM: number) {
	const clearances = new Map<string, number>();
	return (ring: PlanRing, level: number): Vec2 => {
		const { corner, cells, interior } = ring;
		const base = Math.max(...cells.map((cell) => bands(cell).foundation));
		if (level <= base) return noRetreat();
		const roof = (cell: string) => bands(cell).roof;
		const depth = level - (interior ? Math.min(...cells.map(roof)) : base);
		const carried = cells.filter((cell) => roof(cell) >= level);
		if (depth <= 0 || !carried.length) return noRetreat();
		const [x, y] = readVertexMean(
			carried.map((cell) => required(topology.centres.get(cell), 'taper centre')),
			'before-sum'
		);
		const [dx, dy] = [x - corner.position[0], y - corner.position[1]];
		const reach = Math.hypot(dx, dy);
		// Columns that only touch diagonally across the corner give it no direction.
		if (reach < config.taperMinimumReachM) return noRetreat();
		let clearance = clearances.get(corner.id);
		if (clearance === undefined) {
			clearance = cornerClearance(topology, ring);
			clearances.set(corner.id, clearance);
		}
		const move = Math.min(stepM * depth, config.taperReachShare * reach, clearance) / reach;
		return [dx * move, dy * move];
	};
}

const planKey = (x: number, y: number) =>
	encodeKey([Math.round(x * config.taperKeysPerMeter), Math.round(y * config.taperKeysPerMeter)]);

/** Builds the city's taper field: the full horizontal retreat in world meters of a point of the
 * city volume. Signed use scales it, 1 retreats toward the taller columns like a zoning setback and
 * −1 overhangs the lower ones. A plan corner moves along its ring; a cell centre and an edge
 * midpoint move with the mean of their corners. A prism hub moves with its defining corners.
 * Between two level planes the move is linear in Z.
 * Throws RangeError for a point that is none of these plan addresses. */
export function createCityTaper(
	columns: readonly StructuralColumn[],
	datumZ: number,
	levelHeightM = levelHeight
) {
	requireLevelSpacing(levelHeightM);
	const { parts, owners } = readPlaneColumns(columns);
	const topology = readPlanTopology(parts);
	const fixed = new Set([...owners.values()].flatMap(({ corners }) => corners.map(({ id }) => id)));
	const planes = new Map(
		columns.map((column) => [column.planCellId, columnPlanes(column, datumZ, levelHeightM)])
	);
	const retreat = cornerRetreat(
		topology,
		(id) => required(planes.get(owners.get(id)?.planCellId ?? id), 'taper column'),
		taperStep * (levelHeightM / levelHeight)
	);
	// A centre fan does not bound the clearance of a reentrant corner.
	const atCorner = (id: string, level: number): Vec2 =>
		fixed.has(id) ? noRetreat() : retreat(required(topology.rings.get(id), 'taper ring'), level);
	const addresses = new Map<string, (level: number) => Vec2>();
	for (const { corner } of topology.rings.values())
		addresses.set(planKey(corner.position[0], corner.position[1]), (level) =>
			atCorner(corner.id, level)
		);
	for (const [id, [x, y]] of topology.centres) {
		const { corners } = required(topology.columns.get(id), 'taper column');
		const centre = (level: number) => readVertexMean(corners.map((c) => atCorner(c.id, level)));
		addresses.set(planKey(x, y), centre);
		if (owners.has(id)) continue;
		const [mx, my] = readVertexMean(
			corners.map(({ position }): Vec2 => [position[0], position[1]])
		);
		addresses.set(planKey(mx, my), centre);
	}
	for (const { corners } of columns) {
		const positions = corners.map(({ position }): Vec2 => [position[0], position[1]]);
		const hub = readFrameHub(positions);
		if (hub) {
			addresses.set(planKey(...hub.point), (level) =>
				readVertexMean(hub.anchors.map((i) => atCorner(corners[i].id, level)))
			);
		}
	}
	for (const { ends } of topology.edges.values()) {
		const [[ax, ay], [bx, by]] = ends.map(({ position }) => position);
		addresses.set(planKey((ax + bx) / 2, (ay + by) / 2), (level) =>
			readVertexMean(ends.map((end) => atCorner(end.id, level)))
		);
	}
	return ([x, y, z]: Vec3): Vec2 => {
		const at = addresses.get(planKey(x, y));
		if (!at) throw new RangeError(`No plan address at ${x}, ${y}`);
		const index = Math.max(0, planeIndex(datumZ, z, levelHeightM));
		const low = Math.floor(index + config.taperLevelTolerance);
		const t = index - low;
		const below = at(low);
		if (t < config.taperLevelTolerance) return below;
		const above = at(low + 1);
		return [below[0] + (above[0] - below[0]) * t, below[1] + (above[1] - below[1]) * t];
	};
}

/** The taper field of one city volume. */
export type CityTaper = ReturnType<typeof createCityTaper>;
