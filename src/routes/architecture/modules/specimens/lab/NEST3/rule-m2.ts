import type { Vec2, Vec3 } from '../../../../../../lib/core/geometry';
import {
	groundFrame,
	insidePolygon,
	offsetConvex,
	rightNormal,
	type Anchor
} from '../NEST2/ground';
import { faceAxis, hi, lo, type Box3, type Face } from '../NEST2/insert';
import { coreBounds, type PlacedVolume, type Nest3Core } from './nest-core';
import { piercedPlate, type Plate } from './planar';
import type { R2Params } from '../NEST2/r2-params';

const eps = 1e-6;
const faceNormal = (f: Face): Vec2 => {
	const [a, s] = faceAxis(f);
	return a === 0 ? [s, 0] : [0, s];
};
const dot2 = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
const lerp2 = (a: Vec2, b: Vec2, k: number): Vec2 => [
	a[0] + (b[0] - a[0]) * k,
	a[1] + (b[1] - a[1]) * k
];

/** The facet hull: `facetCount` support lines turned by `shellYawRad`, each pushed `h(dir)`
 * out from the origin; consecutive lines meet in the polygon's vertices (counterclockwise). */
function facetHull(n: number, yaw: number, h: (d: Vec2) => number): { poly: Vec2[]; dirs: Vec2[] } {
	const dirs = Array.from({ length: n }, (_, k): Vec2 => {
		const a = yaw - Math.PI / 2 + (2 * Math.PI * k) / n;
		return [Math.cos(a), Math.sin(a)];
	});
	const hs = dirs.map(h);
	const poly = dirs.map((d0, k) => {
		const d1 = dirs[(k + 1) % n];
		const [h0, h1] = [hs[k], hs[(k + 1) % n]];
		const det = d0[0] * d1[1] - d0[1] * d1[0];
		return [(h0 * d1[1] - h1 * d0[1]) / det, (d0[0] * h1 - d1[0] * h0) / det] as Vec2;
	});
	return { poly, dirs };
}

/** First exit of a ray from inside a polygon. */
function rayExit(poly: readonly Vec2[], from: Vec2, d: Vec2): Vec2 | undefined {
	let best = Infinity;
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i];
		const b = poly[(i + 1) % poly.length];
		const e: Vec2 = [b[0] - a[0], b[1] - a[1]];
		const den = d[0] * e[1] - d[1] * e[0];
		if (Math.abs(den) < eps) continue;
		const w: Vec2 = [a[0] - from[0], a[1] - from[1]];
		const t = (w[0] * e[1] - w[1] * e[0]) / den;
		const u = (w[0] * d[1] - w[1] * d[0]) / den;
		if (t > eps && u >= -eps && u <= 1 + eps) best = Math.min(best, t);
	}
	return best < Infinity ? [from[0] + d[0] * best, from[1] + d[1] * best] : undefined;
}

/** Arm M2 rule (topology wildcard): a faceted, yawed shell. A tight lower facet hull around the
 * low hosts rises to the waist; canted plates fold out to an upper facet hull pushed out toward
 * the pierce faces by the overhang; its vertex nearest the pierce direction is folded in to a
 * re-entrant notch. Every plate is an `insert` host: each piercing box cuts its exact section. */
