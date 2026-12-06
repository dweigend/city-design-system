import { bounds, measurePolygon, type Vec2, type Vec3 } from '../../core/geometry';
import type { Part } from '../../core/object';
import { encodeKey } from '../../core/ref';
import type { StructureSite } from '../architecture-structure';
import type { SubsurfaceSiteSpec } from '../subsurface-site';

function readContact(part: Part) {
	if (part.shape.kind !== 'prism') throw new RangeError(`Expected bearing prism ${part.id}`);
	const { base, top, polygon } = part.shape;
	const limits = bounds(
		polygon.flatMap(([x, y]): Vec3[] => [
			[x, y, base],
			[x, y, top]
		])
	);
	if (!limits) throw new RangeError(`Missing bearing footprint ${part.id}`);
	return { limits, footprint: polygon, area: Math.abs(measurePolygon(polygon).area) };
}

function readBasementBounds({ site, occupancy }: StructureSite) {
	const { space, lattice } = site;
	if (lattice.basementLevel === undefined) return [];
	return [...occupancy.keys()].flatMap((address) => {
		const cell = space.cell(address);
		if (!cell || cell.level !== lattice.basementLevel) return [];
		const floor = cell.faces.find(
			({ normal }) => normal[2] < 0 && normal[0] === 0 && normal[1] === 0
		);
		const limits = bounds(cell.faces.flatMap(({ loop }) => loop));
		if (!limits || !floor)
			throw new RangeError(`Basement cell has no horizontal floor: ${address}`);
		const footprint = floor.loop.map(([x, y]): Vec2 => [x, y]);
		return [{ address: encodeKey(['basement', address]), bounds: limits, footprint }];
	});
}

export function readFoundedSubsurfaceSpec(
	spec: SubsurfaceSiteSpec,
	structure: StructureSite | undefined,
	foundations: readonly Part[],
	pressureKpa: number,
	loads: Readonly<Record<string, number>> = {}
): SubsurfaceSiteSpec {
	if (!Number.isFinite(pressureKpa) || pressureKpa < 0)
		throw new RangeError('Expected nonnegative nominal footing pressure');
	const footings = foundations.map((part) => {
		const { limits, footprint, area } = readContact(part);
		return {
			address: part.id,
			contact: limits,
			footprint,
			loadKn: Object.hasOwn(loads, part.id) ? loads[part.id] : area * pressureKpa
		};
	});
	return {
		...spec,
		footings: [...(spec.footings ?? []), ...footings],
		basements: [...(spec.basements ?? []), ...(structure ? readBasementBounds(structure) : [])]
	};
}
