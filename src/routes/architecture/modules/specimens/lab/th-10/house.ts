import type { Bounds3, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable, Surface } from '../../../../../../lib/scene/surface';
import { block, box, capsule, MeshSink, readBounds, slab, tube } from './geometry';

/** One open scaffold tower: its plan corner, bays, levels and how many open stilt levels. */
export type Tower = Readonly<{
	x: number;
	y: number;
	nx: number;
	ny: number;
	levels: number;
	stilts: number;
}>;

/** A glass tube between two towers, or out of a tower's flank when `to` is absent. */
export type TubeSpec = Readonly<{
	level: number;
	from: number;
	to?: number;
	side?: -1 | 1;
	length?: number;
	bayY?: number;
}>;

/** All knobs of the th-10 capsule-scaffold family. */
export type CapsuleScaffold = Readonly<{
	seed: number;
	bayM: number;
	levelM: number;
	towers: readonly Tower[];
	fill: number;
	overhangM: number;
	squareness: number;
	capsuleHeight: number;
	capsuleWidth: number;
	longX: number;
	accentShare: number;
	solidShare: number;
	accents: readonly Surface['color'][];
	tubes: readonly TubeSpec[];
	tubeRadiusM: number;
	ringStepM: number;
	stair?: Readonly<{ tower: number; levels: number; offsetX: number }>;
	walkway?: Readonly<{ tower: number; level: number; lengthM: number }>;
	green: number;
	memberM: number;
	/** `grid` puts a post on every bay corner, `sparse` only on tower corners and every other node. */
	posts?: 'grid' | 'sparse';
	/** Perimeter beams on every n-th level only; pods carry their own decks between. */
	ringEvery?: number;
	/** `band` wraps a thin dark ribbon, `panel` sets large rounded window panes on the sides. */
	windows?: 'band' | 'panel';
	windowShare?: number;
	/** Pod length in bays; long pods claim the next bay along their axis. */
	podBays?: number;
	/** Least share of the overhang an edge pod always takes. */
	reachMin?: number;
	/** Random shift in metres along the axis of an inner pod, so pods leave the bay grid. */
	stagger?: number;
	/** Pods set on top of each tower's roof, outside the frame. */
	crown?: number;
	/** Shell colour of plain pods and the finish of their window panes. */
	shell?: Surface['color'];
	glazing?: Surface;
}>;

function random(seed: number) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const edge = { color: '--model-section-edge', width: 1, opacity: 0.45, hidden: 0 } as const;
const surfaces = {
	shell: { color: '--model-white', finish: 'matte', preserveColor: true, stroke: edge },
	window: { color: '--model-hole', finish: 'matte', preserveColor: true },
	frame: { color: '--model-grey', finish: 'matte', preserveColor: true },
	deck: { color: '--model-grey', finish: 'matte', preserveColor: true, stroke: edge },
	glass: {
		color: '--model-acrylic',
		finish: 'glass',
		opacity: '--alpha-glass',
		preserveColor: true
	},
	ring: { color: '--model-grey', finish: 'matte', preserveColor: true },
	stair: { color: '--model-grey', finish: 'matte', preserveColor: true, stroke: edge },
	green: { color: '--model-canopy', finish: 'matte', preserveColor: true },
	leaf: { color: '--model-lawn', finish: 'matte', preserveColor: true }
} as const satisfies Record<string, Surface>;

type Sinks = Record<keyof typeof surfaces | string, MeshSink>;

function sinkFor(sinks: Sinks, key: string) {
	return (sinks[key] ??= new MeshSink());
}

function frame(s: Sinks, t: Tower, p: CapsuleScaffold) {
	const m = p.memberM;
	const top = t.levels * p.levelM + 0.3;
	const sparse = p.posts === 'sparse';
	for (let i = 0; i <= t.nx; i++)
		for (let j = 0; j <= t.ny; j++) {
			const corner = (i === 0 || i === t.nx) && (j === 0 || j === t.ny);
			if (sparse && !corner && (i + j) % 2 === 1) continue;
			const x = t.x + i * p.bayM;
			const y = t.y + j * p.bayM;
			box(sinkFor(s, 'frame'), [x - m / 2, y - m / 2, 0], [x + m / 2, y + m / 2, top]);
		}
	const every = p.ringEvery ?? 1;
	for (let level = t.stilts; level <= t.levels; level++) {
		if ((level - t.stilts) % every !== 0 && level !== t.levels) continue;
		const z = level * p.levelM;
		const x1 = t.x + t.nx * p.bayM;
		const y1 = t.y + t.ny * p.bayM;
		for (let j = 0; j <= t.ny; j++) {
			if (sparse && j !== 0 && j !== t.ny) continue;
			const y = t.y + j * p.bayM;
			box(sinkFor(s, 'frame'), [t.x, y - m / 2, z - m], [x1, y + m / 2, z]);
		}
		for (let i = 0; i <= t.nx; i++) {
			if (sparse && i !== 0 && i !== t.nx) continue;
			const x = t.x + i * p.bayM;
			box(sinkFor(s, 'frame'), [x - m / 2, t.y, z - m], [x + m / 2, y1, z]);
		}
	}
}

