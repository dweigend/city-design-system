import type { Vec2, Vec3 } from '$lib/core/geometry';
import { Builder, look, type LabScene, type Look } from '../../../lab/kit';
import {
	ROT_LOOK, annulusArc, deg, drum, hopper, makeScene, openFrame, pier, rbox, rot2, rotSteps,
	skyTube, solarRoof, uHedge, uRamp
} from './shared';

/**
 * Mechanism 2 · polar / radial order.
 * Four hubs (D1, K, K2, D2) sit on one shallow arc; D3 is a satellite sub-hub of D2.
 * Every volume is placed in polar coordinates (hub, radius, azimuth, dock, storey):
 * its long axis follows the radius (radial) or the drum tangent (tangential), may slide
 * along that axis from its port, and turns by the hub's storey twist. Connectors run
 * between polar perimeter ports, so they cut across all local axes.
 *
 * A variant is one PolarSpec: the arc, hub table, satellite table, link table and a few
 * form switches. Round 2 keeps the mechanism and only re-tunes those tables.
 */

type HubId = 'D1' | 'K' | 'K2' | 'D2' | 'D3';
type Dock = 'radial' | 'tangential';
type Spin = -1 | 0 | 1;

type PolarHub = Readonly<{
	id: HubId; x: number; y: number; radiusM: number; spin: Spin; twistStepDeg: number; jitterDeg: number;
}>;

type Satellite = Readonly<{
	hub: HubId; radiusM: number; azimuthDeg: number; dock: Dock; storey: number; slideM?: number;
}>;

type Placement = Readonly<{ x: number; y: number; yaw: number }>;
type Port = readonly [hub: HubId, radiusM: number, azimuthDeg: number, z: number];

/** Storey index used by the twist rule: lower, mid, crown. */
const STOREY = { lower: 0, mid: 1, crown: 2 } as const;

type ArcHubSpec = Readonly<{
	bearingDeg: number; offsetM: number; radiusM: number; spin: Spin; twistStepDeg: number; jitterDeg: number;
}>;

type PolarSpec = Readonly<{
	seed: string;
	/** The four main centres string along this shallow arc (bearing 0 = +Y from the arc centre). */
	arc: Readonly<{ cx: number; cy: number; radiusM: number }>;
	hubs: Readonly<Record<'D1' | 'K' | 'K2' | 'D2', ArcHubSpec>>;
	subHubs: Readonly<{
		D3: Readonly<{ parent: 'D2'; radiusM: number; azimuthDeg: number; hubRadiusM: number; spin: Spin; twistStepDeg: number; jitterDeg: number }>;
	}>;
}>;

type SatId = 'B1' | 'W1' | 'W2' | 'DECK' | 'C1' | 'STAIR' | 'C2' | 'C3' | 'F2' | 'B3' | 'W3' | 'C4' | 'P3' | 'LAND';
type Sats = Readonly<Record<Exclude<SatId, 'LAND'>, Satellite> & { LAND?: Satellite }>;

type Ramp = Readonly<{ from: Port; to: Port; width: number; wallH: number; floorT: number }>;
type Tube = Readonly<{ from: Port; to: Port; r: number }>;

/** Branch stair: foot as a polar port (R1) or as a turn and pitch off the ramp (R2); sideM shifts the fork to the ramp's right flank (R3). */
type Branch = Readonly<{ branchT: number; width: number; count: number; sideM?: number }> &
	({ foot: Port } | { turnDeg: number; pitchDeg: number });

/** R1: two crossing orange chutes with a block at the crossing. */
type XSpine = Readonly<{ kind: 'x'; OA: Ramp; OB: Ramp }>;

/** R2: one shared cantilevered landing (satellite LAND) that splits into a rising and a falling chute. */
type LandingSpine = Readonly<{
	kind: 'landing';
	size: readonly [len: number, wid: number];
	z: number; width: number; wallH: number; floorT: number;
	up: Readonly<{ fromUV: Vec2; to: Port }>;
	down: Readonly<{ fromUV: Vec2; to: Port }>;
}>;

type Links = Readonly<{
	BL: Ramp & Readonly<{ pierTs: readonly number[]; pierM: number }>;
	BS: Branch;
	spine: XSpine | LandingSpine;
	T1: Tube;
	T2: Tube;
}>;

type Form = Readonly<{
	solarTilt: number;
	core: Readonly<{ size: number; top: number }>;
	stair: Readonly<{ run: number; rise: number; width: number; solid: boolean }>;
	b1: Readonly<{ z0: number; z1: number }>;
	w1Lift: number;
	w2: Readonly<{ len: number; z0: number; z1: number; pierU: readonly number[]; pierV: readonly number[]; windowU: number }>;
	c1: Readonly<{ hopperTop: number; top: number; len: number; wid: number; hopperBot: Vec2; hopperTopSize: Vec2 }>;
	c2: Readonly<{ len: number; wid: number; z0: number; z1: number; door: boolean }>;
	c4: Readonly<{ openings: 'front' | 'side' }>;
	b3PierM: number;
	f2: 'r1' | 'airy' | 'open';
	hedgeRing: 'arc' | 'sculpted';
	/** R3: pale clean roof deck with a low hedge tucked at the back edge instead of a centred planter. */
	w2Roof?: 'planter' | 'clean';
}>;

type Looks = Readonly<Record<keyof typeof ROT_LOOK, Look>>;

type PolarVariant = Readonly<{
	id: string; title: string; polar: PolarSpec; sat: Sats; links: Links; form: Form; looks: Looks;
}>;

