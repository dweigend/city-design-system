import type { Bounds3 } from '../../../../../../lib/core/geometry';
import {
	box,
	meshOf,
	meshOfAll,
	wallAlongY,
	type Opening,
	type Piece,
	type Plate,
	type SectionPoint
} from './solids';

/** Two hollow gable shells side by side: a tall narrow one (A) on the left and a lower, wider
 * one (B) to the right, staggered back along Y and sharing the party wall at x = 0. Z-up, X
 * lateral, Y along the ridges, front at y = 0. All lengths in meters. */
export type TwinGableParams = Readonly<{
	/** Uniform shell thickness of walls and roof slabs. */
	t: number;
	/** Floor slab thickness. */
	floor: number;
	a: Readonly<{
		width: number;
		length: number;
		eave: number;
		ridge: number;
		/** Skylight cut from A's right slope: Y span and fraction span from eave (0) to ridge (1). */
		skylight?: Readonly<{ y0: number; y1: number; u0: number; u1: number }>;
	}>;
	b: Readonly<{
		/** Front gable of B, as Y behind A's front. */
		y0: number;
		length: number;
		width: number;
		eave: number;
		ridge: number;
		/** Ridge position as x from the party wall. */
		ridgeX: number;
		/** Pitch in degrees of B's short left slope, which runs into A's right slope. */
		leftPitchDeg: number;
		/** Courtyard cut: the left slope opens from `leftFrom`, the right slope's upper part above
		 * `rightU` opens from `rightFrom`; both run to the rear rim of width `rim`. */
		court?: Readonly<{
			leftFrom: number;
			rightFrom: number;
			rightU: number;
			rim: number;
			/** Horizontal width of a roof strip kept along the party-wall edge of the left slope,
			 * so the opening is framed on that side too. */
			frame?: number;
			/** Slope width of a ridge strip kept across the opening. */
			ridgeBeam?: number;
		}>;
		/** Punch-through windows in B's right exterior wall. */
		windows: readonly Opening[];
	}>;
	/** Doorway in the party wall, inside B's front bay. */
	door?: Opening;
	/** Roof slopes and windowed walls as welded plates whose openings cut square to the slab. */
	crisp?: boolean;
}>;

/** One shell's mesh pieces, kept apart so a variant can tone them separately. */
export type TwinGableShells = Readonly<{
	a: Piece[];
	b: Piece[];
	aPlates: Plate[];
	bPlates: Plate[];
	bounds: Bounds3;
}>;

type Span = Readonly<{ y0: number; y1: number; u0: number; u1: number }>;

/** One roof slope as a plate from eave (v = 0) to ridge (v = length), its inner face offset
 * square to the slab, tucked into the wall at the eave and dropped plumb at the ridge. */
function slopePlate(line: Line, t: number, y0: number, y1: number, holes: readonly Span[], clampEave: boolean): Plate {
	const dx = line.r[0] - line.e[0];
	const dz = line.r[1] - line.e[1];
	const length = Math.hypot(dx, dz);
	const dir: SectionPoint = [dx / length, dz / length];
	const n: SectionPoint = dir[0] > 0 ? [dir[1], -dir[0]] : [-dir[1], dir[0]];
	const h = slabDrop(line, t);
	const x = line.e[0] + Math.sign(dx) * t;
	const tuck: [number, number, number] = [x - line.e[0], 0, heightAt(line, x) - h - line.e[1]];
	return {
		origin: [line.e[0], 0, line.e[1]],
		uAxis: [0, 1, 0],
		vAxis: [dir[0], 0, dir[1]],
		u: [y0, y1],
		v: [0, length],
		depth: (v) =>
			v < 1e-6 && clampEave ? tuck : v < 1e-6 || v > length - 1e-6 ? [0, 0, -h] : [n[0] * t, 0, n[1] * t],
		holes: holes.map((s) => ({ u0: s.y0, u1: s.y1, v0: s.u0 * length, v1: s.u1 * length }))
	};
}

/** A vertical wall plate in the plane x = `x`, thickness toward -X, with openings. */
function wallPlate(x: number, t: number, y0: number, y1: number, z1: number, openings: readonly Opening[]): Plate {
	return {
		origin: [x, 0, 0],
		uAxis: [0, 1, 0],
		vAxis: [0, 0, 1],
		u: [y0, y1],
		v: [0, z1],
		depth: () => [-t, 0, 0],
		holes: openings.map((o) => ({ u0: o.y0, u1: o.y1, v0: o.z0, v1: o.z1 }))
	};
}

type Line = Readonly<{ e: SectionPoint; r: SectionPoint }>;

/** Vertical depth of a slab of normal thickness `t` on a line. */
function slabDrop({ e, r }: Line, t: number) {
	const dx = Math.abs(r[0] - e[0]);
	return (t * Math.hypot(r[0] - e[0], r[1] - e[1])) / dx;
}

function at({ e, r }: Line, u: number): SectionPoint {
	return [e[0] + (r[0] - e[0]) * u, e[1] + (r[1] - e[1]) * u];
}

function heightAt({ e, r }: Line, x: number) {
	return e[1] + ((r[1] - e[1]) * (x - e[0])) / (r[0] - e[0]);
}

