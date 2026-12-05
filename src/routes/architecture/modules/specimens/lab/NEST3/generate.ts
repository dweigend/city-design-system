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
import { random, type Rng } from './random';
import {
	buildShell,
	chamferConvex,
	localRim,
	shellPlan,
	shellWalls,
	splitAtHosts
} from './rule-m3';
import { innerOf, placeBridge, placeCanopy, placeChute, spanningRule } from './spanning';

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
	/** Rim above the block behind each wall, and the coping cap that finishes it. */
	parapetM: [0.2, 0.45],
	copingM: [0.05, 0.09],
	copingLipM: [0.02, 0.05],
	reentrantDepthRatio: [0.1, 0.28],
	/** Share of the facade bays that carry a piercing volume (the bridge counts). */
	pierceDensity: [0, 1.4],
	/** Upper bound of piercing volumes, so bold volumes never crowd a facade. */
	maxPiercing: 8,
	bayWidthM: [2.4, 4.4],
	bayFillRatio: [0.8, 1],
	bayHeightRatio: [0.65, 1],
	twoRowChance: 0.5,
	protrusionM: [0.8, 2.0],
	hollowChance: 0.4,
	/** Bay volumes keep at least this share of the core edge, so no stub remains. */
	minVolumeRatio: 0.22,
	/** Convex shell corners are chamfered by this much when both edges are long enough. */
	chamferChance: 0.6,
	chamferM: [0.4, 0.9],
	chamferMinEdgeM: 3.2,
	roofInsertM: 0.1,
	lanternChance: 0.75,
	lanternHeadM: [0.5, 1.3],
	lanternSpanRatio: [0.6, 0.85],
	lanternInsetM: 0.3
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
		collarM: 0.09,
		collarDepthM: 0.22,
		insertDepthM: bayRule.insertDepthM,
		shellOffsetM: g.range(R.shellOffsetM),
		parapetM: g.range(R.parapetM),
		copingM: g.range(R.copingM),
		copingLipM: g.range(R.copingLipM),
		reentrantDepthRatio: g.range(R.reentrantDepthRatio),
		pierceDensity: g.range(R.pierceDensity),
		bayWidthM: g.range(R.bayWidthM),
		spanning: g.pick(spanningRule.types),
		chamferM: g.next() < R.chamferChance ? g.range(R.chamferM) : 0,
		seed
	};
}

export type Nest3Params = ReturnType<typeof generateParams>;

/** Regelblatt step 4c: lanterns, roof blocks on low hosts that rise through the open shell top;
 * they stay inside the host footprint, so they never meet a wall. */