function hangGreen(s: Sinks, at: Vec3, rng: () => number) {
	const drop = 1 + rng() * 2;
	const count = 4 + Math.floor(rng() * 4);
	for (let k = 0; k < count; k++) {
		const r = 0.25 + rng() * 0.35;
		const key = rng() < 0.55 ? 'green' : 'leaf';
		capsule(
			sinkFor(s, key),
			[at[0] + (rng() - 0.5) * 1.6, at[1] + (rng() - 0.5) * 0.3, at[2] - (k / count) * drop],
			[r * 1.2, r, r * (1.2 + rng())],
			0.9,
			10
		);
	}
}

function windowPanes(s: Sinks, center: Vec3, half: Vec3, alongX: boolean, p: CapsuleScaffold) {
	const share = p.windowShare ?? 0.4;
	const z = center[2] + half[2] * 0.12;
	const long = alongX ? half[0] : half[1];
	const across = alongX ? half[1] : half[0];
	const e = Math.min(0.6, p.squareness + 0.1);
	for (const side of [-1, 1]) {
		const c: [number, number, number] = [center[0], center[1], z];
		const h: [number, number, number] = [0, 0, half[2] * share];
		if (alongX) {
			c[1] += side * (across - 0.08);
			h[0] = long * 0.66;
			h[1] = 0.16;
		} else {
			c[0] += side * (across - 0.08);
			h[1] = long * 0.66;
			h[0] = 0.16;
		}
		capsule(sinkFor(s, 'window'), c, h, e, 16);
	}
}

function endPane(
	s: Sinks,
	center: Vec3,
	half: Vec3,
	alongX: boolean,
	outward: number,
	key: string,
	scale: number
) {
	const axis = alongX ? 0 : 1;
	const long = half[axis];
	const across = alongX ? half[1] : half[0];
	const c: [number, number, number] = [center[0], center[1], center[2] + half[2] * 0.08];
	c[axis] += outward * (long - 0.1);
	const h: [number, number, number] = [0, 0, half[2] * 0.62 * scale];
	h[axis] = 0.2;
	h[1 - axis] = across * 0.72 * scale;
	capsule(sinkFor(s, key), c, h, 0.3, 16);
}

function pod(
	s: Sinks,
	center: Vec3,
	half: Vec3,
	alongX: boolean,
	outward: number,
	p: CapsuleScaffold,
	rng: () => number
) {
	const solid = rng() < p.solidShare;
	const accent = p.accents[Math.floor(rng() * p.accents.length)];
	const shellKey = solid ? `accent:${accent}` : 'shell';
	capsule(sinkFor(s, shellKey), center, half, solid ? p.squareness * 0.7 : p.squareness, 24);
	if (p.windows === 'panel') {
		windowPanes(s, center, half, alongX, p);
		endPane(s, center, half, alongX, -outward, 'window', 0.85);
		if (solid) return;
		if (rng() < p.accentShare) {
			endPane(s, center, half, alongX, outward, 'window', 1.08);
			const c: Vec3 = alongX
				? [center[0] + outward * 0.06, center[1], center[2]]
				: [center[0], center[1] + outward * 0.06, center[2]];
			endPane(s, c, half, alongX, outward, `accent:${accent}`, 0.96);
		} else endPane(s, center, half, alongX, outward, 'window', 0.85);
		return;
	}
	const band: Vec3 = [half[0] + 0.04, half[1] + 0.04, half[2] * 0.2];
	capsule(sinkFor(s, 'window'), [center[0], center[1], center[2] + half[2] * 0.18], band, p.squareness);
	if (solid || rng() > p.accentShare) return;
	const axis = alongX ? 0 : 1;
	const end = [...center] as [number, number, number];
	end[axis] += outward * (half[axis] + 0.02);
	const across = alongX ? half[1] : half[0];
	const size: [number, number, number] = [0, 0, half[2] * 1.25];
	size[axis] = 0.12;
	size[1 - axis] = across * 1.45;
	block(sinkFor(s, 'window'), end, [size[0] + (alongX ? 0 : 0.18), size[1] + (alongX ? 0.18 : 0), size[2] + 0.18]);
	end[axis] += outward * 0.05;
	const inner: Vec3 = [size[0], size[1], size[2]];
	inner[1 - axis] *= 0.62;
	const shift = alongX ? 1 : 0;
	const panel = [...end] as [number, number, number];
	panel[shift] -= across * 0.25;
	block(sinkFor(s, `accent:${accent}`), panel, inner);
}

