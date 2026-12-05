// Lab B (#186): throwaway primitives for fast test-house evolution. Not library code.
import type { Drawable, Finish } from '$lib/scene/surface';
import type { ViewFit } from '$lib/scene/stage';

export type V3 = readonly [number, number, number];
export type Tone = keyof typeof labTones;
export type LabHouse = Readonly<{ drawables: Drawable[]; fit: ViewFit; title: string }>;

/** Lab colours, set as CSS custom properties on the stage wrapper. */
export const labTones = {
	concrete: '#d2cec6',
	concreteDark: '#b9b4ab',
	wood: '#d9b98a',
	white: '#f4f2ee',
	solar: '#2c3a5e',
	tube: '#2a2a2c',
	orange: '#ec6a2a',
	cobalt: '#3443c9',
	teal: '#3f9e9b',
	hedge: '#4f8a3a',
	navy: '#253c74',
	sage: '#7fa264',
	olive: '#6d9550',
	butter: '#ecd774',
	peach: '#e3aa9a',
	terracotta: '#d3735c',
	glass: '#a9c8e8',
	paperWall: '#f1ede3',
	base: '#e9e4d6',
	cyan: '#55a9a8',
	slate: '#4f6fa8',
	mint: '#8ff0c8',
	yellow: '#efce62',
	trunk: '#8a6a4a',
	leaf: '#7ba66a',
	cream: '#efe4c4'
} as const;

export const labStyle = Object.entries(labTones)
	.map(([key, value]) => `--lab-${key}: ${value}`)
	.join('; ');

export const deg = (value: number) => (value * Math.PI) / 180;
const smooth = { creaseAngleRad: deg(40) };

/** Collects drawables with unique ids. */
export class Build {
	readonly parts: Drawable[] = [];
	#n = 0;

	add(
		tone: Tone,
		shape: Drawable['shape'],
		finish: Finish = 'matte',
		extra: Partial<Drawable> = {}
	) {
		this.parts.push({
			id: `p${this.#n++}`,
			shape,
			color: `--lab-${tone}`,
			finish,
			...(finish === 'glass' ? { opacity: '--alpha-hull' } : {}),
			...extra
		} as Drawable);
		return this;
	}

	/** Axis box from its bottom centre. */
	box(tone: Tone, [x, y, z]: V3, [w, d, h]: V3, rotation = 0, finish: Finish = 'matte') {
		return this.add(
			tone,
			{ kind: 'box', center: [x, y, z + h / 2], size: [w, d, h], rotation },
			finish
		);
	}

	/** Vertical cylinder from its bottom centre. */
	cyl(tone: Tone, [x, y, z]: V3, r: number, h: number, sides = 28, finish: Finish = 'matte') {
		const polygon = Array.from({ length: sides }, (_, i) => {
			const a = (i / sides) * Math.PI * 2;
			return [x + Math.cos(a) * r, y + Math.sin(a) * r] as const;
		});
		return this.add(tone, { kind: 'prism', polygon, base: z, top: z + h }, finish, smooth);
	}

	/** Upright ring wall (annulus) from its bottom centre. */
	ring(tone: Tone, [x, y, z]: V3, r: number, t: number, h: number, sides = 28, arc = 1) {
		const positions: number[] = [];
		const indices: number[] = [];
		const steps = Math.round(sides * arc);
		for (let i = 0; i <= steps; i++) {
			const a = (i / sides) * Math.PI * 2;
			const c = Math.cos(a);
			const s = Math.sin(a);
			for (const rr of [r, r - t])
				for (const zz of [z, z + h]) positions.push(x + c * rr, y + s * rr, zz);
		}
		for (let i = 0; i < steps; i++) {
			const a = i * 4;
			const b = a + 4;
			// outer, inner, top
			indices.push(a, b, b + 1, a, b + 1, a + 1);
			indices.push(a + 2, a + 3, b + 3, a + 2, b + 3, b + 2);
			indices.push(a + 1, b + 1, b + 3, a + 1, b + 3, a + 3);
		}
		return this.add(tone, { kind: 'mesh', positions, indices }, 'matte', smooth);
	}