type Ctx = Readonly<{ v: PolarVariant; hubs: Record<HubId, PolarHub>; L: Looks }>;

// ---------- R1 tables ----------

const R1: PolarVariant = {
	id: 'm2-r1',
	title: 'ROT · M2 polar hubs · R1',
	polar: {
		seed: 'ROT-th-03-m2',
		arc: { cx: 0, cy: -38, radiusM: 42 },
		hubs: {
			D1: { bearingDeg: -12.39, offsetM: -0.02, radiusM: 5.5, spin: 1, twistStepDeg: 5, jitterDeg: 1.5 },
			K: { bearingDeg: 0, offsetM: -2, radiusM: 2, spin: -1, twistStepDeg: 4, jitterDeg: 1 },
			K2: { bearingDeg: 1.89, offsetM: 3.53, radiusM: 1.5, spin: -1, twistStepDeg: 2.5, jitterDeg: 1 },
			D2: { bearingDeg: 12.09, offsetM: 0.95, radiusM: 4, spin: -1, twistStepDeg: 10, jitterDeg: 1.5 }
		},
		subHubs: {
			D3: { parent: 'D2', radiusM: 9.2, azimuthDeg: -102.5, hubRadiusM: 2.25, spin: -1, twistStepDeg: 8, jitterDeg: 2 }
		}
	},
	sat: {
		B1: { hub: 'D1', radiusM: 6.5, azimuthDeg: -90, dock: 'tangential', storey: STOREY.lower },
		W1: { hub: 'D1', radiusM: 6.6, azimuthDeg: -149, dock: 'tangential', storey: STOREY.lower },
		W2: { hub: 'D1', radiusM: 6.9, azimuthDeg: -80, dock: 'tangential', storey: STOREY.lower, slideM: 4.5 },
		DECK: { hub: 'D1', radiusM: 6.4, azimuthDeg: -20, dock: 'radial', storey: STOREY.mid },
		C1: { hub: 'D1', radiusM: 1.2, azimuthDeg: 10, dock: 'radial', storey: STOREY.crown },
		STAIR: { hub: 'K', radiusM: 5.5, azimuthDeg: -100, dock: 'radial', storey: STOREY.lower },
		C2: { hub: 'K', radiusM: 1.5, azimuthDeg: -90, dock: 'tangential', storey: STOREY.crown, slideM: -0.5 },
		C3: { hub: 'K2', radiusM: 0.4, azimuthDeg: -90, dock: 'tangential', storey: STOREY.crown },
		F2: { hub: 'D2', radiusM: 4.6, azimuthDeg: -93, dock: 'tangential', storey: STOREY.lower, slideM: 4.7 },
		B3: { hub: 'D2', radiusM: 4.5, azimuthDeg: -95, dock: 'tangential', storey: STOREY.mid, slideM: -4 },
		W3: { hub: 'D2', radiusM: 4.6, azimuthDeg: -110, dock: 'tangential', storey: STOREY.mid, slideM: 1 },
		C4: { hub: 'D2', radiusM: 0.9, azimuthDeg: 80, dock: 'tangential', storey: STOREY.crown },
		P3: { hub: 'D3', radiusM: 0.7, azimuthDeg: 60, dock: 'tangential', storey: STOREY.crown }
	},
	links: {
		BL: { from: ['D1', 13.04, -85.6, 1.5], to: ['K', 5.8, -75, 3.5], width: 1.5, wallH: 0.8, floorT: 0.3, pierTs: [0.1, 0.62], pierM: 0.5 },
		BS: { branchT: 0.5, foot: ['K', 13.92, -104.1, 0], width: 1.2, count: 12 },
		spine: {
			kind: 'x',
			OA: { from: ['D1', 7.5, -41.8, 5.5], to: ['D2', 6.1, -139, 8.5], width: 1.8, wallH: 1.0, floorT: 0.35 },
			OB: { from: ['K', 4.24, -135, 5.5], to: ['D3', 3.0, 145, 2.5], width: 1.8, wallH: 1.0, floorT: 0.35 }
		},
		T1: { from: ['D1', 3.2, -10, 11.6], to: ['K', 3.6, 170, 11.6], r: 0.4 },
		T2: { from: ['K', 3.6, 5, 12.3], to: ['D2', 2.4, 190, 12.3], r: 0.4 }
	},
	form: {
		solarTilt: 0.08,
		core: { size: 4, top: 11 },
		stair: { run: 3.4, rise: 3, width: 2, solid: true },
		b1: { z0: 2.5, z1: 6 },
		w1Lift: 0,
		w2: { len: 6, z0: 2.5, z1: 5.5, pierU: [1.9], pierV: [-1.1, 1.1], windowU: 1.4 },
		c1: { hopperTop: 9.4, top: 12.5, len: 5.5, wid: 5, hopperBot: [2.4, 2.2], hopperTopSize: [5.0, 4.6] },
		c2: { len: 7, wid: 5, z0: 11, z1: 14, door: true },
		c4: { openings: 'front' },
		b3PierM: 1.4,
		f2: 'r1',
		hedgeRing: 'arc'
	},
	looks: ROT_LOOK
};

// ---------- R2 tables ----------

/** Calmer model-making surfaces: larger, softer grain cells. */
const CALM_LOOKS: Looks = {
	...ROT_LOOK,
	concrete: look('concrete', { grain: { amount: 0.05, cellM: 0.5 }, edge: true }),
	concreteDark: look('concrete-dark', { grain: { amount: 0.05, cellM: 0.5 }, edge: true }),
	timber: look('timber', { grain: { amount: 0.04, cellM: 0.45 }, edge: true }),
	timberWarm: look('timber-warm', { grain: { amount: 0.04, cellM: 0.45 }, edge: true }),
	hedge: look('hedge', { grain: { amount: 0.1, cellM: 0.3 }, edge: false }),
	hedgeDark: look('hedge-dark', { grain: { amount: 0.1, cellM: 0.3 }, edge: false })
};

