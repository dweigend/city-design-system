import type { Bounds3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import type { StudySpecimen } from '../../specimen';
import { readDrawablesBounds } from '../NEST/types';
import { nest2Camera, type VolumeRole } from '../NEST2/config';
import {
	expandBox,
	faceAxis,
	hi,
	intersectBox,
	isEmptyBox,
	lo,
	type Box3,
	type Face,
	type Token
} from '../NEST2/insert';
import { r2Base } from '../NEST2/r2-params';
import {
	bayCells,
	bayRule,
	facadeZones,
	pierceThrough,
	type Host,
	type PlaceContext,
	type Zone
} from './bays';
import { renderCore, type Nest3Core, type PlacedVolume } from './nest-core';
import { buildShell, shellPlan, shellWalls } from './rule-m3';

/** The generator's ranges: every seed draws inside them, nothing is tuned per seed. */
export const generatorRanges = {
	/** Massing archetypes: a long low slab, a tall narrow tower, a squat block. */
	archetypes: {
		slab: { widthM: [8, 10.5], depthM: [4.2, 6], heightM: [4, 5.5] },
		tower: { widthM: [4.6, 6], depthM: [4.2, 6], heightM: [8.5, 11] },
		block: { widthM: [5.5, 8], depthM: [5.5, 8], heightM: [5.5, 8] }
	},
	wingCount: [1, 2],
	wingReachM: [1.8, 3.4],
	wingHeightRatio: [0.4, 0.85],
	wingSpanRatio: [0.4, 0.7],
	wingInsetChance: 0.35,
	wingInsetM: [0.9, 1.6],
	upperChance: 0.5,
	upperSpanRatio: [0.4, 0.7],
	upperRiseM: [0.8, 2.0],
	shellOffsetM: [0.3, 0.42],
	rimRiseM: [0.2, 1.2],
	rimStepM: [0, 1.2],
	reentrantDepthRatio: [0.1, 0.28],
	/** Share of the facade bays that carry a piercing volume (the bridge counts). */
	pierceDensity: [0.12, 0.55],
	/** Upper bound of piercing volumes, so bold volumes never crowd a facade. */
	maxPiercing: 7,
	bayWidthM: [2.4, 4.4],
	bayFillRatio: [0.65, 0.95],
	bayHeightRatio: [0.5, 0.95],
	twoRowChance: 0.5,
	protrusionM: [0.8, 2.0],
	hollowChance: 0.4,
	/** Spanning element: a bridge pierces a wall and cantilevers a share of the core edge; a
	 * canopy crosses over the whole shell above the rim. */
	canopyChance: 0.4,
	bridgeReachRatio: [0.26, 0.42],
	bridgeWidthRatio: [0.55, 0.95],
	bridgeThicknessM: [0.6, 1.1],
	canopyOverhangM: [0.6, 1.6],
	canopyWidthRatio: [1.0, 1.6],
	canopyThicknessM: [0.3, 0.45],
	canopyClearM: 0.2,
	roofInsertM: 0.1,
	/** The spanning share of the core edge the checker reads, plus a safety. */
	spanningOverhangRatio: 0.22,
	spanningSafetyM: 0.25,
	lanternChance: 0.75,
	lanternHeadM: [0.5, 1.3],
	lanternSpanRatio: [0.4, 0.7],
	lanternInsetM: 0.3,
	lanternRimGapM: 0.25
} as const;

const hostPalette: readonly Token[] = [
	'--nest-salmon',
	'--nest-sage',
	'--nest-lavender',
	'--nest-bone',
	'--nest-yellow',
	'--nest-terracotta',
	'--nest-pale-cobalt'
];
const volumePalette: readonly Token[] = [
	'--nest-cobalt',
	'--nest-orange',
	'--nest-sage',
	'--nest-lavender',
	'--nest-mustard',
	'--nest-forest',
	'--nest-pale-cobalt',
	'--nest-terracotta'
];
const innerOf: Partial<Record<Token, Token>> = {
	'--nest-cobalt': '--nest-cobalt-deep',
	'--nest-sage': '--nest-sage-deep',
	'--nest-forest': '--nest-sage-deep'
};

/** A small deterministic generator (mulberry32). */
function random(seed: number) {
	let a = seed >>> 0;
	const next = () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const range = ([lo, hi]: readonly [number, number]) => lo + (hi - lo) * next();
	const int = ([lo, hi]: readonly [number, number]) => Math.floor(lo + (hi - lo + 1) * next());
	const pick = <T>(items: readonly T[]) => items[Math.floor(next() * items.length)];
	const shuffle = <T>(items: readonly T[]) => {
		const out = [...items];
		for (let i = out.length - 1; i > 0; i--) {
			const j = Math.floor(next() * (i + 1));
			[out[i], out[j]] = [out[j], out[i]];
		}
		return out;
	};
	return { next, range, int, pick, shuffle };
}

type Rng = ReturnType<typeof random>;
const R = generatorRanges;

/** Regelblatt step 1a: the main block and one or two wings. Side wings sit flush to the rear
 * or inset, so the front always keeps a re-entrant notch; a rear wing is inset or flush. */
function generateMassing(g: Rng) {
	const archetype = g.pick(['slab', 'tower', 'block'] as const);
	const A = R.archetypes[archetype];
	const W = g.range(A.widthM);
	const D = g.range(A.depthM);
	const H = g.range(A.heightM);
	const main: Box3 = [-W / 2, W / 2, -D / 2, D / 2, 0, H];
	const colors = g.shuffle(hostPalette);
	const hosts: Host[] = [{ id: 'main', box: main, color: colors[0] }];
	const faces = g.shuffle(['+x', '-x', '+y'] as const).slice(0, g.int(R.wingCount));
	faces.forEach((face, i) => {
		const [ax, s] = faceAxis(face);
		const ua = 1 - ax;
		const [m0, m1] = [lo(main, ua), hi(main, ua)];
		const span = Math.max(2.2, (m1 - m0) * g.range(R.wingSpanRatio));
		const inset = g.next() < R.wingInsetChance ? g.range(R.wingInsetM) : 0;
		const fromRear = face !== '+y' || g.next() < 0.5;
		const u1 = fromRear ? m1 - inset : m0 + inset + span;
		const u0 = Math.max(m0, u1 - span);
		const plane = s > 0 ? hi(main, ax) : lo(main, ax);
		const reach = g.range(R.wingReachM);
		const b = [0, 0, 0, 0, 0, H * g.range(R.wingHeightRatio)];
		b[2 * ax] = Math.min(plane, plane + s * reach);
		b[2 * ax + 1] = Math.max(plane, plane + s * reach);
		b[2 * ua] = u0;
		b[2 * ua + 1] = Math.min(m1, u1);
		hosts.push({ id: `wing-${i}`, box: b as unknown as Box3, color: colors[1 + i] });
	});
	return { archetype, W, D, H, main, hosts, spare: colors.slice(3) };
}

/** The seeded free parameters inside the Regelblatt's ranges. */
function generateParams(seed: number, g: Rng) {
	return {
		...r2Base,
		wallThicknessM: 0.12,
		cutClearanceM: 0.03,
		seamClearanceM: 0.04,
		collarM: 0.07,
		collarDepthM: 0.16,
		insertDepthM: bayRule.insertDepthM,
		shellOffsetM: g.range(R.shellOffsetM),
		rimRiseM: g.range(R.rimRiseM),
		rimStepM: g.range(R.rimStepM),
		rimStepFace: g.pick(['-y', '+x', '-x', '+y'] as const),
		reentrantDepthRatio: g.range(R.reentrantDepthRatio),
		pierceDensity: g.range(R.pierceDensity),
		bayWidthM: g.range(R.bayWidthM),
		/** A canopy crosses over the shell in addition to the bridge. */
		canopy: g.next() < R.canopyChance,
		seed
	};
}

export type Nest3Params = ReturnType<typeof generateParams>;

const boxOf = (
	ax: number,
	a: [number, number],
	ua: number,
	u: readonly number[],
	z: readonly number[]
) => {
	const b = [0, 0, 0, 0, z[0], z[1]];
	b[2 * ax] = a[0];
	b[2 * ax + 1] = a[1];
	b[2 * ua] = u[0];
	b[2 * ua + 1] = u[1];
	return b as unknown as Box3;
};

/** Regelblatt step 4a: the bridge, a long piercing deck on a main face that cantilevers at
 * least the spanning share of the core edge beyond the outer wall. */
function placeBridge(
	g: Rng,
	ctx: PlaceContext,
	zones: readonly Zone[],
	coreEdge: number,
	color: Token
): PlacedVolume | undefined {
	const minReach = R.spanningOverhangRatio * coreEdge + R.spanningSafetyM;
	const order = [...g.shuffle(['-y', '+x'] as const), ...g.shuffle(['-x', '+y'] as const)];
	for (const face of order) {
		const candidates = zones
			.filter((z) => z.host.id === 'main' && z.face === face)
			.sort((a, b) => b.u[1] - b.u[0] - (a.u[1] - a.u[0]));
		for (const zone of candidates) {
			const zw = zone.u[1] - zone.u[0];
			const zh = zone.z[1] - zone.z[0];
			const w = Math.max(Math.min(zw, 1.6), zw * g.range(R.bridgeWidthRatio));
			const u0 = zone.u[0] + (zw - w) * g.next();
			const th = Math.min(zh, g.range(R.bridgeThicknessM));
			const v1 = zone.z[1] - (zh - th) * g.range([0, 0.4]);
			const hollow = face === '-y' && g.next() < 0.5;
			const placed = pierceThrough(
				ctx,
				zone,
				{ u: [u0, u0 + w], z: [v1 - th, v1] },
				Math.max(minReach, g.range(R.bridgeReachRatio) * coreEdge),
				minReach,
				[],
				{
					id: 'bridge',
					role: 'cantilever',
					kind: hollow ? 'hollow' : 'block',
					color,
					...(hollow && { inner: innerOf[color] ?? '--nest-door' })
				}
			);
			if (placed) return placed;
		}
	}
	return undefined;
}

/** Regelblatt step 4b: the canopy, a roof deck on the upper block that crosses the whole shell
 * above the rim along one axis and overhangs it on both sides. */
function placeCanopy(g: Rng, upper: Host, polygonBox: Box3, t: number, color: Token): PlacedVolume {
	const ax = g.pick([0, 1] as const);
	const ua = 1 - ax;
	const over = g.range(R.canopyOverhangM);
	const along: [number, number] = [lo(polygonBox, ax) - t - over, hi(polygonBox, ax) + t + over];
	const centre = (lo(upper.box, ua) + hi(upper.box, ua)) / 2;
	const half = ((hi(upper.box, ua) - lo(upper.box, ua)) * g.range(R.canopyWidthRatio)) / 2;
	const top = hi(upper.box, 2);
	const th = g.range(R.canopyThicknessM);
	const box = boxOf(
		ax,
		along,
		ua,
		[centre - half, centre + half],
		[top - R.roofInsertM, top - R.roofInsertM + th]
	);
	return {
		spec: {
			id: 'canopy',
			host: upper.id,
			face: '+z',
			role: 'roof',
			section: [box[0], box[1], box[2], box[3], 0, 0],
			headM: th - R.roofInsertM,
			depthM: R.roofInsertM,
			kind: 'block',
			color
		},
		box,
		pierce: false
	};
}

/** Regelblatt step 4c: lanterns, interior roof blocks on low hosts that stay below the rim. */
function placeLanterns(
	g: Rng,
	hosts: readonly Host[],
	rimMin: number,
	placed: readonly PlacedVolume[],
	colors: readonly Token[]
): PlacedVolume[] {
	const out: PlacedVolume[] = [];
	hosts.forEach((host, i) => {
		if (g.next() > R.lanternChance) return;
		const b = host.box;
		const top = hi(b, 2);
		const head = Math.min(g.range(R.lanternHeadM), rimMin - top - R.lanternRimGapM);
		if (head < 0.35) return;
		const k = g.range(R.lanternSpanRatio);
		const w = (hi(b, 0) - lo(b, 0) - 2 * R.lanternInsetM) * k;
		const d = (hi(b, 1) - lo(b, 1) - 2 * R.lanternInsetM) * k;
		if (w < 0.6 || d < 0.6) return;
		const x0 =
			lo(b, 0) + R.lanternInsetM + (hi(b, 0) - lo(b, 0) - 2 * R.lanternInsetM - w) * g.next();
		const y0 =
			lo(b, 1) + R.lanternInsetM + (hi(b, 1) - lo(b, 1) - 2 * R.lanternInsetM - d) * g.next();
		const box: Box3 = [x0, x0 + w, y0, y0 + d, top - R.roofInsertM, top + head];
		const gap = bayRule.volumeGapM / 2;
		if (
			[...placed, ...out].some(
				(v) => !isEmptyBox(intersectBox(expandBox(box, gap), expandBox(v.box, gap)))
			)
		)
			return;
		out.push({
			spec: {
				id: `lantern-${i}`,
				host: host.id,
				face: '+z',
				role: 'roof',
				section: [box[0], box[1], box[2], box[3], 0, 0],
				headM: head,
				depthM: R.roofInsertM,
				kind: 'block',
				color: colors[i % colors.length]
			},
			box,
			pierce: false
		});
	});
	return out;
}

const roleOf = (face: Face): VolumeRole =>
	face === '-y' ? 'box' : face === '+y' ? 'rear' : 'cantilever';

/** One seed → a whole house: massing, the rectilinear notched shell, a spanning element, bay
 * volumes piercing the walls with framed openings, and interior lanterns. */
export function generateNest(seed: number) {
	const g = random(seed);
	const massing = generateMassing(g);
	const p = generateParams(seed, random(seed * 7919 + 17));
	const { W, D, H } = massing;
	const hosts: Host[] = [...massing.hosts];
	const o = p.shellOffsetM;
	const t = p.wallThicknessM;
	const z0 = 0;
	const polygon = shellPlan(
		hosts.map(({ box }) => box),
		o
	);
	const [stepAx, stepSign] = faceAxis(p.rimStepFace) as [0 | 1, 1 | -1];
	const rimBase = H + o + p.rimRiseM;
	const walls = shellWalls(polygon, (n) =>
		Math.abs(n[stepAx] - stepSign) < 1e-6 ? rimBase + p.rimStepM : rimBase
	);
	const rimMax = Math.max(...walls.map(({ rim }) => rim));
	const rimMin = Math.min(...walls.map(({ rim }) => rim));
	const xs = polygon.map(([x]) => x);
	const ys = polygon.map(([, y]) => y);
	const polygonBox: Box3 = [
		Math.min(...xs),
		Math.max(...xs),
		Math.min(...ys),
		Math.max(...ys),
		z0,
		rimMax
	];

	const { canopy } = p;
	const vg = random(seed * 104729 + 3);
	const vcolors = vg.shuffle(volumePalette.filter((c) => !hosts.some((h) => h.color === c)));
	let upper: Host | undefined;
	if (canopy || vg.next() < R.upperChance) {
		const w = W * vg.range(R.upperSpanRatio);
		const d = D * vg.range(R.upperSpanRatio);
		const x0 = -W / 2 + (W - w) * vg.next();
		const y0 = -D / 2 + (D - d) * vg.next();
		const top = canopy
			? rimMax + R.canopyClearM + R.roofInsertM + vg.range([0, 0.8])
			: rimMax + vg.range(R.upperRiseM);
		upper = {
			id: 'upper',
			box: [x0, x0 + w, y0, y0 + d, H, top],
			color: massing.spare[0] ?? '--nest-bone'
		};
		hosts.push(upper);
	}

	const ctx: PlaceContext = { hosts, walls, z0, t };
	const zones = facadeZones(
		hosts,
		walls,
		z0,
		hosts.filter(({ id }) => id !== 'upper').map(({ id }) => id)
	);
	const coreEdge = Math.max(W, D, H);
	const placed: PlacedVolume[] = [];
	let colorIndex = 0;
	const nextColor = () => vcolors[colorIndex++ % vcolors.length];
	const bridge = placeBridge(vg, ctx, zones, coreEdge, nextColor());
	if (bridge) placed.push(bridge);
	if (canopy && upper) placed.push(placeCanopy(vg, upper, polygonBox, t, nextColor()));

	const visible = (z: Zone) => z.face === '-y' || z.face === '+x';
	const cells = zones.flatMap((zone) =>
		bayCells(zone, p.bayWidthM, vg.next() < R.twoRowChance ? 2 : 1).map((cell) => ({ zone, cell }))
	);
	const ordered = [
		...vg.shuffle(cells.filter(({ zone }) => visible(zone))),
		...vg.shuffle(cells.filter(({ zone }) => !visible(zone)))
	];
	const piercingCount = Math.min(
		R.maxPiercing,
		Math.max(1, Math.round(p.pierceDensity * (cells.length + 1)))
	);
	let index = 0;
	for (const { zone, cell } of ordered) {
		if (placed.filter(({ pierce }) => pierce).length >= piercingCount) break;
		const cw = cell.u[1] - cell.u[0];
		const ch = cell.z[1] - cell.z[0];
		const w = Math.max(bayRule.minSectionM, cw * vg.range(R.bayFillRatio));
		const h = Math.max(bayRule.minSectionM, ch * vg.range(R.bayHeightRatio));
		const u0 = cell.u[0] + (cw - w) * vg.next();
		const v0 = cell.z[0] + (ch - h) * vg.next();
		const color = nextColor();
		const hollow = zone.face === '-y' && vg.next() < R.hollowChance;
		const volume = pierceThrough(
			ctx,
			zone,
			{ u: [u0, u0 + w], z: [v0, v0 + h] },
			vg.range(R.protrusionM),
			bayRule.minProtrusionM,
			placed,
			{
				id: `vol-${index}`,
				role: roleOf(zone.face),
				kind: hollow ? 'hollow' : 'block',
				color,
				...(hollow && { inner: innerOf[color] ?? '--nest-door' })
			}
		);
		if (volume) {
			placed.push(volume);
			index++;
		}
	}
	const lanternHosts = hosts.filter(({ id }) => id !== 'upper' && (id !== 'main' || !upper));
	placed.push(...placeLanterns(vg, lanternHosts, rimMin, placed, vcolors.slice(3)));

	const core: Nest3Core = {
		id: `nest3-seed-${seed}`,
		hosts,
		volumes: placed.map(({ spec }) => spec)
	};
	const shell = buildShell(walls, polygon, placed, { ...p, z0, heightM: H });
	const structure = renderCore(core, placed, p);
	return {
		core,
		params: p,
		placed,
		shell,
		structure,
		drawables: [...structure.drawables, ...shell.drawables]
	};
}

function generatedSpecimen(seed: number): StudySpecimen {
	let built: { drawables: readonly Drawable[]; focus: Bounds3 } | undefined;
	const read = () => {
		if (built) return built;
		const { drawables } = generateNest(seed);
		built = {
			drawables,
			focus: readDrawablesBounds(drawables) ?? { min: [-8, -8, 0], max: [8, 8, 9] }
		};
		return built;
	};
	return {
		id: `nest3-s${seed}`,
		title: `NEST3 seed ${seed}`,
		seed,
		site: { lengthM: 20, widthM: 20, cellSizeM: 5 },
		lattice: 'box',
		levelHeightM: 3,
		storeys: 3,
		system: 'stack',
		bodies: [{ module: 'carrier', x: [-1, 0], y: [-1, 0], levels: [0, 1] }],
		camera: nest2Camera,
		hideBaseMassing: true,
		extraDrawables: () => read().drawables,
		extraFocusBounds: () => read().focus
	};
}

export type GeneratedNest = ReturnType<typeof generateNest>;

export const nest3Seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
export const nest3Specimens: readonly StudySpecimen[] = nest3Seeds.map(generatedSpecimen);