	/** Eight corners (bottom four counter-clockwise, then top four) as a closed hexahedron. */
	hexa(tone: Tone, corners: readonly V3[], finish: Finish = 'matte') {
		const positions = corners.flat();
		const indices = [
			0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3,
			0, 4, 3, 4, 7
		];
		return this.add(tone, { kind: 'mesh', positions, indices }, finish);
	}

	/** Straight sloped beam or ramp slab from a to b (top surface points), width w, depth t. */
	beam(tone: Tone, a: V3, b: V3, w: number, t: number, finish: Finish = 'matte') {
		const dx = b[0] - a[0];
		const dy = b[1] - a[1];
		const len = Math.hypot(dx, dy) || 1;
		const nx = (-dy / len) * (w / 2);
		const ny = (dx / len) * (w / 2);
		const c = (p: V3, sx: number, dz: number): V3 => [p[0] + nx * sx, p[1] + ny * sx, p[2] + dz];
		return this.hexa(
			tone,
			[
				c(a, -1, -t),
				c(b, -1, -t),
				c(b, 1, -t),
				c(a, 1, -t),
				c(a, -1, 0),
				c(b, -1, 0),
				c(b, 1, 0),
				c(a, 1, 0)
			],
			finish
		);
	}

	/** U-channel ramp: floor plus two side walls. */
	channel(tone: Tone, a: V3, b: V3, w: number, wall: number, t = 0.35) {
		this.beam(tone, a, b, w, t);
		const dx = b[0] - a[0];
		const dy = b[1] - a[1];
		const len = Math.hypot(dx, dy) || 1;
		const ox = (-dy / len) * (w / 2 - t / 2);
		const oy = (dx / len) * (w / 2 - t / 2);
		for (const s of [-1, 1]) {
			const sa: V3 = [a[0] + ox * s, a[1] + oy * s, a[2] + wall];
			const sb: V3 = [b[0] + ox * s, b[1] + oy * s, b[2] + wall];
			this.beam(tone, sa, sb, t, wall);
		}
		return this;
	}

