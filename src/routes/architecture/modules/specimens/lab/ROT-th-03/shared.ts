import type { Bounds3, Vec2, Vec3 } from '$lib/core/geometry';
import { look, type Builder, type LabCamera, type LabScene, type Look } from '../../../lab/kit';

export const ROT_DIMS = {
	envelope: { width: 32, depth: 22, height: 17 },
	centres: { D1: [-9, 3], K: [0, 2], K2: [1.5, 7.5], D2: [9, 4], D3: [7, -5] },
	radii: { D1: 5.5, D2: 4.0, D3: 2.25 },
	coreSize: [4, 4],
	tiers: { lower: [0, 6], mid: [4, 11], crown: [7.5, 17] }
} as const;

// Stage eye direction starts at -Y, and a negative bearing moves it toward -X.
export const ROT_CAMERA: LabCamera = { bearing: deg(-5), elevation: deg(26), fill: 0.90, zoom: 1.04 };
export const ROT_FOCUS: Bounds3 = { min: [-17.5, -12.5, 0], max: [17.5, 11.5, 18] };

const concreteGrain = { amount: 0.12, cellM: 0.22 };
const timberGrain = { amount: 0.10, cellM: 0.16 };
const hedgeGrain = { amount: 0.18, cellM: 0.18 };

export const ROT_LOOK = {
	concrete: look('concrete', { grain: concreteGrain, edge: true }),
	concreteDark: look('concrete-dark', { grain: concreteGrain, edge: true }),
	timber: look('timber', { grain: timberGrain, edge: true }),
	timberWarm: look('timber-warm', { grain: timberGrain, edge: true }),
	white: look('white'),
	solar: look('solar'),
	solarTrim: look('navy'),
	teal: look('teal'),
	orange: look('ramp-orange'),
	cobalt: look('ramp-cobalt'),
	charcoal: look('charcoal'),
	hedge: look('hedge', { grain: hedgeGrain, edge: false }),
	hedgeDark: look('hedge-dark', { grain: hedgeGrain, edge: false }),
	glass: look('glass', { edge: false, opacity: '--alpha-acrylic' }),
	metal: look('metal')
} as const;

export function deg(d: number): number {
	return d * Math.PI / 180;
}

export function rot2(x: number, y: number, yaw: number): Vec2 {
	const c = Math.cos(yaw);
	const s = Math.sin(yaw);
	return [x * c - y * s, x * s + y * c];
}

export function rectPoly(cx: number, cy: number, w: number, d: number, yaw: number): Vec2[] {
	const corners: Vec2[] = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
	return corners.map(([x, y]) => {
		const [dx, dy] = rot2(x, y, yaw);
		return [cx + dx, cy + dy];
	});
}

export function rbox(b: Builder, cx: number, cy: number, z0: number, z1: number, w: number, d: number, yaw: number, l: Look) {
	return b.prism(rectPoly(cx, cy, w, d, yaw), z0, z1, l);
}

export function drum(b: Builder, cx: number, cy: number, r: number, z0: number, z1: number, l: Look, n = 28) {
	return b.column(cx, cy, r, z0, z1, l, n);
}

export function annulusArc(
	b: Builder, cx: number, cy: number, rIn: number, rOut: number,
	z0: number, z1: number, a0: number, a1: number, l: Look, segs = 20
) {
	const sweep = Math.min(Math.abs(a1 - a0), 2 * Math.PI);
	if (!sweep) return b;
	const start = a1 < a0 ? a0 - sweep : a0;
	const count = Math.max(Math.ceil(segs), Math.ceil(sweep / (Math.PI / 2)));
	const point = (r: number, a: number): Vec2 => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
	for (let i = 0; i < count; i++) {
		const a = start + sweep * i / count;
		const next = start + sweep * (i + 1) / count;
		const outer = [point(rOut, a), point(rOut, next)];
		const inner = rIn > 0 ? [point(rIn, next), point(rIn, a)] : [point(0, a)];
		b.prism([...outer, ...inner], z0, z1, l);
	}
	return b;
}

