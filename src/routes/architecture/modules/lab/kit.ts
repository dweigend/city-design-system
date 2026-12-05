import type { Bounds3, Vec2, Vec3 } from '$lib/core/geometry';
import type { Shape } from '$lib/core/object';
import type { Drawable, Finish } from '$lib/scene/surface';

/** Quick route-local modelling kit for the test-house lab (#186): boxes, extrusions, cylinders,
 * tubes and spheres as drawables with lab colour tokens. Speed over purity. */

export type Look = Readonly<{
	color: `--${string}`;
	finish?: Finish;
	grain?: Readonly<{ amount: number; cellM: number }>;
	edge?: boolean;
	opacity?: `--alpha-${string}`;
	/** Outline opacity (default 0.35) and width (default 1) when `edge` is on. */
	ink?: number;
	inkWidth?: number;
	inkColor?: `--${string}`;
}>;

export type LabCamera = Readonly<{
	bearing: number;
	elevation: number;
	fill: number;
	zoom: number;
}>;

export type LabScene = Readonly<{
	id: string;
	title: string;
	drawables: Drawable[];
	camera: LabCamera;
	focus?: Bounds3;
}>;

const edgeStroke = { color: '--model-ink', width: 1, opacity: 0.35, hidden: 0 } as const;

/** Collects drawables while building one scene. */
export class Builder {
	readonly parts: Drawable[] = [];
	#n = 0;

	add(shape: Shape, look: Look, crease = 0.6): this {
		const { color, finish = 'matte', grain, edge = true, opacity, ink, inkWidth, inkColor } = look;
		const stroke =
			ink === undefined && inkWidth === undefined && inkColor === undefined
				? edgeStroke
				: {
						...edgeStroke,
						color: inkColor ?? edgeStroke.color,
						opacity: ink ?? edgeStroke.opacity,
						width: inkWidth ?? edgeStroke.width
					};
		this.parts.push({
			id: `lab-${this.#n++}`,
			shape,
			color,
			finish,
			preserveColor: true,
			...(grain && { grain }),
			...(opacity && { opacity }),
			...(edge && { stroke }),
			...(shape.kind === 'mesh' && { creaseAngleRad: crease })
		});
		return this;
	}