/** Crisp sculpted hedges: dark green, edged, fine low grain. */
const CRISP_LOOKS: Looks = {
	...ROT_LOOK,
	hedge: look('hedge', { grain: { amount: 0.08, cellM: 0.25 }, edge: true }),
	hedgeDark: look('hedge-dark', { grain: { amount: 0.06, cellM: 0.25 }, edge: true })
};

const R2A: PolarVariant = {
	id: 'm2-r2a',
	title: 'ROT · M2 polar hubs · R2a shared landing',
	polar: {
		...R1.polar,
		hubs: {
			...R1.polar.hubs,
			D1: { ...R1.polar.hubs.D1, bearingDeg: -13.0, offsetM: 0 }
		}
	},
	sat: {
		...R1.sat,
		B1: { ...R1.sat.B1, azimuthDeg: -95 },
		W2: { ...R1.sat.W2, slideM: 3.1 },
		C1: { hub: 'D1', radiusM: 0.5, azimuthDeg: 170, dock: 'radial', storey: STOREY.crown },
		C2: { ...R1.sat.C2, slideM: -0.2 },
		STAIR: { hub: 'K', radiusM: 4.4, azimuthDeg: -60, dock: 'radial', storey: STOREY.lower },
		B3: { ...R1.sat.B3, slideM: -3.4 },
		LAND: { hub: 'K', radiusM: 4.6, azimuthDeg: -98, dock: 'tangential', storey: STOREY.lower }
	},
	links: {
		BL: {
			from: ['D1', 12.4, -110, 2.1], to: ['K', 6.7, -98.5, 2.9],
			width: 1.5, wallH: 0.75, floorT: 0.3, pierTs: [0.07, 0.96], pierM: 0.36
		},
		BS: { branchT: 0.42, turnDeg: 24, pitchDeg: 38, width: 1.2, count: 13 },
		spine: {
			kind: 'landing',
			size: [3.6, 3.8], z: 5.0, width: 1.7, wallH: 1.0, floorT: 0.4,
			up: { fromUV: [-0.7, 0.95], to: ['D2', 7.36, -143.3, 7.8] },
			down: { fromUV: [-0.2, -0.95], to: ['D3', 2.4, 160, 2.5] }
		},
		T1: { from: ['D1', 1.8, -5, 11.6], to: ['K', 3.0, 160, 11.6], r: 0.4 },
		T2: { from: ['K', 3.0, 8, 12.3], to: ['D2', 2.0, 185, 12.3], r: 0.4 }
	},
	form: {
		solarTilt: 0,
		core: { size: 3.2, top: 11 },
		stair: { run: 3.4, rise: 3, width: 1.8, solid: false },
		b1: { z0: 2.8, z1: 6.2 },
		w1Lift: 0.4,
		w2: { len: 5.2, z0: 3.0, z1: 5.8, pierU: [-1.7, 1.7], pierV: [0.9], windowU: 1.0 },
		c1: { hopperTop: 9.6, top: 12.6, len: 5.2, wid: 4.8, hopperBot: [2.2, 2.0], hopperTopSize: [4.8, 4.4] },
		c2: { len: 6.6, wid: 4.8, z0: 11, z1: 14, door: false },
		c4: { openings: 'side' },
		b3PierM: 1.0,
		f2: 'airy',
		hedgeRing: 'arc'
	},
	looks: CALM_LOOKS
};

const R2B: PolarVariant = {
	...R2A,
	id: 'm2-r2b',
	title: 'ROT · M2 polar fan · R2b',
	polar: {
		seed: 'ROT-th-03-m2',
		arc: { cx: 0, cy: -26, radiusM: 30 },
		hubs: {
			D1: { bearingDeg: -19.5, offsetM: 0, radiusM: 5.5, spin: 1, twistStepDeg: 7, jitterDeg: 1.5 },
			K: { bearingDeg: 0, offsetM: -2, radiusM: 2, spin: -1, twistStepDeg: 6, jitterDeg: 1 },
			K2: { bearingDeg: 2.56, offsetM: 3.53, radiusM: 1.5, spin: -1, twistStepDeg: 4, jitterDeg: 1 },
			D2: { bearingDeg: 17.5, offsetM: 0.95, radiusM: 4, spin: -1, twistStepDeg: 13, jitterDeg: 1.5 }
		},
		subHubs: {
			D3: { parent: 'D2', radiusM: 9.2, azimuthDeg: -104, hubRadiusM: 2.25, spin: -1, twistStepDeg: 11, jitterDeg: 2 }
		}
	},
	sat: {
		...R2A.sat,
		C1: { hub: 'D1', radiusM: 0.9, azimuthDeg: 160, dock: 'radial', storey: STOREY.crown },
		C2: { ...R1.sat.C2, slideM: -0.6 }
	},
	links: {
		...R2A.links,
		BL: { ...R2A.links.BL, from: ['D1', 12.4, -110, 2.5], to: ['K', 6.7, -98.5, 3.3] },
		BS: { branchT: 0.4, turnDeg: 22, pitchDeg: 38, width: 1.2, count: 15 },
		spine: {
			kind: 'landing',
			size: [3.6, 3.8], z: 5.5, width: 1.7, wallH: 1.0, floorT: 0.4,
			up: { fromUV: [-0.7, 0.95], to: ['D2', 7.36, -143.3, 8.3] },
			down: { fromUV: [-0.2, -0.95], to: ['D3', 2.4, 160, 2.8] }
		},
		T1: { from: ['D1', 2.2, -5, 12.3], to: ['K', 3.0, 160, 12.3], r: 0.4 },
		T2: { from: ['K', 3.0, 8, 12.8], to: ['D2', 2.0, 185, 12.8], r: 0.4 }
	},
	form: {
		...R2A.form,
		core: { size: 2.8, top: 11.4 },
		b1: { z0: 3.6, z1: 6.8 },
		w1Lift: 1.0,
		w2: { len: 5.2, z0: 3.6, z1: 6.3, pierU: [-1.7, 1.7], pierV: [0.9], windowU: 1.0 },
		c1: { hopperTop: 10.8, top: 13.8, len: 5.4, wid: 5.0, hopperBot: [1.8, 1.6], hopperTopSize: [5.0, 4.6] },
		c2: { len: 7.0, wid: 5.0, z0: 11.4, z1: 14.4, door: false },
		hedgeRing: 'sculpted'
	},
	looks: CRISP_LOOKS
};

