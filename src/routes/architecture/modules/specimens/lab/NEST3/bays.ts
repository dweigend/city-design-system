import type { VolumeRole, VolumeSpec } from '../NEST2/config';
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
import type { PlacedVolume } from './nest-core';
import type { Wall } from './rule-m3';

/** Placement constants of the bay rule. The opening margin is the checker's edge margin plus
 * cut clearance and collar plus a safety; the bay gap is the opening gap plus two collars. */
export const bayRule = {
	/** Section edge to wall edge (corner, ground, rim): 0.30 + 0.03 + 0.09 + 0.05. */
	openingMarginM: 0.47,
	/** Clear gap between two volume boxes: 0.35 + 2 · (0.03 + 0.09) + 0.16. */
	volumeGapM: 0.75,
	/** Keeps a volume off its host's vertical edges, so neighbours never meet inside it. */
	hostEdgeMarginM: 0.6,
	/** Keeps side volumes below the host top. */
	hostTopMarginM: 0.35,
	/** Clearance above a host that a volume passes over. */
	passOverM: 0.45,
	/** Clearance to any other wall slab. */
	wallClearM: 0.2,
	/** Stops a volume this far before a wall it would re-enter. */
	reentryClearM: 0.6,
	minSectionM: 0.9,
	minProtrusionM: 0.75,
	insertDepthM: 0.35
} as const;

export type Host = Readonly<{ id: string; box: Box3; color: Token }>;

/** A facade zone: the part of a host face whose rays all reach one wall, shrunk by the opening
 * margins of that wall and clear of hosts standing in front of it. */
export type Zone = Readonly<{
	host: Host;
	face: Face;
	wall: Wall;
	/** Host face plane and inner wall plane along the face axis. */
	plane: number;
	wallAt: number;
	u: readonly [number, number];
	z: readonly [number, number];
}>;

const sideFaces: readonly Face[] = ['-y', '+x', '-x', '+y'];
/** The plan axis and sign of a side face. */
const sideAxis = (face: Face) => faceAxis(face) as [0 | 1, 1 | -1];
const overlaps = (a0: number, a1: number, b0: number, b1: number) =>
	Math.min(a1, b1) - Math.max(a0, b0) > 1e-6;

/** Walls parallel to a face that lie ahead of it, with their plane and u-range. */
function wallsAhead(walls: readonly Wall[], face: Face, plane: number) {
	const [ax, s] = sideAxis(face);
	const ua = 1 - ax;
	return walls.flatMap((wall) => {
		if (Math.abs(wall.n[ax] - s) > 1e-6) return [];
		const at = wall.a[ax];
		if (s * (at - plane) <= 1e-6) return [];
		const u0 = Math.min(wall.a[ua], wall.b[ua]);
		const u1 = Math.max(wall.a[ua], wall.b[ua]);
		return [{ wall, at, u0, u1 }];
	});
}

/** Regelblatt step 3a: the facade zones of every side face of the given hosts. */
export function facadeZones(
	hosts: readonly Host[],
	walls: readonly Wall[],
	z0: number,
	sourceIds: readonly string[]
): Zone[] {
	const R = bayRule;
	const zones: Zone[] = [];
	for (const host of hosts.filter(({ id }) => sourceIds.includes(id))) {
		for (const face of sideFaces) {
			const [ax, s] = sideAxis(face);
			const ua = 1 - ax;
			const plane = s > 0 ? hi(host.box, ax) : lo(host.box, ax);
			const hu0 = lo(host.box, ua) + R.hostEdgeMarginM;
			const hu1 = hi(host.box, ua) - R.hostEdgeMarginM;
			if (hu1 - hu0 < R.minSectionM) continue;
			const ahead = wallsAhead(walls, face, plane);
			const cuts = [
				hu0,
				hu1,
				...ahead.flatMap(({ u0, u1 }) => [u0, u1]).filter((u) => u > hu0 && u < hu1)
			].sort((a, b) => a - b);
			for (let i = 0; i + 1 < cuts.length; i++) {
				const [p, q] = [cuts[i], cuts[i + 1]];
				const m = (p + q) / 2;
				const hit = ahead
					.filter(({ u0, u1 }) => m > u0 && m < u1)
					.reduce<(typeof ahead)[number] | undefined>(
						(best, w) => (!best || s * (w.at - best.at) < 0 ? w : best),
						undefined
					);
				if (!hit) continue;
				const u: [number, number] = [
					Math.max(p, hit.u0 + R.openingMarginM),
					Math.min(q, hit.u1 - R.openingMarginM)
				];
				let zLow = Math.max(z0, lo(host.box, 2)) + R.openingMarginM;
				const zHigh = Math.min(hi(host.box, 2) - R.hostTopMarginM, hit.wall.rim - R.openingMarginM);
				// Hosts standing between the face and the wall push the zone above their roofs.
				const [c0, c1] = [Math.min(plane, hit.at), Math.max(plane, hit.at)];
				for (const other of hosts) {
					if (other === host) continue;
					const b = other.box;
					if (overlaps(lo(b, ax), hi(b, ax), c0, c1) && overlaps(lo(b, ua), hi(b, ua), u[0], u[1]))
						zLow = Math.max(zLow, hi(b, 2) + R.passOverM);
				}
				if (u[1] - u[0] < R.minSectionM || zHigh - zLow < R.minSectionM) continue;
				zones.push({ host, face, wall: hit.wall, plane, wallAt: hit.at, u, z: [zLow, zHigh] });
			}
		}
	}
	return zones;
}