/** A roof slab section between fractions `u0..u1` of the line from eave to ridge. At the eave
 * (`u0 = 0`, `clampEave`) its lower corner tucks into the wall of thickness `t` below. */
function slopeSection(line: Line, t: number, u0: number, u1: number, clampEave: boolean) {
	const h = slabDrop(line, t);
	const p0 = at(line, u0);
	const p1 = at(line, u1);
	const inward = Math.sign(line.r[0] - line.e[0]) * t;
	const q0: SectionPoint =
		u0 === 0 && clampEave
			? [line.e[0] + inward, heightAt(line, line.e[0] + inward) - h]
			: [p0[0], p0[1] - h];
	return [p0, p1, [p1[0], p1[1] - h], q0] as SectionPoint[];
}

/** Slab pieces of one slope over Y spans, each with its own fraction range. */
function slope(
	line: Line,
	t: number,
	spans: readonly Readonly<{ y0: number; y1: number; u0: number; u1: number }>[],
	clampEave = true
): Piece[] {
	return spans
		.filter(({ y1, y0, u1, u0 }) => y1 > y0 && u1 > u0)
		.map(({ y0, y1, u0, u1 }) => ({ section: slopeSection(line, t, u0, u1, clampEave), y0, y1 }));
}

/** Splits `[y0, y1]` around a hole `[h0, h1]` into the solid spans before and after. */
function around(y0: number, y1: number, h0: number, h1: number) {
	return [
		{ y0, y1: Math.min(y1, h0) },
		{ y0: Math.max(y0, h1), y1 }
	].filter((s) => s.y1 > s.y0);
}

function shellA(p: TwinGableParams): Piece[] {
	const { t, floor, a } = p;
	const x0 = -a.width;
	const xr = x0 + a.width / 2;
	const left: Line = { e: [x0, a.eave], r: [xr, a.ridge] };
	const right: Line = { e: [0, a.eave], r: [xr, a.ridge] };
	const full = { y0: 0, y1: a.length, u0: 0, u1: 1 };
	const sky = a.skylight;
	const rightSpans = sky
		? [
				...around(0, a.length, sky.y0, sky.y1).map((s) => ({ ...s, u0: 0, u1: 1 })),
				{ y0: sky.y0, y1: sky.y1, u0: 0, u1: sky.u0 },
				{ y0: sky.y0, y1: sky.y1, u0: sky.u1, u1: 1 }
			]
		: [full];
	return [
		box(x0, 0, 0, a.length, 0, floor),
		box(x0, x0 + t, 0, a.length, 0, a.eave),
		...slope(left, t, [full]),
		...slope(right, t, rightSpans),
		{
			section: [
				[x0, 0],
				[0, 0],
				[0, a.eave],
				[xr, a.ridge],
				[x0, a.eave]
			],
			y0: a.length - t,
			y1: a.length
		}
	];
}

/** B's left slope runs down into A's right slope; it ends where their outer faces meet. */
function readInterlock(p: TwinGableParams) {
	const { a, b } = p;
	const kA = (a.ridge - a.eave) / (a.width / 2);
	const kB = Math.tan((b.leftPitchDeg * Math.PI) / 180);
	const xi = Math.min(0, (a.eave - b.ridge + b.ridgeX * kB) / (kA + kB));
	const ridge: SectionPoint = [b.ridgeX, b.ridge];
	const line = (x: number): Line => ({ e: [x, b.ridge - (b.ridgeX - x) * kB], r: ridge });
	return { xi, line };
}

function shellB(p: TwinGableParams): Piece[] {
	const { t, floor, a, b } = p;
	const y0 = b.y0;
	const y1 = b.y0 + b.length;
	const x1 = b.width;
	const ridge: SectionPoint = [b.ridgeX, b.ridge];
	const right: Line = { e: [x1, b.eave], r: ridge };
	const { xi, line } = readInterlock(p);
	const court = b.court;
	const back = court ? y1 - court.rim : y1;
	const leftHole = court ? { h0: y0 + court.leftFrom, h1: back } : { h0: y1, h1: y1 };
	const rightHole = court ? { h0: y0 + court.rightFrom, h1: back } : { h0: y1, h1: y1 };

	// Left slope: interlocked with A where A stands, ending at the party wall's outer face beyond.
	const leftSolid = around(y0, y1, leftHole.h0, leftHole.h1);
	const leftPieces = leftSolid.flatMap((s) => [
		...slope(line(xi), t, [{ y0: s.y0, y1: Math.min(s.y1, a.length), u0: 0, u1: 1 }], false),
		...slope(line(-t), t, [{ y0: Math.max(s.y0, a.length), y1: s.y1, u0: 0, u1: 1 }], false)
	]);
	const rightSpans = [
		...around(y0, y1, rightHole.h0, rightHole.h1).map((s) => ({ ...s, u0: 0, u1: 1 })),
		...(court ? [{ y0: rightHole.h0, y1: rightHole.h1, u0: 0, u1: court.rightU }] : [])
	];

	// Party wall: A's right wall in front of B, then up to B's left slope where it is roofed.
	const zTop = (x: number) => heightAt(line(-t), x);
	const party = wallAlongY(-t, 0, 0, Math.max(a.length, y1), 0, a.eave, p.door ? [p.door] : []);
	const upper = leftSolid
		.filter(() => zTop(-t) > a.eave)
		.map(
			(s): Piece => ({
				section: [
					[-t, a.eave],
					[0, a.eave],
					[0, zTop(0)],
					[-t, zTop(-t)]
				],
				y0: s.y0,
				y1: s.y1
			})
		);
	return [
		box(0, x1, y0, y1, 0, floor),
		...party,
		...upper,
		...wallAlongY(x1 - t, x1, y0, y1, 0, b.eave, b.windows),
		...leftPieces,
		...slope(right, t, rightSpans),
		{
			section: [
				[-t, 0],
				[x1, 0],
				[x1, b.eave],
				ridge,
				[-t, zTop(-t)]
			],
			y0: y1 - t,
			y1
		}
	];
}

