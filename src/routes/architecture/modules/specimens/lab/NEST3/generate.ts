import type { Bounds3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import type { StudySpecimen } from '../../specimen';
import { readDrawablesBounds } from '../NEST/types';
import {
	nest2Camera,
	type PierceSelection,
	type VolumeRole,
	type VolumeSpec
} from '../NEST2/config';
import { hi, lo, type Box3, type Face, type Token } from '../NEST2/insert';
import { placeVolumes, renderCore, selectsPierce, type Nest3Core } from './nest-core';
import { r2Base, type R2Params } from '../NEST2/r2-params';
import { facetedInsertShell } from './rule-m2';

/** The generator's ranges: every seed draws inside them, nothing is tuned per seed. */
export const generatorRanges = {
	widthM: [5.5, 8.5],
	depthM: [5, 7.5],
	heightM: [5, 8],
	volumeCount: [3, 7],
	sideHeadM: [1.3, 2.2],
	chuteHeadM: [2.2, 3.0],
	roofHeadM: [0.8, 1.5],
	shellOffsetM: [0.24, 0.36],
	pierceRatio: [0.45, 0.9],
	facetCount: [4, 7],
	shellYawRad: [-0.12, 0.12],
	reentrantDepthRatio: [0.1, 0.28],
	overhangRatio: [0.12, 0.25],
	/** Keeps inserted volumes off the core's vertical edges, so neighbours never meet inside. */
	edgeMarginM: 1.1,
	/** Keeps upper-row volumes below the core top, clear of roof inserts. */
	topMarginM: 0.6,
	annexChance: 0.6,
	upperChance: 0.65,
	chuteChance: 0.4,
	hollowChance: 0.5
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

type Cell = Readonly<{
	face: Face;
	u: readonly [number, number];
	v: readonly [number, number];
	row: 0 | 1;
}>;

const sideFaces: readonly Face[] = ['-y', '+x', '-x', '+y'];
const roleOf = (face: Face): VolumeRole =>
	face === '-y' ? 'box' : face === '+y' ? 'rear' : 'cantilever';

/** Four cells per vertical face of the main block (two columns, two rows), inset from the
 * vertical edges and the top so inserted volumes never meet. */
function faceCells(main: Box3, blocked: (face: Face, v: [number, number]) => boolean): Cell[] {
	const R = generatorRanges;
	const H = hi(main, 2) - lo(main, 2);
	const rows: [number, number][] = [
		[lo(main, 2) + 0.12 * H, lo(main, 2) + 0.5 * H],
		[lo(main, 2) + 0.5 * H, hi(main, 2) - R.topMarginM]
	];
	return sideFaces.flatMap((face) => {
		const a = face[1] === 'x' ? 1 : 0;
		const [u0, u1] = [lo(main, a) + R.edgeMarginM, hi(main, a) - R.edgeMarginM];
		const mid = (u0 + u1) / 2;
		const cols: [number, number][] = [
			[u0, mid],
			[mid, u1]
		];
		return rows.flatMap((v, row) =>
			blocked(face, v) ? [] : cols.map((u): Cell => ({ face, u, v, row: row as 0 | 1 }))
		);
	});
}

/** A seeded core (main block, optional low annex and upper block, studio palette) with 3–7
 * volumes on distinct face cells: the first is always an interior roof block. */
export function generateCore(seed: number): Nest3Core {
	const R = generatorRanges;
	const g = random(seed);
	const W = g.range(R.widthM);
	const D = g.range(R.depthM);
	const H = g.range(R.heightM);
	const main: Box3 = [-W / 2, W / 2, -D / 2, D / 2, 0, H];
	const colors = g.shuffle(hostPalette);
	const hosts: { id: string; box: Box3; color: Token }[] = [
		{ id: 'main', box: main, color: colors[0] }
	];
	let annexFace: Face | undefined;
	let annexTop = 0;
	if (g.next() < R.annexChance) {
		annexFace = g.pick(['-x', '+y'] as const);
		const reach = g.range([1.2, 2.2]);
		annexTop = H * g.range([0.35, 0.55]);
		const a = annexFace === '-x' ? 1 : 0;
		const span = (hi(main, a) - lo(main, a)) * g.range([0.5, 0.8]);
		const start = lo(main, a) + (hi(main, a) - lo(main, a) - span) * g.next();
		const box: Box3 =
			annexFace === '-x'
				? [-W / 2 - reach, -W / 2, start, start + span, 0, annexTop]
				: [start, start + span, D / 2, D / 2 + reach, 0, annexTop];
		hosts.push({ id: 'annex', box, color: colors[1] });
	}
	if (g.next() < R.upperChance) {
		const w = W * g.range([0.4, 0.7]);
		const d = D * g.range([0.5, 0.85]);
		const x0 = -W / 2 + (W - w) * g.next();
		const y0 = -D / 2 + (D - d) * g.next();
		hosts.push({
			id: 'upper',
			box: [x0, x0 + w, y0, y0 + d, H, H + H * g.range([0.15, 0.3])],
			color: colors[2]
		});
	}
	const blocked = (face: Face, v: [number, number]) => face === annexFace && v[0] < annexTop + 0.3;
	const cells = faceCells(main, blocked);
	const visible = g.shuffle(cells.filter((c) => c.face === '-y' || c.face === '+x'));
	const hidden = g.shuffle(cells.filter((c) => c.face !== '-y' && c.face !== '+x'));
	const count = g.int(R.volumeCount);
	const used = [...visible, ...hidden].slice(0, count - 1);
	const vcolors = g.shuffle(volumePalette.filter((c) => !hosts.some((h) => h.color === c)));
	const roofHost = hosts.find((h) => h.id === 'upper') ?? hosts[0];
	const rb = roofHost.box;
	const rw = (hi(rb, 0) - lo(rb, 0)) * g.range([0.3, 0.55]);
	const rd = (hi(rb, 1) - lo(rb, 1)) * g.range([0.3, 0.55]);
	const rx = lo(rb, 0) + 0.2 + (hi(rb, 0) - lo(rb, 0) - rw - 0.4) * g.next();
	const ry = lo(rb, 1) + 0.2 + (hi(rb, 1) - lo(rb, 1) - rd - 0.4) * g.next();
	const volumes: VolumeSpec[] = [
		{
			id: 'roof-block',
			host: roofHost.id,
			face: '+z',
			role: 'roof',
			section: [rx, rx + rw, ry, ry + rd, 0, 0],
			headM: g.range(R.roofHeadM),
			kind: 'block',
			color: vcolors[0 % vcolors.length]
		}
	];
	used.forEach((cell, i) => {
		const color = vcolors[(i + 1) % vcolors.length];
		const cw = cell.u[1] - cell.u[0];
		const ch = cell.v[1] - cell.v[0];
		const w = cw * g.range([0.5, 0.85]);
		const h = ch * g.range([0.5, 0.85]);
		const u0 = cell.u[0] + (cw - w) * g.next();
		const chute = cell.face === '-y' && cell.row === 0 && g.next() < R.chuteChance;
		const v0 = chute ? 0 : cell.v[0] + (ch - h) * g.next();
		const v1 = chute ? cell.v[1] * 0.85 : v0 + h;
		const section: Box3 =
			cell.face[1] === 'x' ? [0, 0, u0, u0 + w, v0, v1] : [u0, u0 + w, 0, 0, v0, v1];
		const hollow = !chute && cell.face === '-y' && g.next() < R.hollowChance;
		volumes.push({
			id: `vol-${i}`,
			host: 'main',
			face: cell.face,
			role: chute ? 'chute' : roleOf(cell.face),
			section,
			headM: g.range(chute ? R.chuteHeadM : R.sideHeadM),
			kind: chute ? 'chute' : hollow ? 'hollow' : 'block',
			color: chute ? '--nest-orange' : color,
			...(hollow && { inner: innerOf[color] ?? '--nest-door' })
		});
	});
	return { id: `nest3-seed-${seed}`, hosts, volumes };
}

const ruleOptions: readonly (readonly Face[])[] = [
	['-y', '+x'],
	['-y'],
	['+x'],
	['-y', '+x', '-x'],
	['-y', '+x', '+y']
];

/** The seeded pierce rule, repaired by the rule itself (never per seed): it widens its head
 * threshold and then its faces until at least two volumes pierce. Roof blocks never pierce, so
 * at least one volume always stays inside. */
function seededSelection(core: Nest3Core, g: ReturnType<typeof random>): PierceSelection {
	const roles: VolumeRole[] = ['box', 'chute', 'cantilever', 'rear'];
	let rule: PierceSelection = { faces: g.pick(ruleOptions), roles, minHeadM: g.range([0, 1.8]) };
	const count = (r: PierceSelection) =>
		core.volumes.filter((v) => selectsPierce(v, { ...r2Base, pierceSelection: r })).length;
	if (count(rule) < 2) rule = { ...rule, minHeadM: 0 };
	for (const face of sideFaces) {
		if (count(rule) >= 2) break;
		if (!rule.faces.includes(face)) rule = { ...rule, faces: [...rule.faces, face] };
	}
	return rule;
}

/** The seeded parameters inside the Regelblatt's free ranges. */
export function generateParams(
	seed: number,
	core: Nest3Core,
	base: Partial<R2Params> = {}
): R2Params {
	const R = generatorRanges;
	const g = random(seed * 7919 + 17);
	return {
		...r2Base,
		shellOffsetM: g.range(R.shellOffsetM),
		pierceRatio: g.range(R.pierceRatio),
		facetCount: g.int(R.facetCount),
		shellYawRad: g.range(R.shellYawRad),
		reentrantDepthRatio: g.range(R.reentrantDepthRatio),
		overhangRatio: g.range(R.overhangRatio),
		pierceSelection: seededSelection(core, g),
		seed,
		...base
	};
}

/** One seed → a whole house: core, volumes inserted into it, and the faceted insert-host shell
 * with framed openings where the rule-selected volumes pierce it. */
export function generateNest(seed: number, params: Partial<R2Params> = {}) {
	const core = generateCore(seed);
	const p = generateParams(seed, core, params);
	const { probe, build } = facetedInsertShell(core, p);
	const placed = placeVolumes(core, p, probe);
	const shell = build(placed);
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
