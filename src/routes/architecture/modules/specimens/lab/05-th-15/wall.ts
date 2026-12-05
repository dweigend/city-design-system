import { box, type Solid } from './mesh';

export type Opening = Readonly<{ y0: number; y1: number; z0: number; z1: number }>;

/** A wall slab normal to X with rectangular openings, as boxes: full piers between openings,
 * and a sill and lintel piece across each opening. Openings are sorted along Y. */
export function wallX(
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	z0: number,
	z1: number,
	openings: readonly Opening[]
): Solid[] {
	const solids: Solid[] = [];
	let y = y0;
	for (const o of [...openings].sort((a, b) => a.y0 - b.y0)) {
		if (o.y0 > y) solids.push(box(x0, x1, y, o.y0, z0, z1));
		if (o.z0 > z0) solids.push(box(x0, x1, o.y0, o.y1, z0, o.z0));
		if (o.z1 < z1) solids.push(box(x0, x1, o.y0, o.y1, o.z1, z1));
		y = o.y1;
	}
	if (y < y1) solids.push(box(x0, x1, y, y1, z0, z1));
	return solids;
}