/** Axis-aligned slab of a wall in plan and height: inner face to outer face, end to end. */
function wallSlab(wall: Wall, t: number, z0: number, clear: number): Box3 {
	const xs = [wall.a[0], wall.b[0], wall.a[0] + wall.n[0] * t];
	const ys = [wall.a[1], wall.b[1], wall.a[1] + wall.n[1] * t];
	return [
		Math.min(...xs) - clear,
		Math.max(...xs) + clear,
		Math.min(...ys) - clear,
		Math.max(...ys) + clear,
		z0,
		wall.rim
	];
}

const meets = (a: Box3, b: Box3) => !isEmptyBox(intersectBox(a, b));

export type PlaceContext = Readonly<{
	hosts: readonly Host[];
	walls: readonly Wall[];
	z0: number;
	t: number;
}>;

/** A volume box is clear when it misses every other wall slab, every other host and every
 * obstacle by the volume gap. */
export function clearOf(
	ctx: PlaceContext,
	zone: Zone,
	box: Box3,
	obstacles: readonly Box3[]
): boolean {
	const R = bayRule;
	if (
		ctx.walls.some((w) => w !== zone.wall && meets(box, wallSlab(w, ctx.t, ctx.z0, R.wallClearM)))
	)
		return false;
	if (ctx.hosts.some((h) => h !== zone.host && meets(box, expandBox(h.box, 0.1)))) return false;
	const gap = R.volumeGapM / 2;
	return !obstacles.some((other) => meets(expandBox(box, gap), expandBox(other, gap)));
}

/** Regelblatt step 3b: a piercing volume through a zone's wall. Its section (u, z) sits in
 * the zone; it reaches `insertDepthM` into its host and `protrusionM` beyond the outer wall,
 * shortened before any wall it would re-enter. Returns undefined when a rule is broken. */
export function pierceThrough(
	ctx: PlaceContext,
	zone: Zone,
	section: Readonly<{ u: readonly [number, number]; z: readonly [number, number] }>,
	protrusionM: number,
	minProtrusionM: number,
	obstacles: readonly Box3[],
	spec: Readonly<{
		id: string;
		role: VolumeRole;
		kind: VolumeSpec['kind'];
		color: Token;
		inner?: Token;
	}>
): PlacedVolume | undefined {
	const R = bayRule;
	const [ax, s] = sideAxis(zone.face);
	const ua = 1 - ax;
	const [u0, u1] = section.u;
	const [v0, v1] = section.z;
	if (u0 < zone.u[0] - 1e-6 || u1 > zone.u[1] + 1e-6) return undefined;
	if (v0 < zone.z[0] - 1e-6 || v1 > zone.z[1] + 1e-6) return undefined;
	const outerWall = zone.wallAt + s * ctx.t;
	// Re-entry: the nearest wall beyond the outer face that the section would run into.
	let reach = protrusionM;
	for (const wall of ctx.walls) {
		if (wall === zone.wall || Math.abs(Math.abs(wall.n[ax]) - 1) > 1e-6) continue;
		const at = wall.a[ax];
		const w0 = Math.min(wall.a[ua], wall.b[ua]);
		const w1 = Math.max(wall.a[ua], wall.b[ua]);
		if (s * (at - outerWall) <= 0) continue;
		if (!overlaps(w0, w1, u0 - R.wallClearM, u1 + R.wallClearM) || v0 > wall.rim) continue;
		reach = Math.min(reach, s * (at - outerWall) - ctx.t - R.reentryClearM);
	}
	if (reach < minProtrusionM) return undefined;
	const inner = zone.plane - s * R.insertDepthM;
	const outer = outerWall + s * reach;
	const box: Box3 = (() => {
		const b = [0, 0, 0, 0, v0, v1];
		b[2 * ax] = Math.min(inner, outer);
		b[2 * ax + 1] = Math.max(inner, outer);
		b[2 * ua] = u0;
		b[2 * ua + 1] = u1;
		return b as unknown as Box3;
	})();
	if (!clearOf(ctx, zone, box, obstacles)) return undefined;
	const section3: Box3 = (() => {
		const b = [...box];
		b[2 * ax] = 0;
		b[2 * ax + 1] = 0;
		return b as unknown as Box3;
	})();
	return {
		spec: {
			id: spec.id,
			host: zone.host.id,
			face: zone.face,
			role: spec.role,
			section: section3,
			headM: s * (outer - zone.plane),
			depthM: R.insertDepthM,
			kind: spec.kind,
			color: spec.color,
			...(spec.inner && { inner: spec.inner })
		},
		box,
		pierce: true,
		sIn: zone.wallAt,
		cutBox: box
	};
}

/** Regelblatt step 3c: the bay grid of a zone. Columns follow a seeded bay width, rows split
 * tall zones only when both rows still hold `minCellM`; every cell keeps `volumeGapM` to its neighbours. */
export function bayCells(
	zone: Zone,
	bayWidthM: number,
	rows: 1 | 2,
	minCellM: number = bayRule.minSectionM
): { u: [number, number]; z: [number, number] }[] {
	const R = bayRule;
	const width = zone.u[1] - zone.u[0];
	const height = zone.z[1] - zone.z[0];
	const cols = Math.max(1, Math.round(width / bayWidthM));
	const rowCount = rows === 2 && height >= 2 * minCellM + R.volumeGapM ? 2 : 1;
	const cw = (width - (cols - 1) * R.volumeGapM) / cols;
	const ch = (height - (rowCount - 1) * R.volumeGapM) / rowCount;
	if (cw < minCellM || ch < minCellM) return [];
	const cells: { u: [number, number]; z: [number, number] }[] = [];
	for (let r = 0; r < rowCount; r++)
		for (let c = 0; c < cols; c++) {
			const u0 = zone.u[0] + c * (cw + R.volumeGapM);
			const z0 = zone.z[0] + r * (ch + R.volumeGapM);
			cells.push({ u: [u0, u0 + cw], z: [z0, z0 + ch] });
		}
	return cells;
}

export { sideFaces };