function capsules(s: Sinks, t: Tower, p: CapsuleScaffold, rng: () => number) {
	const h = p.levelM * p.capsuleHeight;
	const taken = new Set<string>();
	const bays = p.podBays ?? 1;
	for (let level = t.stilts; level < t.levels; level++)
		for (let i = 0; i < t.nx; i++)
			for (let j = 0; j < t.ny; j++) {
				if (taken.has(`${level},${i},${j}`)) continue;
				const top = level === t.levels - 1;
				if (rng() > (top ? p.fill * 0.85 : p.fill)) continue;
				const alongX = rng() < p.longX;
				const z = level * p.levelM;
				const edgeX = i === 0 ? -1 : i === t.nx - 1 ? 1 : 0;
				const edgeY = j === 0 ? -1 : j === t.ny - 1 ? 1 : 0;
				const edgeDir = alongX ? edgeX : edgeY;
				let outward = edgeDir || (rng() < 0.5 ? -1 : 1);
				let cx = t.x + (i + 0.5) * p.bayM;
				let cy = t.y + (j + 0.5) * p.bayM;
				let length = p.bayM * bays - 0.25;
				if (bays > 1) {
					const extra = (bays - 1) * p.bayM;
					const dir = edgeDir ? -edgeDir : 1;
					const ni = alongX ? i + dir : i;
					const nj = alongX ? j : j + dir;
					taken.add(`${level},${ni},${nj}`);
					if (alongX) cx += (dir * extra) / 2;
					else cy += (dir * extra) / 2;
					if (!edgeDir) outward = -dir;
				}
				if (edgeDir) {
					const min = p.reachMin ?? 0.35;
					const reach = p.overhangM * (min + rng() * (1 - min));
					length += reach;
					if (alongX) cx += (outward * reach) / 2;
					else cy += (outward * reach) / 2;
				} else if (p.stagger) {
					const shift = (rng() - 0.5) * 2 * p.stagger;
					if (alongX) cx += shift;
					else cy += shift;
				}
				const width = p.bayM * p.capsuleWidth;
				const half: Vec3 = alongX
					? [length / 2, width / 2, h / 2]
					: [width / 2, length / 2, h / 2];
				block(sinkFor(s, 'deck'), [t.x + (i + 0.5) * p.bayM, t.y + (j + 0.5) * p.bayM, z + 0.06], [p.bayM, p.bayM, 0.14]);
				pod(s, [cx, cy, z + 0.14 + h / 2], half, alongX, outward, p, rng);
				if (j === 0 && level < t.levels - 2 && rng() < p.green)
					hangGreen(s, [t.x + (i + 0.5) * p.bayM, t.y - 0.1, z], rng);
			}
	for (let k = 0; k < (p.crown ?? 0); k++) {
		const i = Math.floor(rng() * t.nx);
		const j = Math.floor(rng() * t.ny);
		const alongX = rng() < p.longX;
		const length = p.bayM * 1.15;
		const width = p.bayM * p.capsuleWidth;
		const half: Vec3 = alongX ? [length / 2, width / 2, h / 2] : [width / 2, length / 2, h / 2];
		const z = t.levels * p.levelM + 0.3 + k * (h + 0.3);
		pod(s, [t.x + (i + 0.5) * p.bayM, t.y + (j + 0.5) * p.bayM, z + h / 2], half, alongX, rng() < 0.5 ? -1 : 1, p, rng);
	}
}

function towerSpan(t: Tower, p: CapsuleScaffold) {
	return { x0: t.x, x1: t.x + t.nx * p.bayM, y0: t.y, y1: t.y + t.ny * p.bayM };
}

