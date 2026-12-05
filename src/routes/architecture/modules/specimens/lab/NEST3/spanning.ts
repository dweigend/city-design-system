import type { Drawable } from '../../../../../../lib/scene/surface';
import { detail } from '../NEST2/config';
import { looks } from '../NEST2/house';
import { emitWeldedSolid, hi, lo, solid, type Box3, type Token } from '../NEST2/insert';
import { bayRule, clearOf, pierceThrough, type Host, type PlaceContext, type Zone } from './bays';
import type { PlacedVolume } from './nest-core';
import type { Rng } from './random';

/** Spanning-element rule: every house gets one major element that crosses its shell — a
 * piercing bridge, a grounded chute through a framed opening, or a canopy over the rim that
 * bears on grounded props at both ends. */
export const spanningRule = {
	/** Typology weights: bridge, chute, canopy (a canopy needs the upper block). */
	types: ['bridge', 'chute', 'chute', 'canopy'] as const,
	/** The spanning share of the core edge the checker reads, plus a safety. */
	overhangRatio: 0.22,
	safetyM: 0.25,
	bridgeReachRatio: [0.26, 0.42],
	bridgeWidthRatio: [0.55, 0.95],
	bridgeThicknessM: [0.6, 1.1],
	chuteWidthM: [1.1, 1.8],
	/** Floor height where the chute leaves its host, as a share of the core height. */
	chuteTopRatio: [0.3, 0.55],
	/** Horizontal run per metre of fall. */
	chuteRunRatio: [1.1, 1.6],
	/** Cut reach below the floor and above the side cheeks at the wall. */
	chuteCutBelowM: 0.3,
	chuteCutAboveM: 0.2,
	chuteCutSideM: 0.15,
	/** Canopy overhang past the outer wall: it must hold the prop plus the wall clearance. */
	canopyOverhangM: [0.95, 1.5],
	/** Canopy width across its span as a share of the upper block, capped by the shell. */
	canopyWidthRatio: [0.9, 1.3],
	canopyThicknessM: [0.3, 0.45],
	canopyClearM: 0.2,
	propThicknessM: 0.3,
	propWidthRatio: 0.55,
	propInsetM: 0.15,
	roofInsertM: 0.1
} as const;

const S = spanningRule;

export const innerOf: Partial<Record<Token, Token>> = {
	'--nest-cobalt': '--nest-cobalt-deep',
	'--nest-sage': '--nest-sage-deep',
	'--nest-forest': '--nest-sage-deep'
};

export const minSpanReach = (coreEdge: number) => S.overhangRatio * coreEdge + S.safetyM;

const mainZones = (zones: readonly Zone[], face: Zone['face']) =>
	zones
		.filter((z) => z.host.id === 'main' && z.face === face)
		.sort((a, b) => b.u[1] - b.u[0] - (a.u[1] - a.u[0]));

/** Bridge: a long piercing deck on a main face that cantilevers at least the spanning share of
 * the core edge beyond the outer wall. */