// ---------- R3 tables ----------

/** Calm architectural concrete: barely visible broad grain on every concrete volume. */
const SMOOTH_LOOKS: Looks = {
	...CRISP_LOOKS,
	concrete: look('concrete', { grain: { amount: 0.025, cellM: 0.8 }, edge: true }),
	concreteDark: look('concrete-dark', { grain: { amount: 0.025, cellM: 0.8 }, edge: true })
};

/**
 * R3 polishes R2b: the cobalt ramp now leaves a single front pier at (-8.5, -11.5) and runs
 * diagonally back into the shadow under the orange landing; its stair forks off the right flank.
 */
const R3: PolarVariant = {
	...R2B,
	id: 'm2-r3',
	title: 'ROT · M2 polar fan · R3',
	links: {
		...R2B.links,
		BL: {
			from: ['D1', 13.86, -83.7, 2.3], to: ['K', 3.2, -103, 3.1],
			width: 1.5, wallH: 0.75, floorT: 0.3, pierTs: [0.05], pierM: 0.42
		},
		BS: { branchT: 0.42, sideM: 0.9, turnDeg: 18, pitchDeg: 40, width: 1.2, count: 15 }
	},
	form: { ...R2B.form, f2: 'open', w2Roof: 'clean' },
	looks: SMOOTH_LOOKS
};

// ---------- polar core ----------

function seededUnit(key: string): number {
	let h = 2166136261;
	for (let i = 0; i < key.length; i++) {
		h ^= key.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return ((h >>> 0) / 4294967295) * 2 - 1;
}

function arcHub(polar: PolarSpec, id: HubId, spec: ArcHubSpec): PolarHub {
	const { arc } = polar;
	const a = deg(spec.bearingDeg);
	const r = arc.radiusM + spec.offsetM;
	return {
		id, x: arc.cx + r * Math.sin(a), y: arc.cy + r * Math.cos(a),
		radiusM: spec.radiusM, spin: spec.spin, twistStepDeg: spec.twistStepDeg, jitterDeg: spec.jitterDeg
	};
}

function buildHubs(polar: PolarSpec): Record<HubId, PolarHub> {
	const main = {
		D1: arcHub(polar, 'D1', polar.hubs.D1),
		K: arcHub(polar, 'K', polar.hubs.K),
		K2: arcHub(polar, 'K2', polar.hubs.K2),
		D2: arcHub(polar, 'D2', polar.hubs.D2)
	};
	const sub = polar.subHubs.D3;
	const [x, y] = polarPoint(main[sub.parent], sub.radiusM, sub.azimuthDeg);
	const D3: PolarHub = {
		id: 'D3', x, y, radiusM: sub.hubRadiusM, spin: sub.spin, twistStepDeg: sub.twistStepDeg, jitterDeg: sub.jitterDeg
	};
	return { ...main, D3 };
}

/** World plan point at radius r and azimuth theta (deg, CCW from +X) around a hub. */
function polarPoint(hub: Pick<PolarHub, 'x' | 'y'>, radiusM: number, azimuthDeg: number): Vec2 {
	const a = deg(azimuthDeg);
	return [hub.x + radiusM * Math.cos(a), hub.y + radiusM * Math.sin(a)];
}

/** Deterministic twist per storey (spin × step × level) plus seeded small jitter. */
function storeyTwistDeg(c: Ctx, hub: PolarHub, level: number): number {
	return hub.spin * hub.twistStepDeg * level + hub.jitterDeg * seededUnit(`${c.v.polar.seed}:${hub.id}:${level}`);
}

function dockAxisDeg(azimuthDeg: number, dock: Dock): number {
	return dock === 'radial' ? azimuthDeg : azimuthDeg + 90;
}

/** Long axes are symmetric under a half turn; keep them in [-90°, 90°). */
function normalizeAxis(rad: number): number {
	return ((((rad + Math.PI / 2) % Math.PI) + Math.PI) % Math.PI) - Math.PI / 2;
}

function place(c: Ctx, s: Satellite): Placement {
	const hub = c.hubs[s.hub];
	const [px, py] = polarPoint(hub, s.radiusM, s.azimuthDeg);
	const axis = deg(dockAxisDeg(s.azimuthDeg, s.dock));
	const slide = s.slideM ?? 0;
	return {
		x: px + slide * Math.cos(axis),
		y: py + slide * Math.sin(axis),
		yaw: normalizeAxis(axis + deg(storeyTwistDeg(c, hub, s.storey)))
	};
}

function port(c: Ctx, [hub, radiusM, azimuthDeg, z]: Port): Vec3 {
	const [x, y] = polarPoint(c.hubs[hub], radiusM, azimuthDeg);
	return [x, y, z];
}

function local(p: Placement, u: number, v: number): Vec2 {
	const [dx, dy] = rot2(u, v, p.yaw);
	return [p.x + dx, p.y + dy];
}

const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------- volume helpers ----------

function satBox(b: Builder, p: Placement, len: number, wid: number, z0: number, z1: number, l: Look, u = 0, v = 0) {
	const [x, y] = local(p, u, v);
	return rbox(b, x, y, z0, z1, len, wid, p.yaw, l);
}

/** Box footprint with chamfered corners; cuts follow (-,-), (+,-), (+,+), (-,+). */
function facetBox(b: Builder, p: Placement, len: number, wid: number, cuts: readonly number[], z0: number, z1: number, l: Look) {
	const corners: Vec2[] = [[-len / 2, -wid / 2], [len / 2, -wid / 2], [len / 2, wid / 2], [-len / 2, wid / 2]];
	const poly: Vec2[] = [];
	corners.forEach((c, i) => {
		const cut = cuts[i] ?? 0;
		if (!cut) return void poly.push(c);
		for (const n of [corners[(i + 3) % 4], corners[(i + 1) % 4]]) {
			const d = Math.hypot(n[0] - c[0], n[1] - c[1]);
			poly.push([c[0] + (n[0] - c[0]) * cut / d, c[1] + (n[1] - c[1]) * cut / d]);
		}
	});
	return b.prism(poly.map(([u, v]) => local(p, u, v)), z0, z1, l);
}

function railRing(b: Builder, p: Placement, len: number, wid: number, z: number, r: number, l: Look) {
	const pts = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([su, sv]): Vec3 => [...local(p, su * len / 2, sv * wid / 2), z]);
	pts.forEach((a, i) => b.rod(a, pts[(i + 1) % 4], r, l, 4));
}