function tubes(s: Sinks, p: CapsuleScaffold) {
	for (const spec of p.tubes) {
		const a = towerSpan(p.towers[spec.from], p);
		const z = spec.level * p.levelM + p.levelM * p.capsuleHeight * 0.55;
		const y = a.y0 + ((spec.bayY ?? 0) + 0.5) * p.bayM;
		let x0: number;
		let x1: number;
		if (spec.to !== undefined) {
			const b = towerSpan(p.towers[spec.to], p);
			x0 = a.x1 - 0.6;
			x1 = b.x0 + 0.6;
		} else if ((spec.side ?? 1) > 0) {
			x0 = a.x1 - 0.6;
			x1 = a.x1 + (spec.length ?? 6);
		} else {
			x0 = a.x0 - (spec.length ?? 6);
			x1 = a.x0 + 0.6;
		}
		tube(sinkFor(s, 'glass'), x0, x1, y, z, p.tubeRadiusM);
		const rings = Math.max(1, Math.round((x1 - x0) / p.ringStepM));
		for (let k = 0; k <= rings; k++) {
			const x = x0 + ((x1 - x0) * k) / rings;
			tube(sinkFor(s, 'ring'), x - 0.05, x + 0.05, y, z, p.tubeRadiusM + 0.06, 18);
		}
		box(sinkFor(s, 'frame'), [x0, y - 0.05, z - p.tubeRadiusM - 0.12], [x1, y + 0.05, z - p.tubeRadiusM - 0.02]);
	}
}

function stair(s: Sinks, p: CapsuleScaffold) {
	if (!p.stair) return;
	const t = towerSpan(p.towers[p.stair.tower], p);
	const run = p.bayM * 1.2;
	const x0 = t.x0 + p.stair.offsetX;
	const yA = t.y0 - 0.9;
	const yB = t.y0 - 2.2;
	const rise = p.levelM / 2;
	const flights = p.stair.levels * 2;
	for (let k = 0; k < flights; k++) {
		const z = k * rise;
		const forward = k % 2 === 0;
		const y = forward ? yA : yB;
		const a: Vec3 = [forward ? x0 : x0 + run, y, z];
		const b: Vec3 = [forward ? x0 + run : x0, y, z + rise];
		slab(sinkFor(s, 'stair'), a, b, 1.1, 0.14);
		slab(sinkFor(s, 'frame'), [a[0], y - 0.55, a[2] + 0.95], [b[0], y - 0.55, b[2] + 0.95], 0.05, 0.05);
		const lx = forward ? x0 + run : x0;
		box(sinkFor(s, 'stair'), [lx - (forward ? 0 : 1.2), yB - 0.55, z + rise - 0.14], [lx + (forward ? 1.2 : 0), yA + 0.55, z + rise]);
		box(sinkFor(s, 'frame'), [lx - 0.06, yB - 0.06, 0], [lx + 0.06, yB + 0.06, z + rise]);
	}
}

function walkway(s: Sinks, p: CapsuleScaffold) {
	if (!p.walkway) return;
	const t = towerSpan(p.towers[p.walkway.tower], p);
	const z = p.walkway.level * p.levelM;
	const y0 = t.y0 - 1.6;
	const x1 = t.x1 + p.walkway.lengthM;
	box(sinkFor(s, 'deck'), [t.x0 - 1, y0, z - 0.16], [x1, t.y0, z]);
	box(sinkFor(s, 'frame'), [t.x0 - 1, y0 - 0.03, z + 0.95], [x1, y0 + 0.03, z + 1.0]);
	for (let x = t.x0; x <= x1; x += p.bayM)
		box(sinkFor(s, 'frame'), [x - 0.08, y0 + 0.1, 0], [x + 0.08, y0 + 0.26, z]);
}

/** The th-10 capsule scaffold as merged model drawables and their bounds. */
export function createCapsuleScaffold(
	id: string,
	p: CapsuleScaffold
): Readonly<{ drawables: readonly Drawable[]; bounds: Bounds3 }> {
	const rng = random(p.seed);
	const s: Sinks = {};
	for (const tower of p.towers) {
		frame(s, tower, p);
		capsules(s, tower, p, rng);
	}
	tubes(s, p);
	stair(s, p);
	walkway(s, p);
	const drawables = Object.entries(s)
		.toSorted(([a], [b]) => Number(a === 'glass') - Number(b === 'glass'))
		.map(([key, sink]) => {
			const surface: Surface = key.startsWith('accent:')
				? {
						color: key.slice('accent:'.length) as Surface['color'],
						finish: 'matte',
						preserveColor: true,
						stroke: edge
					}
				: key === 'window' && p.glazing
					? p.glazing
					: key === 'shell' && p.shell
						? { ...surfaces.shell, color: p.shell }
						: surfaces[key as keyof typeof surfaces];
			const smooth = key === 'shell' || key === 'window' || key === 'green' || key === 'leaf' || key === 'glass' || key === 'ring' || key.startsWith('accent:');
			return sink.drawable(`${id}/${key}`, surface, smooth ? 1.2 : 0.6);
		})
		.filter((drawable): drawable is Drawable => drawable !== undefined);
	return { drawables, bounds: readBounds(drawables) };
}
