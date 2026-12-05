import type { SpecimenPiece } from '../../specimen';
import {
	block,
	disc,
	gridUnits,
	th24Grid,
	th24Tones,
	walls,
	type Th24Anchor,
	type Th24Grid,
	type Th24Part
} from './kit';

/** Parameters of the spindle: core footprint in cells, height in storeys, glass shaft reach and
 * whether the fragmented courtyard plinth stands around its foot. */
export type SpindleOptions = Th24Anchor &
	Readonly<{
		depthCells?: number;
		storeys?: number;
		shaftStoreys?: readonly [number, number];
		plinth?: boolean;
		grid?: Th24Grid;
	}>;

const plinthWallM = 0.25;
const plinthHeightM = 2.7;
const finM = 0.2;
const roofPlateM = 0.35;
const frameLiftM = 1.8;
const barM = 0.18;

/** Open-top white courtyard rooms scattered around the core's foot, each open on one side,
 * and one solid navy kiosk (reference: fragmented plinth). Offsets are meters from the core. */
function courtyardPlinth(ox: number, oy: number, z: number): SpecimenPiece[] {
	const { white, slate } = th24Tones;
	const room = (id: string, r: [number, number, number, number], open: ('-x' | '+x' | '-y' | '+y')[]) =>
		walls(`plinth/${id}`, [ox + r[0], oy + r[1], ox + r[2], oy + r[3]], z, z + plinthHeightM, plinthWallM, white, open);
	return [
		...room('west', [-11, -4, -3.5, 3], ['+x']),
		...room('east', [6, -2, 12, 5], ['-y']),
		...room('south', [-3, -10, 6, -2], ['+y']),
		...room('north-east', [7, 7, 13, 12], ['-x']),
		...room('north-west', [-9, 6, -2, 11], ['+y']),
		...room('south-east', [7.5, -9, 12, -3.5], ['-x']),
		block('plinth/kiosk', [ox - 11.6, oy + 3.4, ox - 7.4, oy + 5.8], z, z + plinthHeightM, slate)
	];
}

/** Ink fins on the core's four corners, a little proud of its faces: the vertical framing. */
function cornerFins(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number) {
	const corners: [number, number][] = [
		[x0, y0],
		[x1, y0],
		[x1, y1],
		[x0, y1]
	];
	return corners.map(([x, y], k) =>
		block(`fin/${k}`, [x - finM / 2, y - finM / 2, x + finM / 2, y + finM / 2], z0, z1, th24Tones.ink)
	);
}

/** Pink roof plate overhanging the core toward +x, and a navy square frame on posts above it
 * with a white disc inside (reference: rooftop frame). */
function roofFrame(x0: number, y0: number, x1: number, y1: number, z: number): SpecimenPiece[] {
	const { path, slate: core, white } = th24Tones;
	const top = z + roofPlateM;
	const lift = top + frameLiftM;
	const [fx0, fy0, fx1, fy1] = [x0 - 0.3, y0 + 0.6, x1 + 0.3, y0 + 0.6 + (x1 - x0) + 0.6];
	const post = (k: number, x: number, y: number) =>
		block(`roof/post-${k}`, [x, y, x + barM, y + barM], top, lift, core);
	const cx = (fx0 + fx1) / 2;
	const cy = (fy0 + fy1) / 2;
	return [
		block('roof/plate', [x0 - 0.6, y0 - 0.6, x1 + 2.4, y1 + 0.6], z, top, path),
		post(0, fx0, fy0),
		post(1, fx1 - barM, fy0),
		post(2, fx1 - barM, fy1 - barM),
		post(3, fx0, fy1 - barM),
		block('roof/frame-s', [fx0, fy0, fx1, fy0 + barM * 2], lift, lift + barM, core),
		block('roof/frame-n', [fx0, fy1 - barM * 2, fx1, fy1], lift, lift + barM, core),
		block('roof/frame-w', [fx0, fy0, fx0 + barM * 2, fy1], lift, lift + barM, core),
		block('roof/frame-e', [fx1 - barM * 2, fy0, fx1, fy1], lift, lift + barM, core),
		{ id: 'roof/disc', polygon: disc(cx, cy, (fx1 - fx0) * 0.28), base: lift, top: lift + barM * 0.6, tone: white }
	];
}

/** Segment 1, the spindle: a slim navy core rising from a fragmented courtyard plinth, with
 * corner fins, an acrylic shaft on its -x side and a framed roof. */
export function buildSpindle({
	at,
	base,
	depthCells = 1,
	storeys = 18,
	shaftStoreys = [1, 11],
	plinth = true,
	grid = th24Grid
}: SpindleOptions): Th24Part {
	const { x, z } = gridUnits(grid);
	const [i, j] = at;
	const top = base + storeys - 1;
	const [x0, y0, x1, y1] = [x(i), x(j), x(i + 1), x(j + depthCells)];
	const shaft = block(
		'shaft',
		[x0 - 1.8, y0 + 0.6, x0 - 0.05, y1 - 0.6],
		z(base + shaftStoreys[0]),
		z(base + shaftStoreys[1]),
		th24Tones.glass,
		true
	);
	return {
		bodies: [{ module: 'core', x: [i, i], y: [j, j + depthCells - 1], levels: [base, top] }],
		pieces: [
			...(plinth ? courtyardPlinth(x0, y0, z(base)) : []),
			...cornerFins(x0, y0, x1, y1, z(base), z(top + 1)),
			shaft,
			...roofFrame(x0, y0, x1, y1, z(top + 1))
		],
		tones: { core: th24Tones.core }
	};
}
