// Lab I (#186): throwaway primitives for fast test-house evolution. Not library code.
import type { Drawable, Finish } from '$lib/scene/surface';
import type { ViewFit } from '$lib/scene/stage';

export type V3 = readonly [number, number, number];
export type Tone = string;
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
	cream: '#efe4c4',
	red: '#d8413a',
	crimson: '#c3283a',
	steel: '#4d6fa8',
	duct: '#8fb4dc',
	ductDeep: '#3557b8',
	pink: '#eeb4bb',
	pinkSign: '#f2c4c8',
	purple: '#8a4fd0',
	violet: '#a46ae0',
	pale: '#eceae4',
	pencil: '#c9c7c2',
	black: '#2b2b2e',
	charcoal: '#3a3b3f',
	mintGlass: '#a8d8c4',
	mintWall: '#9fbfae',
	earth: '#9a6e52',
	earthLight: '#c09a7c',
	earthDark: '#7a5440',
	asphalt: '#5c5856',
	paving: '#9aa6a0',
	curtain: '#c43a3a',
	stage: '#b07a4a',
	water: '#8cc7e0',
	awningBlue: '#5a6aa8',
	louver: '#5a7cc8',
	greenhouse: '#9fd2b0',
	plant: '#6f9a5a',
	bone: '#ede8dd',
	boneShade: '#d9d3c6',
	abyss: '#1c1c20',
	ink: '#1d1d22',
	signal: '#d3312b',
	prussian: '#1d4677',
	prussianInk: '#123a6a',
	paper: '#f3efe6',
	navyTower: '#28366e',
	tank: '#8fd3c6',
	mustard: '#d3a43a',
	hallConcrete: '#b4b2ad',
	plinthConcrete: '#9d9b96',
	skyRoof: '#8fb8de',
	garage: '#3c3d40',
	copper: '#c48c62',
	cork: '#bf8457',
	corkDark: '#a96f45',
	strut: '#2f3034',
	terrCream: '#ead8b8',
	terrCharcoal: '#2c2d30',
	stripeW: '#f2f0ea',
	stripeB: '#1e1e21',
	rust: '#8e8378',
	pane: '#5c6a70'
} as const;

/** Generated tones (gradient bands) registered by the house modules at load time. */
export const extraTones: Record<string, string> = {};

/** Lab translucency tokens for acrylic and frosted glass. */
export const labAlphas: Record<string, number> = {
	shell: 0.16,
	frost: 0.5,
	amber: 0.62,
	clear: 0.22
};

export const labStyle = () =>
	[
		...Object.entries({ ...labTones, ...extraTones }).map(([key, value]) => `--lab-${key}: ${value}`),
		...Object.entries(labAlphas).map(([key, value]) => `--alpha-${key}: ${value}`)
	].join('; ');

export const deg = (value: number) => (value * Math.PI) / 180;
const smooth = { creaseAngleRad: deg(40) };