export function uHedge(
	b: Builder, cx: number, cy: number, w: number, d: number, z0: number, z1: number,
	yaw: number, rim: number, openSide: 'N' | 'S' | 'E' | 'W', l: Look
) {
	const quarterTurn = { N: 0, W: 1, S: 2, E: 3 }[openSide];
	const angle = yaw + quarterTurn * Math.PI / 2;
	const [width, depth] = quarterTurn % 2 ? [d, w] : [w, d];
	const box = (x: number, y: number, breadth: number, length: number, top: number, material: Look) => {
		const [dx, dy] = rot2(x, y, angle);
		rbox(b, cx + dx, cy + dy, z0, top, breadth, length, angle, material);
	};
	box(0, (rim - depth) / 2, width, rim, z1, l);
	for (const sign of [-1, 1]) box(sign * (width - rim) / 2, rim / 2, rim, depth - rim, z1, l);
	box(0, rim / 2, width - 2 * rim, depth - rim, z0 + (z1 - z0) * 0.22, ROT_LOOK.hedgeDark);
	return b;
}

/** Joins two corresponding counterclockwise rectangular rings, lower ring first. */
function rectangularMesh(b: Builder, bottom: Vec3[], top: Vec3[], l: Look) {
	const indices = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7];
	for (let i = 0; i < 4; i++) {
		const j = (i + 1) % 4;
		indices.push(i, j, j + 4, i, j + 4, i + 4);
	}
	return b.add({ kind: 'mesh', positions: [...bottom, ...top].flat(), indices }, l);
}

export function solarRoof(b: Builder, cx: number, cy: number, zTop: number, w: number, d: number, yaw: number, tilt = 0.08) {
	const inset = Math.min(0.18, w / 8, d / 8);
	const slope = Math.tan(tilt);
	const capHeight = 0.12 + Math.abs(slope) * d / 2;
	const roofZ = (y: number) => zTop + capHeight + y * slope;
	const ring = (x: number, width: number, depth: number, height: (y: number) => number): Vec3[] =>
		rectPoly(x, 0, width, depth, 0).map(([u, v]) => {
			const [dx, dy] = rot2(u, v, yaw);
			return [cx + dx, cy + dy, height(v)];
		});
	rectangularMesh(b, ring(0, w, d, () => zTop), ring(0, w, d, roofZ), ROT_LOOK.solarTrim);
	const panelW = w - 2 * inset;
	const panelD = d - 2 * inset;
	rectangularMesh(b, ring(0, panelW, panelD, roofZ), ring(0, panelW, panelD, (y) => roofZ(y) + 0.035), ROT_LOOK.solar);
	for (const fraction of [-1 / 4, 0, 1 / 4]) {
		const x = fraction * panelW;
		const ribWidth = Math.min(0.045, panelW / 16);
		rectangularMesh(b, ring(x, ribWidth, panelD, (y) => roofZ(y) + 0.035), ring(x, ribWidth, panelD, (y) => roofZ(y) + 0.055), ROT_LOOK.solarTrim);
	}
	return b;
}

export function hopper(
	b: Builder, cx: number, cy: number, z0: number, z1: number,
	wBot: number, dBot: number, wTop: number, dTop: number, yaw: number, l: Look
) {
	const bottom = rectPoly(cx, cy, wBot, dBot, yaw).map(([x, y]): Vec3 => [x, y, z0]);
	const top = rectPoly(cx, cy, wTop, dTop, yaw).map(([x, y]): Vec3 => [x, y, z1]);
	return rectangularMesh(b, bottom, top, l);
}

type FrameOptions = { xBrace?: boolean; deckLook?: Look; railH?: number };

export function openFrame(
	b: Builder, cx: number, cy: number, z0: number, z1: number, w: number, d: number,
	yaw: number, storeys: number, baysX: number, baysY: number, postR: number, l: Look,
	{ xBrace = false, deckLook, railH = 0 }: FrameOptions = {}
) {
	const corners = rectPoly(0, 0, w, d, 0);
	const bays = [baysX, baysY, baysX, baysY];
	const levelH = (z1 - z0) / storeys;
	const point = ([x, y]: Vec2, z: number): Vec3 => {
		const [dx, dy] = rot2(x, y, yaw);
		return [cx + dx, cy + dy, z];
	};
	for (let side = 0; side < 4; side++) {
		const [x, y] = corners[side];
		const [nx, ny] = corners[(side + 1) % 4];
		const bayCount = bays[side];
		const along = (i: number): Vec2 => [x + (nx - x) * i / bayCount, y + (ny - y) * i / bayCount];
		for (let i = 0; i < bayCount; i++) {
			const a = along(i);
			const end = along(i + 1);
			const [px, py] = point(a, z0);
			rbox(b, px, py, z0, z1 + railH, postR * 2, postR * 2, yaw, l);
			for (let level = 0; level <= storeys; level++) {
				const z = z0 + level * levelH;
				b.rod(point(a, z), point(end, z), postR, l, 4);
				if (railH > 0) b.rod(point(a, z + railH), point(end, z + railH), postR / 2, l, 4);
				if (xBrace && level < storeys) {
					b.rod(point(a, z), point(end, z + levelH), postR / 2, l, 4);
					b.rod(point(end, z), point(a, z + levelH), postR / 2, l, 4);
				}
			}
		}
	}
	if (deckLook) {
		for (let level = 1; level <= storeys; level++) {
			const z = z0 + level * levelH;
			rbox(b, cx, cy, z - postR, z, w, d, yaw, deckLook);
		}
	}
	return b;
}

