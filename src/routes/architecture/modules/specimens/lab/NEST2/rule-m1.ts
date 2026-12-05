import type { Vec2 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { acrylicLook } from './frame';
import { groundFrame, type Anchor } from './ground';
import {
	carveVolume,
	emitWeldedSolid,
	expandBox,
	faceAxis,
	hi,
	insert,
	intersectBox,
	isEmptyBox,
	lo,
	solid,
	subtractBox,
	withAxis,
	type Box3,
	type Face,
	type Solid
} from './insert';
import { coreBounds, type Nest2Core, type PlacedVolume2 } from './nest-core';
import { collarLook, type R2Params, type R2ShellRule } from './r2-params';

const OPEN = 1e3;
const eps = 1e-6;

const horizontalFaces = (faces: readonly Face[]) => faces.filter((f) => f[1] !== 'z');

/** The stepped tiers of the shell interior S_in: one offset box per host (tiers touching the
 * ground have no floor, the tallest tier has no lid), plus the cantilevered upper band of the
 * widest host toward the pierce faces, with a re-entrant notch at the corner between them. */
export function steppedInterior(core: Nest2Core, p: R2Params) {
	const B = coreBounds(core);
	const o = p.shellOffsetM;
	const t = p.wallThicknessM;
	const z0 = lo(B, 2);
	const top = hi(B, 2);
	const H = top - z0;
	const side = (a: number) => hi(B, a) - lo(B, a);
	const area = (b: Box3) => (b[1] - b[0]) * (b[3] - b[2]);
	const main = core.hosts.reduce((m, h) => (area(h.box) > area(m.box) ? h : m));
	const tiers = core.hosts.map(({ box }) => {
		let b = expandBox(box, o);
		if (lo(box, 2) <= z0 + eps) b = withAxis(b, 2, z0 - 1, hi(b, 2));
		if (hi(box, 2) >= top - eps) b = withAxis(b, 2, lo(b, 2), OPEN);
		return b;
	});
	const lowerTops = core.hosts.map(({ box }) => hi(box, 2)).filter((z) => z < hi(main.box, 2) - eps);
	const waist = Math.max(
		z0 + H * p.skirtRatio,
		lowerTops.length ? Math.max(...lowerTops) + o + t : z0 + H * 0.5
	);
	const ov = p.overhangRatio * Math.min(side(0), side(1));
	const faces = horizontalFaces(p.pierceSelection.faces);
	let band = withAxis(expandBox(main.box, o), 2, waist, hi(main.box, 2) + o);
	for (const f of faces) {
		const [a, s] = faceAxis(f);
		band = s > 0 ? withAxis(band, a, lo(band, a), hi(band, a) + ov) : withAxis(band, a, lo(band, a) - ov, hi(band, a));
	}
	let bandPieces: Box3[] = [band];
	if (faces.length >= 2) {
		let notch: Box3 = [-OPEN, OPEN, -OPEN, OPEN, waist - t - 0.01, OPEN];
		for (const f of faces.slice(0, 2)) {
			const [a, s] = faceAxis(f);
			const d = p.reentrantDepthRatio * side(a);
			notch = s > 0 ? withAxis(notch, a, hi(band, a) - d, OPEN) : withAxis(notch, a, -OPEN, lo(band, a) + d);
		}
		bandPieces = subtractBox(band, notch);
	}
	return { B, z0, top, H, o, t, waist, ov, main: main.box, faces, tiers, band, interior: [...tiers, ...bandPieces] };
}

/** Arm M1 rule: the shell is the stepped interior thickened by the wall (no floor on the ground,
 * no lid on the tallest tier, a raised rim tier at the back), cut open by every piercing volume
 * through `insert`, with a collar on each opening. */
export const steppedInsertShell: R2ShellRule = (core, p) => {
	const S = steppedInterior(core, p);
	const { interior, t, z0, o, B } = S;
	const rimLow = S.top + o;
	const rimHigh = rimLow + S.ov;
	const container = (face: Face, point: readonly number[]) => {
		const [ax, s] = faceAxis(face);
		const hits = interior.filter((b) =>
			[0, 1, 2].every((a) => a === ax || (point[a] >= lo(b, a) - eps && point[a] <= hi(b, a) + eps))
		);
		if (!hits.length) return undefined;
		return hits.reduce((best, b) => (s > 0 ? (hi(b, ax) > hi(best, ax) ? b : best) : lo(b, ax) < lo(best, ax) ? b : best));
	};
	const probe = {
		wallAt: (face: Face, point: readonly [number, number, number]) => {
			const b = container(face, point);
			if (!b) return undefined;
			const [ax, s] = faceAxis(face);
			return s > 0 ? Math.min(hi(b, ax), rimLow) : lo(b, ax);
		},
		clampInside: (box: Box3, face: Face) => {
			const [ax] = faceAxis(face);
			const c = [0, 1, 2].map((a) => (lo(box, a) + hi(box, a)) / 2);
			if (ax !== 2) c[2] = lo(box, 2) + 1e-3;
			const b = container(face, c);
			if (!b) return box;
			const g = p.insideGapM;
			const inside = [b[0] + g, b[1] - g, b[2] + g, b[3] - g, b[4] + g, b[5] >= OPEN ? OPEN : b[5] - g] as Box3;
			const out = intersectBox(box, inside);
			return isEmptyBox(out) ? box : out;
		}
	};
	const build = (placed: readonly PlacedVolume2[]): Drawable[] => {
		const outers = interior.map((b) => {
			let e = expandBox(b, t);
			if (lo(e, 2) < z0) e = withAxis(e, 2, z0, hi(e, 2));
			if (hi(b, 2) >= OPEN) e = withAxis(e, 2, lo(e, 2), rimLow);
			return e;
		});
		const tall = interior.filter((b) => hi(b, 2) >= OPEN);
		const centre = [0, 1].map((a) => (lo(B, a) + hi(B, a)) / 2);
		const rims = tall.map((b) => {
			let r = withAxis(expandBox(b, t), 2, rimLow - t, rimHigh);
			for (const f of S.faces) {
				const [a, s] = faceAxis(f);
				r = s > 0 ? withAxis(r, a, lo(r, a), Math.max(lo(r, a), centre[a])) : withAxis(r, a, Math.min(hi(r, a), centre[a]), hi(r, a));
			}
			return r;
		});
		let shell: Solid = carveVolume(solid('m1-shell', acrylicLook, ...outers, ...rims), ...interior);
		const piercing = placed.filter((v) => v.pierce && v.cutBox && v.sIn !== undefined);
		for (const v of piercing) {
			const [ax, s] = faceAxis(v.spec.face);
			const cut = v.cutBox!;
			const lead = s > 0 ? lo(cut, ax) : hi(cut, ax);
			shell = insert(solid(v.spec.id, acrylicLook, cut), shell, Math.max(0, s * (v.sIn! - lead)), v.spec.face, {
				clearanceM: p.cutClearanceM,
				planeM: v.sIn
			}).host;
		}
		const collars = piercing.map((v) => {
			const hole = expandBox(v.cutBox!, p.cutClearanceM);
			const sleeve = expandBox(hole, p.collarM);
			const pieces = shell.boxes
				.map((b) => intersectBox(expandBox(b, p.collarDepthM), sleeve))
				.filter((b) => !isEmptyBox(b));
			return carveVolume(solid(`${v.spec.id}-collar`, collarLook, ...pieces), hole);
		});
		const groundTiers = interior.filter((b) => lo(b, 2) < z0);
		const footprint = groundTiers.flatMap((b): Vec2[] => {
			const e = expandBox(b, t);
			return [
				[e[0], e[2]],
				[e[1], e[2]],
				[e[1], e[3]],
				[e[0], e[3]]
			];
		});
		const strutFaces = S.faces.filter(
			(f) => !placed.some((v) => v.pierce && v.spec.face === f && lo(v.box, 2) <= z0 + eps)
		);
		const struts: Anchor[] = strutFaces.map((f) => edgeAnchor(S.band, f, S.waist - t, 0.25, 0.65, t));
		const legs: Anchor[] = strutFaces.map((f) => {
			const [a, s] = faceAxis(f);
			const opposite = `${s > 0 ? '-' : '+'}${'xyz'[a]}` as Face;
			const ground = groundTiers.reduce((m, b) => (s > 0 ? (lo(b, a) < lo(m, a) ? b : m) : hi(b, a) > hi(m, a) ? b : m));
			return edgeAnchor(ground, opposite, z0 + S.H * p.skirtRatio, 0.3, 0.75, t);
		});
		const groundBoxes = placed.filter((v) => lo(v.box, 2) <= z0 + eps).map((v) => v.box);
		const apron = S.faces.find((f) => placed.some((v) => v.spec.face === f && lo(v.box, 2) <= z0 + eps)) ?? '-y';
		const [aa, as] = faceAxis(apron);
		const apronDir: Vec2 = aa === 0 ? [as, 0] : [0, as];
		return [
			...emitWeldedSolid(shell),
			...collars.flatMap((c) => emitWeldedSolid(c)),
			...groundFrame({
				prefix: 'nest2-m1',
				footprint,
				groundBoxes,
				legs,
				struts,
				z0,
				heightM: S.H,
				t,
				offsetM: o,
				reentrantDepthRatio: p.reentrantDepthRatio,
				apronDir
			})
		];
	};
	return { probe, build };
};

/** A leg or strut anchor on one outer face of a box, between two shares of the face's span. */
function edgeAnchor(b: Box3, face: Face, z: number, from: number, to: number, t: number): Anchor {
	const [a, s] = faceAxis(face);
	const other = a === 0 ? 1 : 0;
	const plane = s > 0 ? hi(b, a) + t : lo(b, a) - t;
	const span = (k: number) => lo(b, other) + (hi(b, other) - lo(b, other)) * k;
	const pt = (k: number): Vec2 => (a === 0 ? [plane, span(k)] : [span(k), plane]);
	const n: Vec2 = a === 0 ? [s, 0] : [0, s];
	const [p0, p1] = s > 0 === (a === 0) ? [pt(from), pt(to)] : [pt(to), pt(from)];
	return { a: p0, b: p1, z, n };
}