function hedgeBox(c: Ctx, b: Builder, x: number, y: number, z: number, w: number, d: number, yaw: number) {
	rbox(b, x, y, z, z + 0.35, w, d, yaw, c.L.concrete);
	rbox(b, x, y, z + 0.35, z + 0.95, w - 0.2, d - 0.2, yaw, c.L.hedge);
}

/** Hedge ring on a drum top: one arc (R1) or sculpted polar segments with alternating heights. */
function drumTop(c: Ctx, b: Builder, hub: PolarHub, zTop: number, rIn: number, rOut: number, fromDeg: number, toDeg: number) {
	const twist = storeyTwistDeg(c, hub, STOREY.mid);
	drum(b, hub.x, hub.y, rIn + 0.05, zTop, zTop + 0.08, c.L.hedgeDark, 32);
	if (c.v.form.hedgeRing === 'arc') {
		annulusArc(b, hub.x, hub.y, rIn, rOut, zTop, zTop + 0.9, deg(fromDeg + twist), deg(toDeg + twist), c.L.hedge, 26);
		return;
	}
	const count = Math.round(Math.abs(toDeg - fromDeg) / 34);
	const step = (toDeg - fromDeg) / count;
	const gap = 2.2;
	for (let i = 0; i < count; i++) {
		const a0 = fromDeg + twist + i * step + gap / 2;
		const a1 = a0 + step - gap;
		const tall = i % 2 === 0;
		annulusArc(b, hub.x, hub.y, rIn, rOut, zTop, zTop + (tall ? 1.05 : 0.8), deg(a0), deg(a1), tall ? c.L.hedgeDark : c.L.hedge, 6);
	}
}

// ---------- D1 · left cluster (CCW fan) ----------

function buildD1(c: Ctx, b: Builder) {
	const hub = c.hubs.D1;
	drum(b, hub.x, hub.y, hub.radiusM, 0, 7.5, c.L.concrete, 44);
	drumTop(c, b, hub, 7.5, 4.2, 5.3, -100, 210);
	buildB1(c, b);
	buildW1(c, b);
	buildW2(c, b);
	buildDeck(c, b);
	buildC1(c, b);
}

function buildB1(c: Ctx, b: Builder) {
	const { z0, z1 } = c.v.form.b1;
	const p = place(c, c.v.sat.B1);
	satBox(b, p, 6.5, 4.5, z0, z1, c.L.concrete);
	for (const u of [-2.5, 2.3]) {
		const [x, y] = local(p, u, -1.5);
		pier(b, x, y, 0, z0, 0.42, c.L.concrete);
	}
	const [hx, hy] = local(p, 0.2, -0.1);
	uHedge(b, hx, hy, 5.4, 3.6, z1, z1 + 0.9, p.yaw, 0.65, 'N', c.L.hedge);
}

function buildW1(c: Ctx, b: Builder) {
	const lift = c.v.form.w1Lift;
	const p = place(c, c.v.sat.W1);
	satBox(b, p, 5.6, 2.6, 2.6 + lift, 6.6 + lift, c.L.timber);
	openFrame(b, p.x, p.y, 0, 2.6 + lift, 8, 4, p.yaw, 1, 3, 1, 0.09, c.L.teal, { xBrace: true });
	openFrame(b, p.x, p.y, 2.6 + lift, 7.6 + lift, 8, 4, p.yaw, 2, 3, 1, 0.09, c.L.teal);
	railRing(b, p, 8, 4, 8.5 + lift, 0.05, c.L.teal);
}