	/** Axis-aligned box from min/max corners. */
	box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, look: Look) {
		const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)];
		const [c, d] = [Math.min(y0, y1), Math.max(y0, y1)];
		const [e, f] = [Math.min(z0, z1), Math.max(z0, z1)];
		return this.add(
			{
				kind: 'box',
				center: [(a + b) / 2, (c + d) / 2, (e + f) / 2],
				size: [b - a, d - c, f - e],
				rotation: 0
			},
			look
		);
	}

	/** Vertical prism over a polygon. */
	prism(polygon: readonly Vec2[], base: number, top: number, look: Look) {
		return this.add({ kind: 'prism', polygon, base, top }, look);
	}

	/** Vertical cylinder. */
	column(cx: number, cy: number, r: number, z0: number, z1: number, look: Look, n = 24) {
		return this.prism(circle(cx, cy, r, n), z0, z1, look);
	}

	/** Extrudes a convex 2D profile (u,v) placed at origin with axes u,v, along w by length. */
	extrude(
		profile: readonly Vec2[],
		origin: Vec3,
		u: Vec3,
		v: Vec3,
		w: Vec3,
		length: number,
		look: Look
	) {
		const n = profile.length;
		const positions: number[] = [];
		for (const end of [0, length])
			for (const [pu, pv] of profile)
				positions.push(
					origin[0] + u[0] * pu + v[0] * pv + w[0] * end,
					origin[1] + u[1] * pu + v[1] * pv + w[1] * end,
					origin[2] + u[2] * pu + v[2] * pv + w[2] * end
				);
		const indices: number[] = [];
		for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i, n, n + i, n + i + 1);
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n;
			indices.push(i, j, n + j, i, n + j, n + i);
		}
		return this.add({ kind: 'mesh', positions, indices }, look);
	}

	/** Cylinder between two points. */
	rod(a: Vec3, b: Vec3, r: number, look: Look, n = 20) {
		const w = sub(b, a);
		const length = norm(w);
		const wn = scale(w, 1 / length);
		const [u, v] = frame(wn);
		return this.extrude(circle(0, 0, r, n), a, u, v, wn, length, look);
	}

	/** Swept circular tube along a polyline. */
	tube(path: readonly Vec3[], r: number, look: Look, n = 12) {
		const positions: number[] = [];
		const indices: number[] = [];
		let [u, v] = frame(unit(sub(path[1], path[0])));
		path.forEach((p, k) => {
			const t = unit(sub(path[Math.min(k + 1, path.length - 1)], path[Math.max(k - 1, 0)]));
			// Parallel transport keeps the ring frame from twisting.
			const vv = unit(cross(t, u));
			u = unit(cross(vv, t));
			v = vv;
			for (let i = 0; i < n; i++) {
				const a = (i / n) * Math.PI * 2;
				const c = Math.cos(a) * r;
				const s = Math.sin(a) * r;
				positions.push(
					p[0] + u[0] * c + v[0] * s,
					p[1] + u[1] * c + v[1] * s,
					p[2] + u[2] * c + v[2] * s
				);
			}
		});
		for (let k = 0; k < path.length - 1; k++)
			for (let i = 0; i < n; i++) {
				const j = (i + 1) % n;
				const a = k * n + i;
				const b = k * n + j;
				indices.push(a, b, b + n, a, b + n, a + n);
			}
		return this.add({ kind: 'mesh', positions, indices }, look, 1.2);
	}

	/** Low-poly UV sphere. */
	sphere(c: Vec3, r: number, look: Look, n = 12) {
		const positions: number[] = [];
		const indices: number[] = [];
		const rows = Math.ceil(n / 2);
		for (let i = 0; i <= rows; i++) {
			const phi = (i / rows) * Math.PI;
			for (let j = 0; j < n; j++) {
				const th = (j / n) * Math.PI * 2;
				positions.push(
					c[0] + r * Math.sin(phi) * Math.cos(th),
					c[1] + r * Math.sin(phi) * Math.sin(th),
					c[2] + r * Math.cos(phi)
				);
			}
		}
		for (let i = 0; i < rows; i++)
			for (let j = 0; j < n; j++) {
				const a = i * n + j;
				const b = i * n + ((j + 1) % n);
				indices.push(a, b, b + n, a, b + n, a + n);
			}
		return this.add({ kind: 'mesh', positions, indices }, look, 1.2);
	}

	/** Frustum (or cone) between two points with end radii r0 at a and r1 at b. */
	cone(a: Vec3, b: Vec3, r0: number, r1: number, look: Look, n = 24) {
		const w = sub(b, a);
		const wn = unit(w);
		const [u, v] = frame(wn);
		const positions: number[] = [];
		for (const [c, r] of [
			[a, r0],
			[b, r1]
		] as const)
			for (let i = 0; i < n; i++) {
				const t = (i / n) * Math.PI * 2;
				const [cu, sv] = [Math.cos(t) * r, Math.sin(t) * r];
				positions.push(
					c[0] + u[0] * cu + v[0] * sv,
					c[1] + u[1] * cu + v[1] * sv,
					c[2] + u[2] * cu + v[2] * sv
				);
			}
		const indices: number[] = [];
		for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i, n, n + i, n + i + 1);
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n;
			indices.push(i, j, n + j, i, n + j, n + i);
		}
		return this.add({ kind: 'mesh', positions, indices }, look, 0.9);
	}

	/** Closed ring of radius R around axis through c, drawn as a thin tube of radius r. */
	ring(c: Vec3, axis: Vec3, R: number, r: number, look: Look, n = 24) {
		const [u, v] = frame(unit(axis));
		const path = Array.from({ length: n + 1 }, (_, i): Vec3 => {
			const t = (i / n) * Math.PI * 2;
			return add(c, add(scale(u, Math.cos(t) * R), scale(v, Math.sin(t) * R)));
		});
		return this.tube(path, r, look, 6);
	}

	/** Box from a to b along its axis with square section side s (a beam, leg or strut). */
	beam(a: Vec3, b: Vec3, s: number, look: Look) {
		const w = sub(b, a);
		const length = norm(w);
		const wn = scale(w, 1 / length);
		const [u, v] = frame(wn);
		const h = s / 2;
		return this.extrude(
			[
				[-h, -h],
				[h, -h],
				[h, h],
				[-h, h]
			],
			a,
			u,
			v,
			wn,
			length,
			look
		);
	}

	/** Thin disc on a wall: an opening, porthole or graphic, facing along normal. */
	disc(c: Vec3, normal: Vec3, r: number, depth: number, look: Look, n = 20) {
		const a = sub(c, scale(normal, depth / 2));
		const b = add(c, scale(normal, depth / 2));
		return this.rod(a, b, r, look, n);
	}

	/** Straight run of solid steps from a to b (horizontal axis dir), each a box down to base. */
	steps(
		start: Vec3,
		dir: Vec2,
		run: number,
		rise: number,
		width: number,
		count: number,
		look: Look,
		thickness = 0.35,
		solid = false
	) {
		const [dx, dy] = dir;
		const [px, py] = [-dy, dx];
		const tread = run / count;
		const step = rise / count;
		for (let i = 0; i < count; i++) {
			const s0 = i * tread;
			const s1 = s0 + tread;
			const top = start[2] + (i + 1) * step;
			const bottom = solid ? start[2] : top - step - thickness;
			const xs = [
				start[0] + dx * s0,
				start[0] + dx * s1,
				start[0] + dx * s0 + px * width,
				start[0] + dx * s1 + px * width
			];
			const ys = [
				start[1] + dy * s0,
				start[1] + dy * s1,
				start[1] + dy * s0 + py * width,
				start[1] + dy * s1 + py * width
			];
			this.box(
				Math.min(...xs),
				Math.max(...xs),
				Math.min(...ys),
				Math.max(...ys),
				bottom,
				top,
				look
			);
		}
		return this;
	}

	/** Pill capsule between a and b: a rod with spherical end caps. */
	pill(a: Vec3, b: Vec3, r: number, look: Look, n = 16) {
		this.rod(a, b, r, look, n);
		this.sphere(a, r, look, n);
		return this.sphere(b, r, look, n);
	}

	/** Round porthole on a surface point c facing normal: light rim and dark glass. */
	porthole(c: Vec3, normal: Vec3, r: number, rim: Look, glass: Look) {
		const n = unit(normal);
		this.disc(add(c, scale(n, 0.12)), n, r * 1.28, 0.3, rim, 20);
		return this.disc(add(c, scale(n, 0.3)), n, r, 0.12, glass, 20);
	}

	/** Translucent tube along a path with rib rings every ribM metres. */
	ribbed(path: readonly Vec3[], r: number, glass: Look, rib: Look, ribM = 1.6) {
		this.tube(path, r, glass, 14);
		for (let k = 0; k < path.length - 1; k++) {
			const d = sub(path[k + 1], path[k]);
			const len = norm(d);
			const count = Math.max(1, Math.round(len / ribM));
			for (let i = 0; i <= count; i++)
				this.ring(
					add(path[k], scale(d, i / count)),
					d,
					r + 0.03,
					Math.max(0.05, r * 0.05),
					rib,
					14
				);
		}
		return this;
	}

	/** Prism over a rounded rectangle centred at (cx, cy). */
	roundBox(
		cx: number,
		cy: number,
		w: number,
		d: number,
		r: number,
		z0: number,
		z1: number,
		look: Look
	) {
		return this.prism(
			roundRect(w, d, r).map(([x, y]): Vec2 => [cx + x, cy + y]),
			z0,
			z1,
			look
		);
	}

	/** Open steel lattice box: corner posts, ring beams per level and one diagonal per face. */
	lattice(
		x0: number,
		x1: number,
		y0: number,
		y1: number,
		z0: number,
		z1: number,
		levels: number,
		s: number,
		look: Look
	) {
		const corners: Vec2[] = [
			[x0, y0],
			[x1, y0],
			[x1, y1],
			[x0, y1]
		];
		for (const [x, y] of corners) this.beam([x, y, z0], [x, y, z1], s, look);
		for (let l = 0; l <= levels; l++) {
			const z = z0 + ((z1 - z0) * l) / levels;
			for (let i = 0; i < 4; i++) {
				const [a, b] = [corners[i], corners[(i + 1) % 4]];
				this.beam([a[0], a[1], z], [b[0], b[1], z], s * 0.8, look);
				if (l < levels) {
					const zn = z0 + ((z1 - z0) * (l + 1)) / levels;
					const [p, q] = l % 2 ? [a, b] : [b, a];
					this.beam([p[0], p[1], z], [q[0], q[1], zn], s * 0.6, look);
				}
			}
		}
		return this;
	}

	/** Spiral stair of wedge treads around a post. */
	spiral(c: Vec3, r: number, rise: number, turns: number, look: Look, steps = 18) {
		this.column(c[0], c[1], 0.25, c[2], c[2] + rise, look, 8);
		for (let i = 0; i < steps; i++) {
			const a0 = (i / steps) * turns * Math.PI * 2;
			const a1 = a0 + ((turns * Math.PI * 2) / steps) * 1.1;
			const z = c[2] + (rise * (i + 1)) / steps;
			this.prism(
				[
					[c[0], c[1]],
					[c[0] + Math.cos(a0) * r, c[1] + Math.sin(a0) * r],
					[c[0] + Math.cos(a1) * r, c[1] + Math.sin(a1) * r]
				],
				z - 0.18,
				z,
				look
			);
		}
		return this;
	}

	/** Many flat quads merged into one mesh; each quad [a,b,c,d] is wound to face along normal n. */
	quads(list: readonly (readonly [Vec3, Vec3, Vec3, Vec3, Vec3])[], look: Look) {
		const positions: number[] = [];
		const indices: number[] = [];
		for (const [a, b, c, d, n] of list) {
			const k = positions.length / 3;
			positions.push(...a, ...b, ...c, ...d);
			const flip = dot(cross(sub(b, a), sub(c, a)), n) < 0;
			indices.push(
				...(flip ? [k, k + 2, k + 1, k, k + 3, k + 2] : [k, k + 1, k + 2, k, k + 2, k + 3])
			);
		}
		if (positions.length) this.add({ kind: 'mesh', positions, indices }, look, 0.2);
		return this;
	}

	bounds(pad = 1): Bounds3 {
		const min: [number, number, number] = [Infinity, Infinity, Infinity];
		const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
		const take = (x: number, y: number, z: number) => {
			min[0] = Math.min(min[0], x);
			min[1] = Math.min(min[1], y);
			min[2] = Math.min(min[2], z);
			max[0] = Math.max(max[0], x);
			max[1] = Math.max(max[1], y);
			max[2] = Math.max(max[2], z);
		};
		for (const { shape } of this.parts) {
			if (shape.kind === 'box') {
				const [cx, cy, cz] = shape.center;
				const [w, d, h] = shape.size;
				take(cx - w / 2, cy - d / 2, cz - h / 2);
				take(cx + w / 2, cy + d / 2, cz + h / 2);
			} else if (shape.kind === 'prism') {
				for (const [x, y] of shape.polygon) {
					take(x, y, shape.base);
					take(x, y, shape.top);
				}
			} else
				for (let i = 0; i < shape.positions.length; i += 3)
					take(shape.positions[i], shape.positions[i + 1], shape.positions[i + 2]);
		}
		return {
			min: [min[0] - pad, min[1] - pad, min[2]],
			max: [max[0] + pad, max[1] + pad, max[2] + pad]
		};
	}
}