/** The clear channel follows the slope while the wall sections stay vertical. */
export function uRamp(b: Builder, from: Vec3, to: Vec3, width: number, wallH: number, floorT: number, l: Look) {
	const dx = to[0] - from[0];
	const dy = to[1] - from[1];
	const rise = to[2] - from[2];
	const run = Math.hypot(dx, dy);
	const half = width / 2;
	const wallT = Math.min(floorT, width / 4);
	if (run === 0) {
		if (rise === 0) return b;
		// Treat a vertical run as a channel with its opening toward +X.
		const z0 = Math.min(from[2], to[2]);
		const z1 = Math.max(from[2], to[2]);
		const [x, y] = from;
		rbox(b, x - floorT / 2, y, z0, z1, floorT, width, 0, l);
		if (wallH > 0) {
			for (const sign of [-1, 1])
				rbox(b, x + wallH / 2, y + sign * (half - wallT / 2), z0, z1, wallH, wallT, 0, l);
		}
		return b;
	}
	const forward: Vec3 = [dx / run, dy / run, 0];
	const right: Vec3 = [forward[1], -forward[0], 0];
	const strip = (offset: number, breadth: number, low: number, high: number) => {
		const profile: Vec2[] = [[0, low], [run, low + rise], [run, high + rise], [0, high]];
		const origin: Vec3 = [from[0] + right[0] * offset, from[1] + right[1] * offset, from[2]];
		b.extrude(profile, origin, forward, [0, 0, 1], right, breadth, l);
	};
	strip(-half, width, -floorT, 0);
	if (wallH > 0) {
		strip(-half, wallT, 0, wallH);
		strip(half - wallT, wallT, 0, wallH);
	}
	return b;
}

type StepOptions = { thickness?: number; solid?: boolean; wallH?: number };

/** Start and width follow Builder.steps: width extends to the left of the run. */
export function rotSteps(
	b: Builder, start: Vec3, yaw: number, run: number, rise: number, width: number, count: number,
	l: Look, { thickness = 0.35, solid = false, wallH = 0 }: StepOptions = {}
) {
	const tread = run / count;
	const step = rise / count;
	const wallT = Math.min(thickness, width / 4);
	for (let i = 0; i < count; i++) {
		const distance = (i + 0.5) * tread;
		const prev = start[2] + i * step;
		const top = prev + step;
		const bottom = solid && rise >= 0 ? start[2] : Math.min(prev, top) - thickness;
		const [dx, dy] = rot2(distance, width / 2, yaw);
		rbox(b, start[0] + dx, start[1] + dy, bottom, top, tread, width, yaw, l);
		if (wallH > 0) {
			for (const offset of [wallT / 2, width - wallT / 2]) {
				const [wx, wy] = rot2(distance, offset, yaw);
				rbox(b, start[0] + wx, start[1] + wy, top, top + wallH, tread, wallT, yaw, l);
			}
		}
	}
	return b;
}

export function skyTube(b: Builder, a: Vec3, bPt: Vec3, r: number, l: Look) {
	return b.rod(a, bPt, r, l);
}

export function pier(b: Builder, cx: number, cy: number, z0: number, z1: number, size: number, l: Look, round = false) {
	return round ? drum(b, cx, cy, size / 2, z0, z1, l) : rbox(b, cx, cy, z0, z1, size, size, 0, l);
}

export function makeScene(id: string, title: string, b: Builder, camera: LabCamera = ROT_CAMERA): LabScene {
	return { id, title, drawables: b.parts, camera, focus: ROT_FOCUS };
}