export const facetedInsertShell = (core: Nest3Core, p: R2Params) => {
	const B = coreBounds(core);
	const o = p.shellOffsetM;
	const t = p.wallThicknessM;
	const z0 = lo(B, 2);
	const top = hi(B, 2);
	const H = top - z0;
	const ov = p.overhangRatio * Math.min(hi(B, 0) - lo(B, 0), hi(B, 1) - lo(B, 1));
	const area = (b: Box3) => (b[1] - b[0]) * (b[3] - b[2]);
	const main = core.hosts.reduce((m, h) => (area(h.box) > area(m.box) ? h : m)).box;
	const lowerTops = core.hosts.map(({ box }) => hi(box, 2)).filter((z) => z < hi(main, 2) - eps);
	const waist = Math.max(
		z0 + H * p.skirtRatio,
		lowerTops.length ? Math.max(...lowerTops) + o + t : z0 + H * 0.5
	);
	const tt = waist + ov;
	const rimLow = top + o;
	const faces = p.pierceSelection.faces.filter((f) => f[1] !== 'z');
	const pierceDir = faces.reduce<Vec2>(
		(s, f) => [s[0] + faceNormal(f)[0], s[1] + faceNormal(f)[1]],
		[0, 0]
	);
	const pierceLen = Math.hypot(...pierceDir) || 1;
	const pd: Vec2 = [pierceDir[0] / pierceLen, pierceDir[1] / pierceLen];
	const corners = (hosts: typeof core.hosts) =>
		hosts.flatMap(({ box }): Vec2[] => [
			[box[0], box[2]],
			[box[1], box[2]],
			[box[1], box[3]],
			[box[0], box[3]]
		]);
	const lowPts = corners(core.hosts.filter(({ box }) => lo(box, 2) < waist));
	const upPts = corners(core.hosts.filter(({ box }) => hi(box, 2) > waist));
	const support = (pts: Vec2[]) => (d: Vec2) => Math.max(...pts.map((q) => dot2(q, d))) + o;
	const lower = facetHull(p.facetCount, p.shellYawRad, support(lowPts)).poly;
	const upperCore = facetHull(p.facetCount, p.shellYawRad, support(upPts)).poly;
	const push = (d: Vec2) =>
		support(upPts)(d) + ov * Math.max(0, ...faces.map((f) => dot2(d, faceNormal(f))));
	const upper = facetHull(p.facetCount, p.shellYawRad, push).poly;

	// Re-entrant notch at the upper vertex nearest the pierce direction.
	const centre: Vec2 = [(lo(B, 0) + hi(B, 0)) / 2, (lo(B, 1) + hi(B, 1)) / 2];
	const vi = upper.reduce(
		(best, v, i) =>
			dot2([v[0] - centre[0], v[1] - centre[1]], pd) >
			dot2([upper[best][0] - centre[0], upper[best][1] - centre[1]], pd)
				? i
				: best,
		0
	);
	const V = upper[vi];
	const prev = upper[(vi + upper.length - 1) % upper.length];
	const next = upper[(vi + 1) % upper.length];
	const toC: Vec2 = [centre[0] - V[0], centre[1] - V[1]];
	const dist = Math.hypot(...toC);
	let depth = p.reentrantDepthRatio * dist;
	let N = lerp2(V, centre, depth / dist);
	while (depth > 0.05 && insidePolygon(N, offsetConvex(upperCore, t))) {
		depth /= 2;
		N = lerp2(V, centre, depth / dist);
	}
	const P1 = lerp2(V, prev, p.reentrantDepthRatio);
	const P2 = lerp2(V, next, p.reentrantDepthRatio);
	const notched = [...upper.slice(0, vi), P1, N, P2, ...upper.slice(vi + 1)];

	const polyAt = (z: number): Vec2[] => {
		if (z < waist) return lower;
		if (z >= tt) return notched;
		const k = (z - waist) / (tt - waist);
		return lower.map((q, i) => lerp2(q, upper[i], k));
	};
	const rimOf = (a: Vec2, b: Vec2) =>
		rimLow + (!p.lidded && dot2(rightNormal(a, b), pd) < -0.2 ? ov : 0);

	const probe = {
		wallAt: (face: Face, point: readonly [number, number, number]) => {
			const [ax] = faceAxis(face);
			if (ax === 2) return rimLow;
			const hit = rayExit(polyAt(point[2]), [point[0], point[1]], faceNormal(face));
			return hit ? hit[ax] : undefined;
		},
		clampInside: (box: Box3, face: Face) => {
			const [ax, s] = faceAxis(face);
			const g = p.insideGapM;
			if (ax === 2) {
				const poly = polyAt(Math.max(lo(box, 2), tt));
				const c: Vec2 = [(box[0] + box[1]) / 2, (box[2] + box[3]) / 2];
				let k = 1;
				const scaled = (q: number) => [
					c[0] + (box[0] - c[0]) * q,
					c[0] + (box[1] - c[0]) * q,
					c[1] + (box[2] - c[1]) * q,
					c[1] + (box[3] - c[1]) * q
				];
				const ok = (r: number[]) =>
					[
						[r[0], r[2]],
						[r[1], r[2]],
						[r[1], r[3]],
						[r[0], r[3]]
					].every((q) => insidePolygon(q as Vec2, offsetConvex(poly, -g)));
				while (k > 0.3 && !ok(scaled(k))) k -= 0.03;
				const r = scaled(k);
				return [r[0], r[1], r[2], r[3], box[4], box[5]] as Box3;
			}
			const other = ax === 0 ? 1 : 0;
			let limit = s > 0 ? Infinity : -Infinity;
			for (const u of [
				lo(box, other) + 0.02,
				(lo(box, other) + hi(box, other)) / 2,
				hi(box, other) - 0.02
			])
				for (const z of [lo(box, 2) + 0.02, hi(box, 2) - 0.02]) {
					const base = s > 0 ? lo(box, ax) + 0.01 : hi(box, ax) - 0.01;
					const from: Vec2 = ax === 0 ? [base, u] : [u, base];
					const hit = rayExit(polyAt(z), from, faceNormal(face));
					if (hit) limit = s > 0 ? Math.min(limit, hit[ax] - g) : Math.max(limit, hit[ax] + g);
				}
			if (!Number.isFinite(limit)) return box;
			return s > 0
				? ([
						...box.slice(0, 2 * ax),
						lo(box, ax),
						Math.min(hi(box, ax), limit),
						...box.slice(2 * ax + 2)
					] as unknown as Box3)
				: ([
						...box.slice(0, 2 * ax),
						Math.max(lo(box, ax), limit),
						hi(box, ax),
						...box.slice(2 * ax + 2)
					] as unknown as Box3);
		}
	};

	const build = (placed: readonly PlacedVolume[]) => {
		const at = (q: Vec2, z: number): Vec3 => [q[0], q[1], z];
		const n2 = (a: Vec2, b: Vec2): Vec3 => [...rightNormal(a, b), 0];
		const plates: Plate[] = [];
		lower.forEach((a, i) => {
			const b = lower[(i + 1) % lower.length];
			plates.push({
				id: `m2-low-${i}`,
				outline: [at(a, z0), at(b, z0), at(b, waist), at(a, waist)],
				normal: n2(a, b)
			});
			const ua = upper[i];
			const ub = upper[(i + 1) % upper.length];
			const loop = [at(a, waist), at(b, waist), at(ub, tt), at(ua, tt)];
			const e1 = [loop[1][0] - loop[0][0], loop[1][1] - loop[0][1], loop[1][2] - loop[0][2]];
			const e2 = [loop[3][0] - loop[0][0], loop[3][1] - loop[0][1], loop[3][2] - loop[0][2]];
			let nrm: Vec3 = [
				e1[1] * e2[2] - e1[2] * e2[1],
				e1[2] * e2[0] - e1[0] * e2[2],
				e1[0] * e2[1] - e1[1] * e2[0]
			];
			const out = n2(a, b);
			if (nrm[0] * out[0] + nrm[1] * out[1] < 0) nrm = [-nrm[0], -nrm[1], -nrm[2]];
			plates.push({ id: `m2-cant-${i}`, outline: loop, normal: nrm });
		});
		notched.forEach((a, i) => {
			const b = notched[(i + 1) % notched.length];
			const rim = rimOf(a, b);
			plates.push({
				id: `m2-up-${i}`,
				outline: [at(a, tt), at(b, tt), at(b, rim), at(a, rim)],
				normal: n2(a, b)
			});
		});
		if (p.lidded)
			plates.push({ id: 'm2-lid', outline: notched.map((q) => at(q, rimLow)), normal: [0, 0, 1] });
		plates.push({
			id: 'm2-ledge',
			outline: [at(P1, tt), at(V, tt), at(P2, tt), at(N, tt)],
			normal: [0, 0, -1]
		});
		const guests = placed.flatMap((v) =>
			v.pierce && v.cutBox ? [{ id: v.spec.id, box: v.cutBox }] : []
		);
		const panels = plates.map((plate) =>
			piercedPlate(plate, guests, {
				t,
				clearanceM: p.cutClearanceM,
				collarM: p.collarM,
				collarDepthM: p.collarDepthM
			})
		);
		const edgeToward = (poly: Vec2[], d: Vec2) =>
			poly.reduce((best, a, i) => {
				const b = poly[(i + 1) % poly.length];
				const bb = poly[(best + 1) % poly.length];
				return dot2(rightNormal(a, b), d) > dot2(rightNormal(poly[best], bb), d) ? i : best;
			}, 0);
		const anchorOn = (poly: Vec2[], d: Vec2, z: number, from: number, to: number): Anchor => {
			const i = edgeToward(poly, d);
			const a = poly[i];
			const b = poly[(i + 1) % poly.length];
			const n = rightNormal(a, b);
			const shift = (q: Vec2): Vec2 => [q[0] + n[0] * t, q[1] + n[1] * t];
			return { a: shift(lerp2(a, b, from)), b: shift(lerp2(a, b, to)), z, n };
		};
		const strutFaces = faces.filter(
			(f) => !placed.some((v) => v.pierce && v.spec.face === f && lo(v.box, 2) <= z0 + eps)
		);
		const struts = strutFaces.map((f) => anchorOn(upper, faceNormal(f), tt, 0.3, 0.7));
		const legs = strutFaces.map((f) => {
			const d = faceNormal(f);
			return anchorOn(lower, [-d[0], -d[1]], z0 + H * p.skirtRatio, 0.25, 0.75);
		});
		const apron =
			faces.find((f) => placed.some((v) => v.spec.face === f && lo(v.box, 2) <= z0 + eps)) ?? '-y';
		const frame = groundFrame({
			prefix: 'nest3-m2',
			footprint: offsetConvex(lower, t),
			groundBoxes: placed.filter((v) => lo(v.box, 2) <= z0 + eps).map((v) => v.box),
			legs,
			struts,
			z0,
			heightM: H,
			t,
			offsetM: o,
			reentrantDepthRatio: p.reentrantDepthRatio,
			apronDir: faceNormal(apron)
		});
		const junctions = [...legs, ...struts].map(({ a, b, z }): [Vec3, Vec3] => [at(a, z), at(b, z)]);
		const supports = frame.filter(({ id }) => !id.includes('-bollard-'));
		return {
			panels,
			polygon: notched,
			junctions,
			frame,
			supports,
			drawables: [...panels.flatMap((panel) => panel.drawables), ...frame]
		};
	};
	return { probe, build };
};