	/** Horizontal or sloped tube between two points. */
	tube(tone: Tone, a: V3, b: V3, r: number, sides = 14) {
		const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
		const len = Math.hypot(...d) || 1;
		const u: V3 = [d[0] / len, d[1] / len, d[2] / len];
		const ref: V3 = Math.abs(u[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
		const p = norm(cross(u, ref));
		const q = cross(u, p);
		const positions: number[] = [];
		const indices: number[] = [];
		for (let i = 0; i < sides; i++) {
			const ang = (i / sides) * Math.PI * 2;
			const ox = (p[0] * Math.cos(ang) + q[0] * Math.sin(ang)) * r;
			const oy = (p[1] * Math.cos(ang) + q[1] * Math.sin(ang)) * r;
			const oz = (p[2] * Math.cos(ang) + q[2] * Math.sin(ang)) * r;
			positions.push(a[0] + ox, a[1] + oy, a[2] + oz, b[0] + ox, b[1] + oy, b[2] + oz);
		}
		for (let i = 0; i < sides; i++) {
			const j = (i + 1) % sides;
			indices.push(i * 2, j * 2, j * 2 + 1, i * 2, j * 2 + 1, i * 2 + 1);
		}
		const ca = positions.length / 3;
		positions.push(...a, ...b);
		for (let i = 0; i < sides; i++) {
			const j = (i + 1) % sides;
			indices.push(ca, j * 2, i * 2, ca + 1, i * 2 + 1, j * 2 + 1);
		}
		return this.add(tone, { kind: 'mesh', positions, indices }, 'matte', smooth);
	}

	/** Open frame: corner posts plus horizontal rings of rails at the given heights. */
	frame(
		tone: Tone,
		[x, y, z]: V3,
		[w, d]: readonly [number, number],
		levels: readonly number[],
		s = 0.22
	) {
		const top = Math.max(...levels);
		for (const [px, py] of corners(x, y, w, d)) this.box(tone, [px, py, z], [s, s, top - z + s]);
		for (const h of levels) {
			this.box(tone, [x, y - d / 2, h], [w + s, s, s]);
			this.box(tone, [x, y + d / 2, h], [w + s, s, s]);
			this.box(tone, [x - w / 2, y, h], [s, d + s, s]);
			this.box(tone, [x + w / 2, y, h], [s, d + s, s]);
		}
		return this;
	}

	/** Zigzag stair: alternating flights along a face, from z0 to z1, landings at each turn. */
	zigzag(
		tone: Tone,
		[x, y, z0]: V3,
		z1: number,
		axis: 'x' | 'y',
		run: number,
		rise: number,
		w = 1.1,
		t = 0.3
	) {
		let z = z0;
		let dir = 1;
		while (z < z1 - 0.01) {
			const zz = Math.min(z + rise, z1);
			const a: V3 = axis === 'x' ? [x - (dir * run) / 2, y, z] : [x, y - (dir * run) / 2, z];
			const b: V3 = axis === 'x' ? [x + (dir * run) / 2, y, zz] : [x, y + (dir * run) / 2, zz];
			this.steps(tone, a, b, w, t);
			const land: V3 = axis === 'x' ? [b[0] + dir * 0.6, y, zz - t] : [x, b[1] + dir * 0.6, zz - t];
			this.box(tone, land, axis === 'x' ? [1.2, w, t] : [w, 1.2, t]);
			dir = -dir;
			z = zz;
		}
		return this;
	}

	/** Stepped flight: individual treads rising from a to b. */
	steps(tone: Tone, a: V3, b: V3, w: number, t = 0.3) {
		const n = Math.max(3, Math.round((b[2] - a[2]) / 0.45));
		this.beam(tone, [a[0], a[1], a[2] - 0.2], [b[0], b[1], b[2] - 0.2], w, t);
		for (let i = 0; i < n; i++) {
			const f = (i + 0.5) / n;
			const p: V3 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
			const len = Math.hypot(b[0] - a[0], b[1] - a[1]) / n;
			const rot = Math.atan2(b[1] - a[1], b[0] - a[0]);
			this.box(tone, [p[0], p[1], p[2] - 0.2], [len, w, 0.25], rot);
		}
		return this;
	}

	/** Low hedge: a box with a darker crown. */
	hedge([x, y, z]: V3, [w, d]: readonly [number, number], h = 1.1) {
		return this.box('hedge', [x, y, z], [w, d, h]);
	}

	/** Perimeter hedge on a rectangular roof (four strips). */
	hedgeRim([x, y, z]: V3, [w, d]: readonly [number, number], t = 0.9, h = 1.1) {
		this.box('hedge', [x, y - d / 2 + t / 2, z], [w, t, h]);
		this.box('hedge', [x, y + d / 2 - t / 2, z], [w, t, h]);
		this.box('hedge', [x - w / 2 + t / 2, y, z], [t, d - 2 * t, h]);
		this.box('hedge', [x + w / 2 - t / 2, y, z], [t, d - 2 * t, h]);
		return this;
	}

	/** Lollipop tree. */
	tree([x, y, z]: V3, h = 4, r = 1.1) {
		this.box('trunk', [x, y, z], [0.18, 0.18, h * 0.55]);
		return this.cyl('leaf', [x, y, z + h * 0.4], r, h * 0.6, 10);
	}

	/** Cabin with a solar roof plate. */
	cabin([x, y, z]: V3, [w, d, h]: V3, roof: Tone = 'solar') {
		this.box('white', [x, y, z], [w, d, h]);
		return this.box(roof, [x, y, z + h], [w + 0.3, d + 0.3, 0.3]);
	}
}

function corners(x: number, y: number, w: number, d: number) {
	return [
		[x - w / 2, y - d / 2],
		[x + w / 2, y - d / 2],
		[x + w / 2, y + d / 2],
		[x - w / 2, y + d / 2]
	] as const;
}

function cross(a: V3, b: V3): V3 {
	return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(a: V3): V3 {
	const l = Math.hypot(...a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
}