function buildW2(c: Ctx, b: Builder) {
	const { len, z0, z1, pierU, pierV, windowU } = c.v.form.w2;
	const clean = c.v.form.w2Roof === 'clean';
	const p = place(c, c.v.sat.W2);
	const deckTop = z1 + (clean ? 0.14 : 0.18);
	facetBox(b, p, len, 3.5, [0, 1.3, 0, 0], z0, z1, c.L.timber);
	satBox(b, p, len + 0.3, 3.8, z1, deckTop, clean ? c.L.timber : c.L.timberWarm);
	satBox(b, p, 1.3, 0.12, z0 + 0.5, z1 - 0.5, c.L.charcoal, windowU, -1.78);
	for (const u of pierU) {
		for (const v of pierV) {
			const [x, y] = local(p, u, v);
			pier(b, x, y, 0, z0, 0.34, c.L.concrete);
		}
	}
	if (clean) return buildW2BackHedge(c, b, p, deckTop);
	const [hx, hy] = local(p, 1.6, 0.8);
	hedgeBox(c, b, hx, hy, deckTop, 1.7, 1.2, p.yaw);
}

/** R3: low hedge in the back gap toward the drum (+v faces the hub) instead of a centred planter. */
function buildW2BackHedge(c: Ctx, b: Builder, p: Placement, deckTop: number) {
	satBox(b, p, 2.4, 0.55, deckTop, deckTop + 0.2, c.L.timberWarm, -0.9, 1.45);
	satBox(b, p, 2.2, 0.42, deckTop + 0.2, deckTop + 0.72, c.L.hedge, -0.9, 1.45);
}

function buildDeck(c: Ctx, b: Builder) {
	const p = place(c, c.v.sat.DECK);
	satBox(b, p, 3.8, 3.2, 5.7, 5.95, c.L.timberWarm);
	const [x, y] = local(p, 0.5, 0.6);
	hedgeBox(c, b, x, y, 5.95, 1.5, 1.1, p.yaw);
}

function buildC1(c: Ctx, b: Builder) {
	const { hopperTop, top, len, wid, hopperBot, hopperTopSize } = c.v.form.c1;
	const p = place(c, c.v.sat.C1);
	hopper(b, p.x, p.y, 7.5, hopperTop, ...hopperBot, ...hopperTopSize, p.yaw, c.L.metal);
	satBox(b, p, len, wid, hopperTop, top, c.L.white);
	solarRoof(b, p.x, p.y, top, len, wid, p.yaw, c.v.form.solarTilt);
}

// ---------- K / K2 · centre ----------

function buildCentre(c: Ctx, b: Builder) {
	const k = c.hubs.K;
	const { size, top } = c.v.form.core;
	const { len, wid, z0, z1, door } = c.v.form.c2;
	rbox(b, k.x, k.y, 0, top, size, size, deg(storeyTwistDeg(c, k, STOREY.lower)), c.L.concrete);
	const c2 = place(c, c.v.sat.C2);
	satBox(b, c2, len, wid, z0, z1, c.L.white);
	if (door) satBox(b, c2, 1.0, 0.1, z0 + 0.2, z0 + 2.2, c.L.charcoal, 2.2, -2.52);
	solarRoof(b, c2.x, c2.y, z1, len, wid, c2.yaw, c.v.form.solarTilt);
	buildCoreStair(c, b);
	buildRear(c, b);
}

function buildCoreStair(c: Ctx, b: Builder) {
	const { run, rise, width, solid } = c.v.form.stair;
	const p = place(c, c.v.sat.STAIR);
	const yaw = p.yaw + Math.PI;
	const [sx, sy] = rot2(0, -width / 2, yaw);
	rotSteps(b, [p.x + sx, p.y + sy, 0], yaw, run, rise, width, 12, c.L.concreteDark, solid ? { solid: true } : { thickness: 0.22 });
}

function buildRear(c: Ctx, b: Builder) {
	const k2 = c.hubs.K2;
	rbox(b, k2.x, k2.y, 0, 13.8, 2 * k2.radiusM, 2 * k2.radiusM, deg(storeyTwistDeg(c, k2, STOREY.lower)), c.L.concrete);
	const p = place(c, c.v.sat.C3);
	satBox(b, p, 9, 6, 13.6, 13.8, c.L.timberWarm);
	satBox(b, p, 7, 4.5, 13.8, 16.8, c.L.white);
	satBox(b, p, 0.9, 0.1, 13.8, 15.9, c.L.timber, -2.3, -2.28);
	solarRoof(b, p.x, p.y, 16.8, 7, 4.5, p.yaw, c.v.form.solarTilt);
	openFrame(b, p.x, p.y, 13.8, 17.1, 9, 6, p.yaw, 1, 3, 2, 0.08, c.L.teal);
	railRing(b, p, 9, 6, 14.8, 0.04, c.L.teal);
}

// ---------- D2 + D3 · right cluster (CW fan) ----------

function buildD2(c: Ctx, b: Builder) {
	const hub = c.hubs.D2;
	drum(b, hub.x, hub.y, 2.6, 0, 6.5, c.L.concrete, 32);
	drum(b, hub.x, hub.y, hub.radiusM, 6.5, 10.8, c.L.concrete, 40);
	drumTop(c, b, hub, 10.8, 2.95, 3.85, -220, 40);
	buildB3(c, b);
	buildW3(c, b);
	if (c.v.form.f2 === 'r1') buildF2(c, b);
	else if (c.v.form.f2 === 'airy') buildF2Airy(c, b);
	else buildF2Open(c, b);
	buildC4(c, b);
	buildD3(c, b);
}