type Shell = Readonly<{ pieces: Piece[]; plates: Plate[] }>;

function crispA(p: TwinGableParams): Shell {
	const { t, floor, a } = p;
	const x0 = -a.width;
	const xr = x0 + a.width / 2;
	const left: Line = { e: [x0, a.eave], r: [xr, a.ridge] };
	const right: Line = { e: [0, a.eave], r: [xr, a.ridge] };
	return {
		pieces: [
			box(x0, 0, 0, a.length, 0, floor),
			box(x0, x0 + t, 0, a.length, 0, a.eave),
			{
				section: [
					[x0, 0],
					[0, 0],
					[0, a.eave],
					[xr, a.ridge],
					[x0, a.eave]
				],
				y0: a.length - t,
				y1: a.length
			}
		],
		plates: [
			slopePlate(left, t, 0, a.length, [], true),
			slopePlate(right, t, 0, a.length, a.skylight ? [a.skylight] : [], true)
		]
	};
}

function crispB(p: TwinGableParams): Shell {
	const { t, floor, a, b } = p;
	const y0 = b.y0;
	const y1 = b.y0 + b.length;
	const x1 = b.width;
	const ridge: SectionPoint = [b.ridgeX, b.ridge];
	const right: Line = { e: [x1, b.eave], r: ridge };
	const { xi, line } = readInterlock(p);
	const court = b.court;
	const back = court ? y1 - court.rim : y1;
	const top = (l: Line) => (court?.ridgeBeam ? 1 - court.ridgeBeam / Math.hypot(l.r[0] - l.e[0], l.r[1] - l.e[1]) : 2);
	const leftHoles = (l: Line): Span[] =>
		court
			? [
					{
						y0: y0 + court.leftFrom,
						y1: back,
						u0: court.frame === undefined ? -1 : (court.frame - l.e[0]) / (l.r[0] - l.e[0]),
						u1: top(l)
					}
				]
			: [];
	const rightHoles: Span[] = court
		? [{ y0: y0 + court.rightFrom, y1: back, u0: court.rightU, u1: top(right) }]
		: [];
	const mid = Math.min(y1, a.length);
	const zTop = (x: number) => heightAt(line(-t), x);
	const roofed =
		court && court.frame === undefined ? around(y0, y1, y0 + court.leftFrom, back) : [{ y0, y1 }];
	const upper = roofed
		.filter(() => zTop(-t) > a.eave)
		.map(
			(s): Piece => ({
				section: [
					[-t, a.eave],
					[0, a.eave],
					[0, zTop(0)],
					[-t, zTop(-t)]
				],
				y0: s.y0,
				y1: s.y1
			})
		);
	return {
		pieces: [
			box(0, x1, y0, y1, 0, floor),
			...upper,
			{
				section: [
					[-t, 0],
					[x1, 0],
					[x1, b.eave],
					ridge,
					[-t, zTop(-t)]
				],
				y0: y1 - t,
				y1
			}
		],
		plates: [
			wallPlate(0, t, 0, Math.max(a.length, y1), a.eave, p.door ? [p.door] : []),
			wallPlate(x1, t, y0, y1, b.eave, b.windows),
			slopePlate(line(xi), t, y0, mid, leftHoles(line(xi)), false),
			...(y1 > a.length ? [slopePlate(line(-t), t, a.length, y1, leftHoles(line(-t)), false)] : []),
			slopePlate(right, t, y0, y1, rightHoles, true)
		]
	};
}

/** Builds both shells and their joint bounds. */
export function buildTwinGable(p: TwinGableParams): TwinGableShells {
	const yEnd = Math.max(p.a.length, p.b.y0 + p.b.length);
	const [a, b] = p.crisp
		? [crispA(p), crispB(p)]
		: [
				{ pieces: shellA(p), plates: [] },
				{ pieces: shellB(p), plates: [] }
			];
	return {
		a: a.pieces,
		b: b.pieces,
		aPlates: a.plates,
		bPlates: b.plates,
		bounds: {
			min: [-p.a.width, 0, 0],
			max: [p.b.width, yEnd, Math.max(p.a.ridge, p.b.ridge)]
		}
	};
}

export { meshOf, meshOfAll };