/** Collects drawables with unique ids. */
export class Build {
	readonly parts: Drawable[] = [];
	#n = 0;
	/** Optional ink outline applied to every new part (line-drawing look). */
	ink: Drawable['stroke'] | null = null;
	/** Extra surface fields merged into every new part (flat fill, hatching). */
	look: Partial<Drawable> = {};
	/** Model-material grain per tone. */
	grain: Partial<Record<Tone, { amount: number; cellM: number }>> = {};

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
			...(this.ink ? { stroke: this.ink } : {}),
			...(finish === 'line' ? {} : this.look),
			...(this.grain[tone] ? { grain: this.grain[tone] } : {}),
			...extra
		} as Drawable);
		return this;
	}

	/** Axis box from its bottom centre. */
	box(
		tone: Tone,
		[x, y, z]: V3,
		[w, d, h]: V3,
		rotation = 0,
		finish: Finish = 'matte',
		extra: Partial<Drawable> = {}
	) {
		return this.add(
			tone,
			{ kind: 'box', center: [x, y, z + h / 2], size: [w, d, h], rotation },
			finish,
			extra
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

/** Thin rod between two points (structural member). */
export function rod(b: Build, tone: Tone, a: V3, c: V3, r = 0.12) {
	b.tube(tone, a, c, r, 6);
	const last = b.parts.length - 1;
	b.parts[last] = {
		...b.parts[last],
		creaseAngleRad: deg(75),
		stroke: { color: `--lab-${tone}`, width: 1, opacity: 0.85 }
	} as Drawable;
	return b;
}

/** Planar truss between a and c with chords offset by `up` (vector), n panels, Warren diagonals. */
export function truss(b: Build, tone: Tone, a: V3, c: V3, up: V3, n: number, r = 0.12) {
	const at = (f: number, k: number): V3 => [
		a[0] + (c[0] - a[0]) * f + up[0] * k,
		a[1] + (c[1] - a[1]) * f + up[1] * k,
		a[2] + (c[2] - a[2]) * f + up[2] * k
	];
	rod(b, tone, at(0, 0), at(1, 0), r * 1.3);
	rod(b, tone, at(0, 1), at(1, 1), r * 1.3);
	for (let i = 0; i <= n; i++) rod(b, tone, at(i / n, 0), at(i / n, 1), r);
	for (let i = 0; i < n; i++) rod(b, tone, at(i / n, i % 2), at((i + 1) / n, (i + 1) % 2), r);
	return b;
}

/** Box truss bridge from a to c (deck centreline), width w, height h. */
export function trussBridge(
	b: Build,
	tone: Tone,
	a: V3,
	c: V3,
	w: number,
	h: number,
	n: number,
	deck: Tone | null = null,
	r = 0.12
) {
	const dx = c[0] - a[0];
	const dy = c[1] - a[1];
	const len = Math.hypot(dx, dy) || 1;
	const ox = (-dy / len) * (w / 2);
	const oy = (dx / len) * (w / 2);
	for (const s of [-1, 1]) {
		truss(
			b,
			tone,
			[a[0] + ox * s, a[1] + oy * s, a[2]],
			[c[0] + ox * s, c[1] + oy * s, c[2]],
			[0, 0, h],
			n,
			r
		);
	}
	for (let i = 0; i <= n; i++) {
		const f = i / n;
		const p: V3 = [a[0] + dx * f, a[1] + dy * f, a[2] + (c[2] - a[2]) * f];
		rod(b, tone, [p[0] - ox, p[1] - oy, p[2] + h], [p[0] + ox, p[1] + oy, p[2] + h], r);
	}
	if (deck) b.beam(deck, [a[0], a[1], a[2] + 0.1], [c[0], c[1], c[2] + 0.1], w, 0.3);
	return b;
}

/** Lattice tower: four posts, rings every `step`, X bracing on all faces. */
export function lattice(
	b: Build,
	tone: Tone,
	[x, y, z]: V3,
	w: number,
	d: number,
	h: number,
	step = 3,
	r = 0.14
) {
	const c = corners(x, y, w, d);
	const n = Math.max(1, Math.round(h / step));
	for (const [px, py] of c) rod(b, tone, [px, py, z], [px, py, z + h], r * 1.4);
	for (let i = 0; i <= n; i++) {
		const zz = z + (h * i) / n;
		for (let k = 0; k < 4; k++) {
			const p = c[k];
			const q = c[(k + 1) % 4];
			rod(b, tone, [p[0], p[1], zz], [q[0], q[1], zz], r);
		}
	}
	for (let i = 0; i < n; i++) {
		const z0 = z + (h * i) / n;
		const z1 = z + (h * (i + 1)) / n;
		for (let k = 0; k < 4; k++) {
			const p = c[k];
			const q = c[(k + 1) % 4];
			rod(b, tone, [p[0], p[1], z0], [q[0], q[1], z1], r * 0.8);
			rod(b, tone, [q[0], q[1], z0], [p[0], p[1], z1], r * 0.8);
		}
	}
	return b;
}

/** Hemisphere (or spherical cap) mesh. */
export function dome(
	b: Build,
	tone: Tone,
	[x, y, z]: V3,
	r: number,
	finish: Finish = 'matte',
	rings = 8,
	sides = 24,
	ribs: Tone | null = null
) {
	const positions: number[] = [];
	const indices: number[] = [];
	for (let i = 0; i <= rings; i++) {
		const phi = (i / rings) * (Math.PI / 2);
		for (let j = 0; j < sides; j++) {
			const th = (j / sides) * Math.PI * 2;
			positions.push(
				x + Math.cos(th) * Math.cos(phi) * r,
				y + Math.sin(th) * Math.cos(phi) * r,
				z + Math.sin(phi) * r
			);
		}
	}
	for (let i = 0; i < rings; i++)
		for (let j = 0; j < sides; j++) {
			const a = i * sides + j;
			const bb = i * sides + ((j + 1) % sides);
			indices.push(a, bb, bb + sides, a, bb + sides, a + sides);
		}
	b.add(tone, { kind: 'mesh', positions, indices }, finish, {
		creaseAngleRad: deg(50)
	} as Partial<Drawable>);
	if (ribs) {
		for (let j = 0; j < 8; j++) {
			const th = (j / 8) * Math.PI;
			let prev: V3 | null = null;
			for (let i = 0; i <= 12; i++) {
				const phi = Math.PI * (i / 12);
				const p: V3 = [
					x + Math.cos(th) * Math.cos(phi) * r,
					y + Math.sin(th) * Math.cos(phi) * r,
					z + Math.sin(phi) * r
				];
				if (prev) rod(b, ribs, prev, p, 0.1);
				prev = p;
			}
		}
	}
	return b;
}

/** Extruded 2D profile (fan-triangulable from vertex 0). Profile (u,v) maps to origin + u*U + v*V, extruded along D. */
export function extrude(
	b: Build,
	tone: Tone,
	profile: readonly (readonly [number, number])[],
	o: V3,
	U: V3,
	V: V3,
	D: V3,
	finish: Finish = 'matte'
) {
	const n = profile.length;
	const positions: number[] = [];
	for (const k of [0, 1])
		for (const [u, v] of profile)
			positions.push(
				o[0] + U[0] * u + V[0] * v + D[0] * k,
				o[1] + U[1] * u + V[1] * v + D[1] * k,
				o[2] + U[2] * u + V[2] * v + D[2] * k
			);
	const indices: number[] = [];
	for (let i = 1; i < n - 1; i++) {
		indices.push(0, i, i + 1);
		indices.push(n, n + i + 1, n + i);
	}
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n;
		indices.push(i, j, n + j, i, n + j, n + i);
	}
	return b.add(tone, { kind: 'mesh', positions, indices }, finish);
}

/** Quarter-round fillet profile filling the corner at the origin, radius r, pointing along (+u,+v). */
export function fillet(r: number, steps = 6): [number, number][] {
	const p: [number, number][] = [[0, 0]];
	for (let i = 0; i <= steps; i++) {
		const t = (i / steps) * (Math.PI / 2);
		p.push([r - r * Math.cos(t), r - r * Math.sin(t)]);
	}
	return p;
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

/** Moves every part added since index `from` by (dx, dy, dz). */
export function shift(b: Build, from: number, dx: number, dy: number, dz = 0) {
	for (let i = from; i < b.parts.length; i++) {
		const part = b.parts[i];
		const s = part.shape as { kind: string } & Record<string, unknown>;
		let shape: unknown = s;
		if (s.kind === 'box') {
			const c = s.center as number[];
			shape = { ...s, center: [c[0] + dx, c[1] + dy, c[2] + dz] };
		} else if (s.kind === 'prism') {
			shape = {
				...s,
				polygon: (s.polygon as number[][]).map(([x, y]) => [x + dx, y + dy]),
				base: (s.base as number) + dz,
				top: (s.top as number) + dz
			};
		} else if (s.kind === 'mesh') {
			const pos = (s.positions as number[]).map(
				(v, k) => v + (k % 3 === 0 ? dx : k % 3 === 1 ? dy : dz)
			);
			shape = { ...s, positions: pos };
		}
		b.parts[i] = { ...part, shape } as Drawable;
	}
	return b;
}

const emptyMesh = { kind: 'mesh', positions: [], indices: [] } as const;

/** Explicit line set (no fill), e.g. tile joints. */
export function lines(b: Build, tone: Tone, segments: number[], width = 1, opacity = 0.9) {
	if (!segments.length) return b;
	return b.add(tone, emptyMesh as unknown as Drawable['shape'], 'line', {
		fillVisible: false,
		strokeSegments: segments,
		stroke: { color: `--lab-${tone}`, width, opacity }
	} as Partial<Drawable>);
}

/** Tile joints on the side faces (and top) of an axis box given from its bottom centre. */
export function tileJoints(
	[x, y, z]: V3,
	[w, d, h]: V3,
	cell: number,
	faces: readonly ('-x' | '+x' | '-y' | '+y' | 'top')[] = ['-x', '+x', '-y', '+y', 'top'],
	eps = 0.025
) {
	const s: number[] = [];
	const x0 = x - w / 2 - eps;
	const x1 = x + w / 2 + eps;
	const y0 = y - d / 2 - eps;
	const y1 = y + d / 2 + eps;
	const z1 = z + h + eps;
	const nu = (len: number) => Math.max(1, Math.round(len / cell));
	const seg = (a: V3, c: V3) => s.push(...a, ...c);
	for (const f of faces) {
		if (f === '-y' || f === '+y') {
			const yy = f === '-y' ? y0 : y1;
			const n = nu(w);
			for (let i = 1; i < n; i++) seg([x0 + (w * i) / n, yy, z], [x0 + (w * i) / n, yy, z + h]);
			const m = nu(h);
			for (let i = 1; i < m; i++) seg([x0, yy, z + (h * i) / m], [x1, yy, z + (h * i) / m]);
		} else if (f === '-x' || f === '+x') {
			const xx = f === '-x' ? x0 : x1;
			const n = nu(d);
			for (let i = 1; i < n; i++) seg([xx, y0 + (d * i) / n, z], [xx, y0 + (d * i) / n, z + h]);
			const m = nu(h);
			for (let i = 1; i < m; i++) seg([xx, y0, z + (h * i) / m], [xx, y1, z + (h * i) / m]);
		} else {
			const n = nu(w);
			for (let i = 1; i < n; i++) seg([x0 + (w * i) / n, y0, z1], [x0 + (w * i) / n, y1, z1]);
			const m = nu(d);
			for (let i = 1; i < m; i++) seg([x0, y0 + (d * i) / m, z1], [x1, y0 + (d * i) / m, z1]);
		}
	}
	return s;
}

/** Arch profile (u right, v up) of width w and total height h: rectangle with a semicircular top. */
export function archProfile(w: number, h: number, steps = 10): [number, number][] {
	const r = w / 2;
	const p: [number, number][] = [
		[0, 0],
		[w, 0],
		[w, h - r]
	];
	for (let i = 1; i < steps; i++) {
		const t = (i / steps) * Math.PI;
		p.push([r + Math.cos(t) * r, h - r + Math.sin(t) * r]);
	}
	p.push([0, h - r]);
	return p;
}

// ---- Lab I additions: polygons, gradient bands, dot screens, translucent slabs ----

export type Poly = readonly V3[];

/** Planar convex polygons (counter-clockwise seen from outside) fan-triangulated into one mesh. */
export function polys(b: Build, tone: Tone, list: readonly Poly[], finish: Finish = 'matte', extra: Partial<Drawable> = {}) {
	const positions: number[] = [];
	const indices: number[] = [];
	for (const poly of list) {
		if (poly.length < 3) continue;
		const o = positions.length / 3;
		for (const p of poly) positions.push(...p);
		for (let i = 1; i < poly.length - 1; i++) indices.push(o, o + i, o + i + 1);
	}
	if (!indices.length) return b;
	return b.add(tone, { kind: 'mesh', positions, indices }, finish, extra);
}

/** Rectangle on a plane: origin plus u and v edge vectors (u × v points outward). */
export function quad(o: V3, u: V3, v: V3): Poly {
	return [o, add(o, u), add(add(o, u), v), add(o, v)];
}

export function add(a: V3, c: V3): V3 {
	return [a[0] + c[0], a[1] + c[1], a[2] + c[2]];
}

function hex(c: string) {
	const n = parseInt(c.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 2.2);
}

function toHex(rgb: number[]) {
	return (
		'#' +
		rgb
			.map((v) => Math.round(Math.max(0, Math.min(1, v)) ** (1 / 2.2) * 255).toString(16).padStart(2, '0'))
			.join('')
	);
}

/** Registers n tones `${name}0..` sampled evenly (linear light) through the colour stops. */
export function gradient(name: string, stops: readonly string[], n: number): Tone[] {
	const lin = stops.map(hex);
	const out: Tone[] = [];
	for (let i = 0; i < n; i++) {
		const t = (i / Math.max(1, n - 1)) * (lin.length - 1);
		const k = Math.min(lin.length - 2, Math.floor(t));
		const f = t - k;
		extraTones[`${name}${i}`] = toHex(lin[k].map((v, j) => v + (lin[k + 1][j] - v) * f));
		out.push(`${name}${i}`);
	}
	return out;
}

function dot(a: V3, c: V3) {
	return a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
}

export function clip(poly: Poly, d: V3, c: number, keepAbove: boolean): V3[] {
	const out: V3[] = [];
	const f = (p: V3) => (keepAbove ? dot(p, d) - c : c - dot(p, d));
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i];
		const bb = poly[(i + 1) % poly.length];
		const fa = f(a);
		const fb = f(bb);
		if (fa >= 0) out.push(a);
		if (fa * fb < 0) {
			const t = fa / (fa - fb);
			out.push([a[0] + (bb[0] - a[0]) * t, a[1] + (bb[1] - a[1]) * t, a[2] + (bb[2] - a[2]) * t]);
		}
	}
	return out;
}