function buildB3(c: Ctx, b: Builder) {
	const p = place(c, c.v.sat.B3);
	satBox(b, p, 4.5, 4, 4, 9.5, c.L.concrete);
	satBox(b, p, 1.0, 0.12, 5, 8.8, c.L.charcoal, -0.9, -2.04);
	const [px, py] = local(p, 0, -0.4);
	pier(b, px, py, 0, 4, c.v.form.b3PierM, c.L.concrete);
	uHedge(b, p.x, p.y, 3.9, 3.4, 9.5, 10.3, p.yaw, 0.55, 'N', c.L.hedge);
}

function buildW3(c: Ctx, b: Builder) {
	const p = place(c, c.v.sat.W3);
	facetBox(b, p, 5, 3.5, [1.1, 0, 0, 0.6], 4, 9, c.L.timberWarm);
	satBox(b, p, 1.6, 0.1, 4.6, 6.2, c.L.glass, 0.9, -1.78);
}

function buildF2(c: Ctx, b: Builder) {
	const L = c.L;
	const p = place(c, c.v.sat.F2);
	openFrame(b, p.x, p.y, 0, 10, 6, 6, p.yaw, 3, 2, 2, 0.11, L.teal, { deckLook: L.timber });
	for (const z of [4.33, 7.67, 11]) railRing(b, p, 6, 6, z, 0.045, L.teal);
	satBox(b, p, 4.6, 4.2, 0.2, 3.25, L.timber);
	satBox(b, p, 4.6, 4.2, 3.4, 6.6, L.glass);
	satBox(b, p, 4.2, 3.8, 6.7, 9.6, L.timberWarm);
	satBox(b, p, 5.4, 0.7, 3.33, 3.85, L.timber, 0, -2.6);
	satBox(b, p, 5.2, 0.55, 3.85, 4.4, L.hedge, 0, -2.6);
}

/** Open veranda: teal frame with decks, a thin timber back wall, glass bays and a low planter trough. */
function buildF2Airy(c: Ctx, b: Builder) {
	const L = c.L;
	const p = place(c, c.v.sat.F2);
	openFrame(b, p.x, p.y, 0, 10, 6, 6, p.yaw, 3, 2, 2, 0.11, L.teal, { deckLook: L.timber });
	for (const z of [4.33, 7.67, 11]) railRing(b, p, 6, 6, z, 0.045, L.teal);
	satBox(b, p, 5.6, 0.25, 0.2, 6.6, L.timber, 0, 2.7);
	satBox(b, p, 0.25, 2.6, 3.4, 6.6, L.timberWarm, -2.7, 1.3);
	satBox(b, p, 3.4, 2.4, 3.45, 6.55, L.glass, -0.6, 1.2);
	satBox(b, p, 2.2, 1.6, 6.75, 9.5, L.glass, 1.2, 1.6);
	satBox(b, p, 4.6, 0.6, 3.33, 3.65, L.timber, 0.3, -2.55);
	satBox(b, p, 4.4, 0.45, 3.65, 4.0, L.hedge, 0.3, -2.55);
}

/** Light veranda: open teal roof frame, two thin timber decks, glass bays and balustrades, low planter trough. */
function buildF2Open(c: Ctx, b: Builder) {
	const L = c.L;
	const p = place(c, c.v.sat.F2);
	const decks = [3.33, 6.67];
	openFrame(b, p.x, p.y, 0, 10, 6, 6, p.yaw, 3, 2, 2, 0.11, L.teal);
	for (const z of decks) {
		satBox(b, p, 5.8, 5.8, z - 0.14, z, L.timber);
		satBox(b, p, 5.6, 0.06, z, z + 1.0, L.glass, 0, -2.92);
		railRing(b, p, 6, 6, z + 1.0, 0.045, L.teal);
	}
	satBox(b, p, 5.6, 0.2, 0.2, 6.67, L.timber, 0, 2.7);
	satBox(b, p, 0.2, 2.6, 3.33, 6.53, L.timberWarm, -2.7, 1.3);
	satBox(b, p, 3.4, 2.4, 3.33, 6.53, L.glass, -0.6, 1.2);
	satBox(b, p, 2.6, 2.0, 6.67, 9.3, L.glass, 0.9, 1.4);
	satBox(b, p, 2.8, 2.2, 9.3, 9.42, L.timber, 0.9, 1.4);
	satBox(b, p, 4.6, 0.6, 3.33, 3.65, L.timber, 0.3, -2.55);
	satBox(b, p, 4.4, 0.45, 3.65, 4.0, L.hedge, 0.3, -2.55);
}

function buildC4(c: Ctx, b: Builder) {
	const p = place(c, c.v.sat.C4);
	satBox(b, p, 4.5, 4.5, 10.8, 13.8, c.L.white);
	if (c.v.form.c4.openings === 'front') {
		satBox(b, p, 1.0, 0.1, 10.9, 12.9, c.L.charcoal, 0.9, -2.27);
	} else {
		satBox(b, p, 0.1, 0.9, 11.4, 13.0, c.L.glass, 2.27, -0.6);
		satBox(b, p, 0.1, 0.5, 12.2, 12.7, c.L.charcoal, 2.27, 1.1);
	}
	solarRoof(b, p.x, p.y, 13.8, 4.5, 4.5, p.yaw, c.v.form.solarTilt);
}