export function placeBridge(
	g: Rng,
	ctx: PlaceContext,
	zones: readonly Zone[],
	coreEdge: number,
	obstacles: readonly Box3[],
	color: Token
): PlacedVolume | undefined {
	const minReach = minSpanReach(coreEdge);
	const order = [...g.shuffle(['-y', '+x'] as const), ...g.shuffle(['-x', '+y'] as const)];
	for (const face of order) {
		for (const zone of mainZones(zones, face)) {
			const zw = zone.u[1] - zone.u[0];
			const zh = zone.z[1] - zone.z[0];
			const w = Math.max(Math.min(zw, 1.6), zw * g.range(S.bridgeWidthRatio));
			const u0 = zone.u[0] + (zw - w) * g.next();
			const th = Math.min(zh, g.range(S.bridgeThicknessM));
			const v1 = zone.z[1] - (zh - th) * g.range([0, 0.4]);
			const hollow = face === '-y' && g.next() < 0.5;
			const placed = pierceThrough(
				ctx,
				zone,
				{ u: [u0, u0 + w], z: [v1 - th, v1] },
				Math.max(minReach, g.range(S.bridgeReachRatio) * coreEdge),
				minReach,
				obstacles,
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

/** Chute: a sloped ramp leaving the main front at floor height, crossing the front wall in a
 * framed opening clear of ground and rim, and landing on the ground at least the spanning
 * reach in front of the outer wall. */
export function placeChute(
	g: Rng,
	ctx: PlaceContext,
	zones: readonly Zone[],
	heightM: number,
	coreEdge: number,
	obstacles: readonly Box3[],
	color: Token
): PlacedVolume | undefined {
	const side = detail.chuteSideHeightM;
	for (const zone of mainZones(zones, '-y')) {
		const zw = zone.u[1] - zone.u[0] - 2 * S.chuteCutSideM;
		const w = Math.min(zw, g.range(S.chuteWidthM));
		if (w < bayRule.minSectionM) continue;
		const u0 = zone.u[0] + S.chuteCutSideM + (zw - w) * g.next();
		const yTop = zone.plane + bayRule.insertDepthM;
		const inner = zone.wallAt;
		const outer = zone.wallAt - ctx.t;
		const topZ = Math.min(heightM * g.range(S.chuteTopRatio), zone.z[1] - side - S.chuteCutAboveM);
		// The foot lands at least the spanning share of the core edge beyond the outer wall.
		const run = Math.max(topZ * g.range(S.chuteRunRatio), yTop - outer + minSpanReach(coreEdge));
		const yFoot = yTop - run;
		const floorAt = (y: number) => (topZ * (y - yFoot)) / run;
		const cutLow = floorAt(outer - S.chuteCutSideM) - S.chuteCutBelowM;
		const cutHigh = floorAt(inner + S.chuteCutSideM) + side + S.chuteCutAboveM;
		if (yFoot > outer - bayRule.minProtrusionM || cutLow < zone.z[0] || cutHigh > zone.z[1])
			continue;
		const box: Box3 = [u0, u0 + w, yFoot, yTop, 0, topZ + side + 0.05];
		const reach: Box3 = [box[0] - 0.1, box[1] + 0.1, box[2], box[3], box[4], box[5]];
		if (!clearOf(ctx, zone, reach, obstacles)) continue;
		return {
			spec: {
				id: 'chute',
				host: zone.host.id,
				face: '-y',
				role: 'chute',
				section: [box[0], box[1], 0, 0, box[4], box[5]],
				headM: zone.plane - yFoot,
				depthM: bayRule.insertDepthM,
				kind: 'chute',
				color
			},
			box,
			pierce: true,
			sIn: zone.wallAt,
			cutBox: [
				u0 - S.chuteCutSideM,
				u0 + w + S.chuteCutSideM,
				outer - 0.3,
				inner + 0.3,
				cutLow,
				cutHigh
			]
		};
	}
	return undefined;
}

/** Canopy: a roof deck on the upper block that crosses the whole shell above the rim along one
 * axis. Its overhang bears on a grounded prop at each end, outside the walls. */
export function placeCanopy(
	g: Rng,
	upper: Host,
	polygonBox: Box3,
	t: number,
	color: Token
): { volume: PlacedVolume; props: Drawable[]; propBoxes: Box3[] } {
	const ax = g.pick([0, 1] as const);
	const ua = 1 - ax;
	const over = g.range(S.canopyOverhangM);
	const along: [number, number] = [lo(polygonBox, ax) - t - over, hi(polygonBox, ax) + t + over];
	const centre = (lo(upper.box, ua) + hi(upper.box, ua)) / 2;
	const shellHalf = (hi(polygonBox, ua) - lo(polygonBox, ua)) / 2 + t;
	const half = Math.min(
		shellHalf,
		((hi(upper.box, ua) - lo(upper.box, ua)) * g.range(S.canopyWidthRatio)) / 2
	);
	const top = hi(upper.box, 2);
	const z0 = top - S.roofInsertM;
	const th = g.range(S.canopyThicknessM);
	const box = boxOf(ax, along, ua, [centre - half, centre + half], [z0, z0 + th]);
	const propHalf = half * S.propWidthRatio;
	const propBoxes = [
		[along[0] + S.propInsetM, along[0] + S.propInsetM + S.propThicknessM],
		[along[1] - S.propInsetM - S.propThicknessM, along[1] - S.propInsetM]
	].map((a) =>
		boxOf(
			ax,
			a as [number, number],
			ua,
			[centre - propHalf, centre + propHalf],
			[polygonBox[4], z0]
		)
	);
	return {
		volume: {
			spec: {
				id: 'canopy',
				host: upper.id,
				face: '+z',
				role: 'roof',
				section: [box[0], box[1], box[2], box[3], 0, 0],
				headM: th - S.roofInsertM,
				depthM: S.roofInsertM,
				kind: 'block',
				color
			},
			box,
			pierce: false
		},
		props: propBoxes.flatMap((b, i) => emitWeldedSolid(solid(`canopy-prop-${i}`, looks(color), b))),
		propBoxes
	};
}

export function boxOf(
	ax: number,
	a: readonly [number, number],
	ua: number,
	u: readonly number[],
	z: readonly number[]
): Box3 {
	const b = [0, 0, 0, 0, z[0], z[1]];
	b[2 * ax] = a[0];
	b[2 * ax + 1] = a[1];
	b[2 * ua] = u[0];
	b[2 * ua + 1] = u[1];
	return b as unknown as Box3;
}