/** Slices polygons into bands along direction `d`, one tone per band: a smooth banded gradient. */
export function bands(b: Build, list: readonly Poly[], d: V3, tones: readonly Tone[], extra: Partial<Drawable> = {}) {
	const ts = list.flatMap((p) => p.map((q) => dot(q, d)));
	const lo = Math.min(...ts);
	const hi = Math.max(...ts);
	const n = tones.length;
	for (let k = 0; k < n; k++) {
		const c0 = lo + ((hi - lo) * k) / n - (k ? 1e-4 : 1);
		const c1 = lo + ((hi - lo) * (k + 1)) / n + (k === n - 1 ? 1 : 1e-4);
		const parts = list.map((p) => clip(clip(p, d, c0, true), d, c1, false)).filter((p) => p.length >= 3);
		polys(b, tones[k], parts, 'matte', {
			strokeSegments: [],
			stroke: { color: `--lab-${tones[k]}`, width: 1, opacity: 0 },
			...extra
		});
	}
	return b;
}

/** Many small flat discs (perforation dots, terrazzo chips) in one mesh; each with its own normal frame. */
export function discs(
	b: Build,
	tone: Tone,
	items: readonly { at: V3; n: V3; r: number }[],
	sides = 8,
	extra: Partial<Drawable> = {}
) {
	const list: Poly[] = items.map(({ at, n, r }) => {
		const ref: V3 = Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
		const u = norm(cross(ref, n));
		const v = cross(n, u);
		return Array.from({ length: sides }, (_, i) => {
			const a = (i / sides) * Math.PI * 2;
			return [
				at[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r,
				at[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r,
				at[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r
			] as V3;
		});
	});
	return polys(b, tone, list, 'matte', {
		strokeSegments: [],
		stroke: { color: `--lab-${tone}`, width: 1, opacity: 0 },
		...extra
	});
}

/** Seeded random (mulberry32). */
export function rng(seed: number) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Extruded footprint polygon (prism) between z0 and z1. */
export function slab(
	b: Build,
	tone: Tone,
	polygon: readonly (readonly [number, number])[],
	z0: number,
	z1: number,
	finish: Finish = 'matte',
	extra: Partial<Drawable> = {}
) {
	return b.add(tone, { kind: 'prism', polygon, base: z0, top: z1 } as Drawable['shape'], finish, extra);
}

/** Translucent slab look: alpha token and a bright edge stroke. */
export function acrylic(alpha = '--alpha-shell', edge = 'edge', width = 1.4, opacity = 0.95): Partial<Drawable> {
	return {
		opacity: alpha as `--alpha-${string}`,
		stroke: { color: `--lab-${edge}`, width, opacity }
	} as Partial<Drawable>;
}

/** Open-fronted hollow box (five walls, open toward `open`), thickness t, from bottom centre. */
export function hollow(b: Build, tone: Tone, [x, y, z]: V3, s: number, depth: number, t: number, open: '-x' | '-y', inner: Tone = tone) {
	const alongX = open === '-x';
	const w = alongX ? depth : s;
	const d = alongX ? s : depth;
	// back wall
	if (alongX) b.box(inner, [x + depth / 2 - t / 2, y, z], [t, s, s]);
	else b.box(inner, [x, y + depth / 2 - t / 2, z], [s, t, s]);
	// floor, roof
	b.box(tone, [x, y, z], [w, d, t]);
	b.box(tone, [x, y, z + s - t], [w, d, t]);
	// side walls
	if (alongX) {
		b.box(tone, [x, y - s / 2 + t / 2, z], [w, t, s]);
		b.box(tone, [x, y + s / 2 - t / 2, z], [w, t, s]);
		b.box(inner, [x + 0.01, y, z + t], [depth - t, s - 2 * t - 0.02, 0.02]);
	} else {
		b.box(tone, [x - s / 2 + t / 2, y, z], [t, d, s]);
		b.box(tone, [x + s / 2 - t / 2, y, z], [t, d, s]);
		b.box(inner, [x, y + 0.01, z + t], [s - 2 * t - 0.02, depth - t, 0.02]);
	}
	return b;
}