function buildD3(c: Ctx, b: Builder) {
	const hub = c.hubs.D3;
	drum(b, hub.x, hub.y, hub.radiusM, 0, 7.2, c.L.concrete, 32);
	for (const z of [2.4, 4.8]) drum(b, hub.x, hub.y, hub.radiusM + 0.03, z, z + 0.05, c.L.concreteDark, 32);
	const p = place(c, c.v.sat.P3);
	hedgeBox(c, b, p.x, p.y, 7.2, 1.9, 1.9, p.yaw);
}

// ---------- connectors from polar ports ----------

function buildCirculation(c: Ctx, b: Builder) {
	const bl = c.v.links.BL;
	const [blFrom, blTo] = [port(c, bl.from), port(c, bl.to)];
	uRamp(b, blFrom, blTo, bl.width, bl.wallH, bl.floorT, c.L.cobalt);
	for (const t of bl.pierTs) {
		const [x, y, z] = lerp3(blFrom, blTo, t);
		pier(b, x, y, 0, z - bl.floorT, bl.pierM, c.L.concrete);
	}
	buildBranchStair(c, b, blFrom, blTo);
	const spine = c.v.links.spine;
	if (spine.kind === 'x') buildOrangeX(c, b, spine);
	else buildLandingSpine(c, b, spine);
	for (const tube of [c.v.links.T1, c.v.links.T2]) skyTube(b, port(c, tube.from), port(c, tube.to), tube.r, c.L.charcoal);
}

/** Foot of the branch stair: a polar port, or the ramp's back bearing turned by turnDeg at the given pitch. */
function branchFoot(c: Ctx, from: Vec3, to: Vec3, junction: Vec3): Vec3 {
	const bs = c.v.links.BS;
	if ('foot' in bs) return port(c, bs.foot);
	const back = Math.atan2(from[1] - to[1], from[0] - to[0]) + deg(bs.turnDeg);
	const run = junction[2] / Math.tan(deg(bs.pitchDeg));
	return [junction[0] + run * Math.cos(back), junction[1] + run * Math.sin(back), 0];
}

/** Moves a point sideways by sideM along the ramp's right normal (same convention as uRamp). */
function shiftRight(p: Vec3, from: Vec3, to: Vec3, sideM: number): Vec3 {
	if (!sideM) return p;
	const run = Math.hypot(to[0] - from[0], to[1] - from[1]);
	const [fx, fy] = [(to[0] - from[0]) / run, (to[1] - from[1]) / run];
	return [p[0] + fy * sideM, p[1] - fx * sideM, p[2]];
}

function buildBranchStair(c: Ctx, b: Builder, from: Vec3, to: Vec3) {
	const { branchT, width, count, sideM = 0 } = c.v.links.BS;
	const junction = shiftRight(lerp3(from, to, branchT), from, to, sideM);
	const f = branchFoot(c, from, to, junction);
	const dx = junction[0] - f[0];
	const dy = junction[1] - f[1];
	const yaw = Math.atan2(dy, dx);
	const [sx, sy] = rot2(0, -width / 2, yaw);
	rotSteps(b, [f[0] + sx, f[1] + sy, 0], yaw, Math.hypot(dx, dy), junction[2], width, count, c.L.cobalt, {
		thickness: 0.25, wallH: 0.45
	});
}

function buildOrangeX(c: Ctx, b: Builder, { OA, OB }: XSpine) {
	const a0 = port(c, OA.from);
	const bFrom = port(c, OB.from);
	uRamp(b, a0, port(c, OA.to), OA.width, OA.wallH, OA.floorT, c.L.orange);
	uRamp(b, bFrom, port(c, OB.to), OB.width, OB.wallH, OB.floorT, c.L.orange);
	const [cx, cy] = [(a0[0] + bFrom[0]) / 2, (a0[1] + bFrom[1]) / 2];
	rbox(b, cx, cy, a0[2] - OA.floorT, a0[2], 2.4, 2.6, deg(10), c.L.orange);
	const end = port(c, OB.to);
	pier(b, end[0], end[1], 0, end[2] - OB.floorT, 0.5, c.L.concrete);
}

/** Shared landing (polar satellite LAND) with a front parapet; both chutes leave from its deck. */
function buildLandingSpine(c: Ctx, b: Builder, s: LandingSpine) {
	const land = c.v.sat.LAND;
	if (!land) throw new Error('landing spine needs satellite LAND');
	const p = place(c, land);
	const [len, wid] = s.size;
	const wallT = Math.min(s.floorT, s.width / 4);
	satBox(b, p, len, wid, s.z - s.floorT, s.z, c.L.orange);
	satBox(b, p, len, wallT, s.z, s.z + s.wallH, c.L.orange, 0, -(wid - wallT) / 2);
	const deck = ([u, v]: Vec2): Vec3 => [...local(p, u, v), s.z];
	uRamp(b, deck(s.up.fromUV), port(c, s.up.to), s.width, s.wallH, s.floorT, c.L.orange);
	uRamp(b, deck(s.down.fromUV), port(c, s.down.to), s.width, s.wallH, s.floorT, c.L.orange);
}

// ---------- variants ----------

function buildVariant(v: PolarVariant): LabScene {
	const c: Ctx = { v, hubs: buildHubs(v.polar), L: v.looks };
	const b = new Builder();
	buildD1(c, b);
	buildCentre(c, b);
	buildD2(c, b);
	buildCirculation(c, b);
	return makeScene(v.id, v.title, b);
}

export const m2Variants: Record<string, () => LabScene> = {
	'm2-r1': () => buildVariant(R1),
	'm2-r2a': () => buildVariant(R2A),
	'm2-r2b': () => buildVariant(R2B),
	'm2-r3': () => buildVariant(R3)
};
