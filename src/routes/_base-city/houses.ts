import type { Vec2 } from '../../lib/core/geometry';
import type { ModuleBody, ModulePassportRegister } from '../../lib/domain/module-body';
import type { PlacedParcelHouse } from '../../lib/world/city-growth';
import { readRoofModule } from './roof-modules';

/** One house of the base city: its body roofs in the local frame of the picture, its tallest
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
	/** Built roof nearest the door: its elevation and its middle in the local
	 * frame. A house without roof geometry keeps the door on the ground. */
	front: Readonly<{ center: Vec2; topZ: number }>;
	/** Built roof outlines at their elevation: `outline` in the local frame of the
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
	return buildings.map(({ portal, build, groundZ }, index) => {
		const modules: ModuleBody[] = [];
		const roofs = build.geometry.bodies.map(({ id, footprintM, bounds, heightM, stories }) => {
			const topZ = bounds.max[2];
			const roof = readRoofModule(
				portal.id,
				id,
				footprintM,
				topZ - heightM / stories,
				topZ,
				passports
			);
			if (roof) modules.push(roof);
			return { outline: footprintM.map(([x, y]) => toLocal(x, y)), footprint: footprintM, topZ };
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
