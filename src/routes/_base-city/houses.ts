import type { Vec2 } from '../../lib/core/geometry';
import { readStoreyElevation } from '../../lib/domain/cell-space';
import type { ModuleBody, ModulePassportRegister } from '../../lib/domain/module-body';
import type { PlacedParcelHouse } from '../../lib/world/house-site';
import { readRoofModule } from './roof-modules';

/** One house of the base city: its roof cells in the local frame of the picture, its tallest
 * roof and the middle of its lane frontage on the ground, all in meters. */
export type BaseCityHouse = Readonly<{
	index: number;
	portalId: string;
	/** Middle of the frontage in world XY, where the house meets its lane. */
	door: Vec2;
	groundZ: number;
	/** Resolved roof modules named in the base city passport register. */
	modules?: readonly ModuleBody[];
	roofZ: number;
	/** Roof of the occupied cell nearest the door: its elevation and its middle in the local
	 * frame. A house without occupied cells keeps the door on the ground. */
	front: Readonly<{ center: Vec2; topZ: number }>;
	/** Occupied cells with the elevation of their roof: `outline` in the local frame of the
	 * picture and `footprint` in world XY. */
	roofs: readonly Readonly<{
		outline: readonly Vec2[];
		footprint: readonly Vec2[];
		topZ: number;
	}>[];
}>;

function readMiddle(outline: readonly Vec2[]): Vec2 {
	let x = 0;
	let y = 0;
	for (const [px, py] of outline) {
		x += px;
		y += py;
	}
	return [x / outline.length, y / outline.length];
}

export function readHouses(
	buildings: readonly PlacedParcelHouse[],
	toLocal: (x: number, y: number) => Vec2,
	passports?: ModulePassportRegister
): BaseCityHouse[] {
	return buildings.map(({ portal, space, house, groundZ }, index) => {
		const modules: ModuleBody[] = [];
		const roofs = house.cells.flatMap(({ fromStorey, toStorey }, cell) => {
			if (toStorey <= fromStorey) return [];
			const { id, quad } = space.cells[cell];
			const topZ = readStoreyElevation(space, toStorey);
			const roof = readRoofModule(
				portal.id,
				id,
				quad,
				readStoreyElevation(space, toStorey - 1),
				topZ,
				passports
			);
			if (roof) modules.push(roof);
			return [{ outline: quad.map(([x, y]) => toLocal(x, y)), footprint: quad, topZ }];
		});
		const [[ax, ay], [bx, by]] = portal.points;
		const door: Vec2 = [(ax + bx) / 2, (ay + by) / 2];
		const nearest = roofs
			.map((roof) => ({ roof, middle: readMiddle(roof.footprint) }))
			.sort(
				(a, b) =>
					Math.hypot(a.middle[0] - door[0], a.middle[1] - door[1]) -
					Math.hypot(b.middle[0] - door[0], b.middle[1] - door[1])
			)[0];
		return {
			index,
			portalId: portal.id,
			door,
			groundZ,
			roofZ: Math.max(groundZ, ...roofs.map(({ topZ }) => topZ)),
			front: nearest
				? { center: readMiddle(nearest.roof.outline), topZ: nearest.roof.topZ }
				: { center: toLocal(...door), topZ: groundZ },
			roofs,
			...(modules.length && { modules })
		};
	});
}