function placeLanterns(
	g: Rng,
	hosts: readonly Host[],
	placed: readonly PlacedVolume[],
	colors: readonly Token[]
): PlacedVolume[] {
	const out: PlacedVolume[] = [];
	hosts.forEach((host, i) => {
		if (g.next() > R.lanternChance) return;
		const b = host.box;
		const top = hi(b, 2);
		const head = g.range(R.lanternHeadM);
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

/** Regelblatt step 1b: the upper block on the main roof. It rises above the rim; under a
 * canopy its height derives from the highest rim, so the deck clears every wall. */
function placeUpper(
	g: Rng,
	massing: ReturnType<typeof generateMassing>,
	rimMax: number,
	canopy: boolean
): Host | undefined {
	if (!canopy && g.next() >= R.upperChance) return undefined;
	const { W, D, H } = massing;
	const w = W * g.range(R.upperSpanRatio);
	const d = D * g.range(R.upperSpanRatio);
	const x0 = -W / 2 + (W - w) * g.next();
	const y0 = -D / 2 + (D - d) * g.next();
	const top = canopy
		? rimMax + spanningRule.canopyClearM + spanningRule.roofInsertM + g.range([0, 0.8])
		: rimMax + g.range(R.upperRiseM);
	return {
		id: 'upper',
		box: [x0, x0 + w, y0, y0 + d, H, top],
		color: massing.spare[0] ?? '--nest-bone'
	};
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
	const polygon = chamferConvex(
		shellPlan(
			hosts.map(({ box }) => box),
			o
		),
		p.chamferM,
		R.chamferMinEdgeM
	);
	const rimOf = localRim([...hosts], o, p.parapetM);
	const walls = shellWalls(
		splitAtHosts(
			polygon,
			hosts.map(({ box }) => box),
			rimOf
		),
		rimOf
	);
	const rimMax = Math.max(...walls.map(({ rim }) => rim));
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

	const canopy = p.spanning === 'canopy';
	const vg = random(seed * 104729 + 3);
	const vcolors = vg.shuffle(volumePalette.filter((c) => !hosts.some((h) => h.color === c)));
	const upper = placeUpper(vg, massing, rimMax, canopy);
	if (upper) hosts.push(upper);

	const ctx: PlaceContext = { hosts, walls, z0, t };
	const zones = facadeZones(
		hosts,
		walls,
		z0,
		hosts.filter(({ id }) => id !== 'upper').map(({ id }) => id)
	);
	const coreEdge = Math.max(W, D, H);
	const placed: PlacedVolume[] = [];
	const props: Drawable[] = [];
	const obstacles: Box3[] = [];
	let colorIndex = 0;
	const nextColor = () => vcolors[colorIndex++ % vcolors.length];
	const add = (volume: PlacedVolume | undefined) => {
		if (!volume) return false;
		placed.push(volume);
		obstacles.push(volume.box);
		return true;
	};
	if (canopy && upper) {
		const deck = placeCanopy(vg, upper, polygonBox, t, nextColor());
		add(deck.volume);
		props.push(...deck.props);
		obstacles.push(...deck.propBoxes);
	} else if (
		p.spanning !== 'chute' ||
		!add(placeChute(vg, ctx, zones, H, coreEdge, obstacles, '--nest-orange'))
	)
		add(placeBridge(vg, ctx, zones, coreEdge, obstacles, nextColor()));

	const minBay = Math.max(bayRule.minSectionM, R.minVolumeRatio * coreEdge);
	// Dense facades use narrower bays: the bay width runs from `bayWidthM` down to the floor.
	const density = Math.min(1, p.pierceDensity);
	const bayWidth = Math.max(minBay, p.bayWidthM + (minBay - p.bayWidthM) * density);
	const visible = (z: Zone) => z.face === '-y' || z.face === '+x';
	const cells = zones
		.flatMap((zone) =>
			bayCells(zone, bayWidth, vg.next() < R.twoRowChance ? 2 : 1, minBay).map((cell) => ({
				zone,
				cell
			}))
		)
		.filter(({ cell }) => cell.u[1] - cell.u[0] >= minBay && cell.z[1] - cell.z[0] >= minBay);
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
		const w = Math.min(cw, Math.max(minBay, cw * vg.range(R.bayFillRatio)));
		const h = Math.min(ch, Math.max(minBay, ch * vg.range(R.bayHeightRatio)));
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
			obstacles,
			{
				id: `vol-${index}`,
				role: roleOf(zone.face),
				kind: hollow ? 'hollow' : 'block',
				color,
				...(hollow && { inner: innerOf[color] ?? '--nest-door' })
			}
		);
		if (add(volume)) index++;
	}
	const lanternHosts = hosts.filter(({ id }) => id !== 'upper' && (id !== 'main' || !upper));
	placed.push(...placeLanterns(vg, lanternHosts, placed, vcolors.slice(3)));

	const core: Nest3Core = {
		id: `nest3-seed-${seed}`,
		hosts,
		volumes: placed.map(({ spec }) => spec)
	};
	const shell = buildShell(
		walls,
		polygon,
		placed,
		{ ...p, z0, heightM: H },
		{ props, boxes: placed.filter(({ box }) => box[4] <= z0 + 1e-6).map(({ box }) => box) }
	);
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