export function circle(cx: number, cy: number, r: number, n: number): Vec2[] {
	return Array.from({ length: n }, (_, i): Vec2 => {
		const a = (i / n) * Math.PI * 2;
		return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
	});
}

export function arc(r: number, n: number, from = 0, to = Math.PI): Vec2[] {
	return Array.from({ length: n + 1 }, (_, i): Vec2 => {
		const a = from + ((to - from) * i) / n;
		return [Math.cos(a) * r, Math.sin(a) * r];
	});
}

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Vec3) => scale(a, 1 / (norm(a) || 1));
export const cross = (a: Vec3, b: Vec3): Vec3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];

function frame(w: Vec3): [Vec3, Vec3] {
	const helper: Vec3 = Math.abs(w[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
	const u = unit(cross(helper, w));
	return [u, cross(w, u)];
}

/** Lab palette shorthands. Tokens live in app.css under "Test-house lab". */
export const look = (color: string, extra: Omit<Look, 'color'> = {}): Look => ({
	color: `--lab-${color}`,
	...extra
});

/** Convex rounded rectangle centred on the origin. */
export function roundRect(w: number, h: number, r: number, n = 4): Vec2[] {
	const out: Vec2[] = [];
	const corners: [number, number, number][] = [
		[w / 2 - r, h / 2 - r, 0],
		[-w / 2 + r, h / 2 - r, Math.PI / 2],
		[-w / 2 + r, -h / 2 + r, Math.PI],
		[w / 2 - r, -h / 2 + r, (Math.PI * 3) / 2]
	];
	for (const [cx, cy, a0] of corners)
		for (let i = 0; i <= n; i++) {
			const a = a0 + (Math.PI / 2) * (i / n);
			out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
		}
	return out;
}

/** Small seeded random stream (mulberry32) for lab placement. */
export function rng(seed: number) {
	let t = seed >>> 0;
	return () => {
		t = (t + 0x6d2b79f5) >>> 0;
		let x = Math.imul(t ^ (t >>> 15), 1 | t);
		x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
		return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
	};
}

/** Rectangular or arch-topped opening in a plate, in plate coordinates (a along u, b along v). */
export type Hole = Readonly<{ a0: number; a1: number; b0: number; b1: number; arch?: boolean }>;

/** Flat plate spanning a in [a0, a1] along u and b in [b0, b1] along v from origin, `t` thick
 * on the side of -(u × v), punched with holes inside it that do not overlap. Built as one
 * welded mesh on a grid of the hole edges, so outlines only trace the outer rim and the holes. */
export function plate(
	b: Builder,
	origin: Vec3,
	u: Vec3,
	v: Vec3,
	[a0, a1]: readonly [number, number],
	[b0, b1]: readonly [number, number],
	t: number,
	holes: readonly Hole[],
	l: Look
) {
	const w = unit(scale(cross(u, v), -1));
	const P = (a: number, bb: number, d: number): Vec3 =>
		add(add(add(origin, scale(u, a)), scale(v, bb)), scale(w, d));
	const springs = holes.map((h) => (h.arch ? h.b1 - (h.a1 - h.a0) / 2 : h.b1));
	const uniq = (xs: number[]) =>
		[...new Set(xs.map((x) => Math.round(x * 1e4) / 1e4))].sort((p, q) => p - q);
	const as = uniq([
		a0,
		a1,
		...holes.flatMap((h) => [h.a0, h.a1, ...(h.arch ? [(h.a0 + h.a1) / 2] : [])])
	]);
	const bs = uniq([b0, b1, ...holes.flatMap((h, k) => [h.b0, h.b1, springs[k]])]);
	/** 0 outside or in a hole, 1 solid, 2 arch spandrel (geometry made separately). */
	const kind = (i: number, j: number) => {
		if (i < 0 || j < 0 || i >= as.length - 1 || j >= bs.length - 1) return 0;
		const am = (as[i] + as[i + 1]) / 2;
		const bm = (bs[j] + bs[j + 1]) / 2;
		for (let k = 0; k < holes.length; k++) {
			const h = holes[k];
			if (am <= h.a0 || am >= h.a1) continue;
			if (bm > h.b0 && bm < springs[k]) return 0;
			if (h.arch && bm > springs[k] && bm < h.b1) return 2;
		}
		return 1;
	};
	const positions: number[] = [];
	const indices: number[] = [];
	const quad = (p: Vec3, q: Vec3, r: Vec3, s2: Vec3) => {
		const k = positions.length / 3;
		positions.push(...p, ...q, ...r, ...s2);
		indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
	};
	const tri = (p: Vec3, q: Vec3, r: Vec3) => {
		const k = positions.length / 3;
		positions.push(...p, ...q, ...r);
		indices.push(k, k + 1, k + 2);
	};
	for (let i = 0; i < as.length - 1; i++)
		for (let j = 0; j < bs.length - 1; j++) {
			if (kind(i, j) !== 1) continue;
			const [x0, x1, y0, y1] = [as[i], as[i + 1], bs[j], bs[j + 1]];
			for (const d of [0, t]) quad(P(x0, y0, d), P(x1, y0, d), P(x1, y1, d), P(x0, y1, d));
			const side = (pa: number, pb: number, qa: number, qb: number) =>
				quad(P(pa, pb, 0), P(qa, qb, 0), P(qa, qb, t), P(pa, pb, t));
			if (!kind(i, j - 1)) side(x0, y0, x1, y0);
			if (!kind(i, j + 1)) side(x0, y1, x1, y1);
			if (!kind(i - 1, j)) side(x0, y0, x0, y1);
			if (!kind(i + 1, j)) side(x1, y0, x1, y1);
		}
	for (const [k, h] of holes.entries()) {
		if (!h.arch) continue;
		const r = (h.a1 - h.a0) / 2;
		const ac = h.a0 + r;
		const pts = arc(r, 16, Math.PI, 0).map(([x, y]): Vec2 => [ac + x, springs[k] + y]);
		for (const d of [0, t]) {
			for (let n = 0; n < 8; n++) tri(P(h.a0, h.b1, d), P(...pts[n], d), P(...pts[n + 1], d));
			for (let n = 8; n < 16; n++) tri(P(h.a1, h.b1, d), P(...pts[n], d), P(...pts[n + 1], d));
		}
		for (let n = 0; n < 16; n++)
			quad(P(...pts[n], 0), P(...pts[n + 1], 0), P(...pts[n + 1], t), P(...pts[n], t));
	}
	b.add({ kind: 'mesh', positions, indices }, l, 0.5);
	return b;
}
