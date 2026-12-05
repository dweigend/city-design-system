import type { Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { thickPlate } from '../NEST/acrylic';
import { round } from '../NEST/th12-shapes';
import {
	bollards,
	core,
	deckDetail,
	detail,
	openings,
	volumes,
	type Nest2Params,
	type VolumeSpec
} from './config';
import {
	boundsOf,
	box3,
	carveVolume,
	emitWeldedSolid,
	faceAxis,
	hi,
	insert,
	lo,
	solid,
	withAxis,
	type Box3,
	type Solid,
	type SolidLook
} from './insert';

/** A rectangle in a panel's own plane: u from–to, v from–to. */
export type Rect = readonly [u0: number, u1: number, v0: number, v1: number];

/** One flat shell wall: its normal axis, outward sign, inner face plane and its outline as a
 * union of rectangles in (u, v). Axis x spans (y, z); axis y spans (x, z); axis z spans (x, y). */
export type Panel = Readonly<{
	id: string;
	axis: 0 | 1 | 2;
	sign: 1 | -1;
	plane: number;
	rects: readonly Rect[];
}>;

/** The shell layout every arm builds from: measured from the core bounds only. */
export type ShellLayout = Readonly<{
	coreBox: Box3;
	panels: readonly Panel[];
	X0: number;
	X1: number;
	X1u: number;
	Y0: number;
	Y0u: number;
	Y1: number;
	waist: number;
	rimLow: number;
	rimHigh: number;
	t: number;
}>;

export const uvAxes = (axis: 0 | 1 | 2): [number, number] =>
	axis === 0 ? [1, 2] : axis === 1 ? [0, 2] : [0, 1];

/** The world box of one panel rectangle, between the inner face and the outer face. */
export function panelRectBox(panel: Panel, [u0, u1, v0, v1]: Rect, t: number): Box3 {
	const [ua, va] = uvAxes(panel.axis);
	const w = [panel.plane, panel.plane + panel.sign * t].sort((a, b) => a - b);
	let b: Box3 = [0, 0, 0, 0, 0, 0];
	b = withAxis(b, panel.axis, w[0], w[1]);
	b = withAxis(b, ua, u0, u1);
	return withAxis(b, va, v0, v1);
}

/** Shell layout from the core bounds: a tight lower band, an upper band cantilevered toward the
 * front and the right, a soffit closing the overhang and a rim stepped between two tiers. */
export function readShellLayout(p: Nest2Params): ShellLayout {
	const coreBox = boundsOf(Object.values(core));
	const o = p.shellOffsetM;
	const t = p.wallThicknessM;
	const X0 = lo(coreBox, 0) - o;
	const X1 = hi(coreBox, 0) + o;
	const Y0 = lo(coreBox, 1) - o;
	const Y1 = hi(coreBox, 1) + o;
	const X1u = X1 + p.overhangM;
	const Y0u = Y0 - p.overhangM;
	const z0 = lo(coreBox, 2);
	const waist = z0 + (hi(coreBox, 2) - z0) * p.waistRatio;
	const rimLow = hi(coreBox, 2) + o;
	const rimHigh = rimLow + p.rimStepM;
	const xStep = X0 + (X1u - X0) * p.rimStepAtRatio;
	const yStep = (Y0u + Y1) / 2;
	const panels: Panel[] = [
		{ id: 'front-low', axis: 1, sign: -1, plane: Y0, rects: [[X0 - t, X1 + t, z0, waist]] },
		{
			id: 'front-up',
			axis: 1,
			sign: -1,
			plane: Y0u,
			rects: [
				[X0 - t, xStep, waist - t, rimHigh],
				[xStep, X1u + t, waist - t, rimLow]
			]
		},
		{
			id: 'soffit',
			axis: 2,
			sign: -1,
			plane: waist,
			rects: [
				[X0 - t, X1u + t, Y0u - t, Y0],
				[X1, X1u + t, Y0 - t, Y1 + t]
			]
		},
		{ id: 'right-low', axis: 0, sign: 1, plane: X1, rects: [[Y0 - t, Y1 + t, z0, waist]] },
		{
			id: 'right-up',
			axis: 0,
			sign: 1,
			plane: X1u,
			rects: [
				[Y0u - t, yStep, waist - t, rimLow],
				[yStep, Y1 + t, waist - t, rimHigh]
			]
		},
		{
			id: 'left',
			axis: 0,
			sign: -1,
			plane: X0,
			rects: [
				[Y0 - t, Y1 + t, z0, waist],
				[Y0u - t, Y1 + t, waist - t, rimHigh]
			]
		},
		{
			id: 'rear',
			axis: 1,
			sign: 1,
			plane: Y1,
			rects: [
				[X0 - t, X1 + t, z0, waist],
				[X0 - t, X1u + t, waist - t, rimHigh]
			]
		}
	];
	return { coreBox, panels, X0, X1, X1u, Y0, Y0u, Y1, waist, rimLow, rimHigh, t };
}

/** A pierce rule decision: declarative by face, role and head length. */
export function pierces(spec: VolumeSpec, p: Nest2Params): boolean {
	const rule = p.pierceSelection;
	return rule.faces.includes(spec.face) && rule.roles.includes(spec.role) && spec.headM >= rule.minHeadM;
}

/** The shell panel a volume crosses on its insert face: same axis and sign, its rectangles
 * containing the volume's section centre. */
export function wallFor(spec: VolumeSpec, layout: ShellLayout): Panel | undefined {
	const [ax, sign] = faceAxis(spec.face);
	const [ua, va] = uvAxes(ax);
	const cu = (lo(spec.section, ua) + hi(spec.section, ua)) / 2;
	const cv = (lo(spec.section, va) + hi(spec.section, va)) / 2;
	return layout.panels.find(
		(panel) =>
			panel.axis === ax &&
			panel.sign === sign &&
			panel.rects.some(([u0, u1, v0, v1]) => cu >= u0 && cu <= u1 && cv >= v0 && cv <= v1)
	);
}

/** A volume placed by the parameters: its box and, when it pierces, the shell panel it cuts. */
export type PlacedVolume = Readonly<{
	spec: VolumeSpec;
	box: Box3;
	pierce: boolean;
	wall?: Panel;
	/** The box a shell opening is cut for (for the chute: its section where it meets the wall). */
	cutBox?: Box3;
}>;

export const looks = (color: SolidLook['color']): SolidLook => ({ color, finish: 'matte' });

/** Places one volume along its face axis. A piercing volume's outer end sits `pierceRatio` of
 * its head (plus the wall) beyond the inner shell face; its inner end sits `insertDepthM` in the
 * host (deeper if needed so the head keeps its length). Others are clamped inside the shell. */
export function placeVolume(spec: VolumeSpec, p: Nest2Params, layout: ShellLayout): PlacedVolume {
	const [ax, s] = faceAxis(spec.face);
	const hostFace = s > 0 ? hi(core[spec.host as keyof typeof core], ax) : lo(core[spec.host as keyof typeof core], ax);
	const depth = spec.depthM ?? p.insertDepthM;
	const wall = wallFor(spec, layout);
	const pierce = pierces(spec, p) && wall !== undefined;
	let outer: number;
	let inner = hostFace - s * depth;
	if (pierce && wall) {
		outer = wall.plane + s * p.pierceRatio * (layout.t + spec.headM);
		if (spec.kind !== 'chute' && Math.abs(outer - inner) < spec.headM) inner = outer - s * spec.headM;
	} else {
		const coreFace = s > 0 ? hi(layout.coreBox, ax) : lo(layout.coreBox, ax);
		const reach = ax === 2 ? hostFace : coreFace;
		outer = reach + s * spec.headM;
	}
	let box = withAxis(spec.section, ax, Math.min(inner, outer), Math.max(inner, outer));
	if (!pierce) box = clampInside(box, p, layout);
	if (!pierce) return { spec, box, pierce };
	const cutBox = spec.kind === 'chute' ? chuteCut(box, wall!, layout) : box;
	return { spec, box, pierce, wall, cutBox };
}

/** Keeps a non-piercing volume off the inner shell faces (lower or upper band by its height). */
function clampInside(b: Box3, p: Nest2Params, layout: ShellLayout): Box3 {
	const g = p.insideGapM;
	const low = lo(b, 2) < layout.waist;
	const x1 = (low ? layout.X1 : layout.X1u) - g;
	const y0 = (low ? layout.Y0 : layout.Y0u) + g;
	return [
		Math.max(b[0], layout.X0 + g),
		Math.min(b[1], x1),
		Math.max(b[2], y0),
		Math.min(b[3], layout.Y1 - g),
		b[4],
		b[5]
	];
}

/** The chute: from its mouth in the core down to its foot on the baseplate. */
export function chuteLine(box: Box3) {
	const topZ = hi(box, 2) - detail.chuteSideHeightM - 0.05;
	const yTop = hi(box, 1);
	const yFoot = lo(box, 1);
	const floorAt = (y: number) => (topZ * (y - yFoot)) / Math.max(1e-6, yTop - yFoot);
	return { topZ, yTop, yFoot, floorAt };
}

function chuteCut(box: Box3, wall: Panel, layout: ShellLayout): Box3 {
	const { floorAt } = chuteLine(box);
	const top = Math.max(floorAt(wall.plane), floorAt(wall.plane - layout.t)) + detail.chuteSideHeightM;
	return [box[0], box[1], wall.plane - layout.t - 0.25, wall.plane + 0.25, -0.2, top];
}

export function hollowSolids(id: string, spec: VolumeSpec, b: Box3): Solid[] {
	const t = detail.hollowWallM;
	const [x0, x1, y0, y1, z0, z1] = b;
	const shell = solid(
		id,
		looks(spec.color),
		box3(x0, x1, y0, y1, z1 - t, z1),
		box3(x0, x1, y0, y1, z0, z0 + t),
		box3(x0, x0 + t, y0, y1, z0, z1),
		box3(x1 - t, x1, y0, y1, z0, z1)
	);
	const back = solid(
		`${id}-back`,
		looks(spec.inner ?? spec.color),
		box3(x0 + t, x1 - t, y1 - detail.backPanelM, y1, z0 + t, z1 - t)
	);
	return [shell, back];
}

export function chuteDrawables(spec: VolumeSpec, b: Box3): Drawable[] {
	const { topZ, yTop, yFoot } = chuteLine(b);
	const [x0, x1] = [b[0], b[1]];
	const at = (x: number, y: number, z: number): Vec3 => [x, y, z];
	const h = detail.chuteSideHeightM;
	const floor = thickPlate(
		[at(x0, yTop, topZ), at(x0, yFoot, 0), at(x1, yFoot, 0), at(x1, yTop, topZ)],
		detail.chuteFloorM,
		{ outward: [0, 0, 1] }
	);
	const side = (x: number, inward: number) =>
		thickPlate(
			[at(x, yTop, topZ), at(x, yFoot, 0), at(x, yFoot, h), at(x, yTop, topZ + h)],
			detail.chuteSideM,
			{ outward: [-inward, 0, 0] }
		);
	const draw = (id: string, shape: Drawable['shape']): Drawable => ({
		id: `nest2-${spec.id}-${id}`,
		color: spec.color,
		finish: 'matte',
		shape
	});
	return [
		draw('floor', floor.shape),
		draw('left', side(x0, 1).shape),
		draw('right', side(x1, -1).shape)
	];
}

export function wedgeDrawable(spec: VolumeSpec, b: Box3): Drawable {
	const { shape } = thickPlate(
		[
			[b[0], b[2], 0],
			[b[1], b[2], 0],
			[b[0], b[2], b[5]]
		],
		b[3] - b[2],
		{ outward: [0, -1, 0] }
	);
	return { id: `nest2-${spec.id}`, color: spec.color, finish: 'matte', shape };
}

export function deckDrawables(spec: VolumeSpec, b: Box3): Drawable[] {
	const holes = deckDetail.skylights.map(([x0, x1, y0, y1]) => box3(x0, x1, y0, y1, b[4] - 1, b[5] + 1));
	const deck = carveVolume(solid(spec.id, looks(spec.color), b), ...holes);
	const plates = emitWeldedSolid(deck);
	const { pitchM, dashM, marginM } = deckDetail;
	const top = b[5] + 0.01;
	const clear = (x: number, y: number) =>
		!deckDetail.skylights.some(
			([u0, u1, v0, v1]) =>
				x > u0 - marginM && x < u1 + marginM && y > v0 - marginM && y < v1 + marginM
		);
	const dots: number[] = [];
	for (let x = b[0] + marginM; x <= b[1] - marginM; x += pitchM)
		for (let y = b[2] + marginM; y <= b[3] - marginM; y += pitchM)
			if (clear(x, y)) dots.push(x - dashM / 2, y, top, x + dashM / 2, y, top);
	if (!plates.length) return [];
	return [
		...plates,
		{
			id: 'nest2-deck-perforation',
			color: '--nest-mustard-hole',
			finish: 'line',
			shape: plates[0].shape,
			strokeSegments: dots,
			stroke: { color: '--nest-mustard-hole', width: 1.6, opacity: 0.8 }
		}
	];
}

/** The core and its volumes. Every volume is inserted into its host with a shadow-gap seam, so
 * it emerges from the core; hosts and volumes are drawn as welded solids. */
export function buildHouse(p: Nest2Params, layout: ShellLayout) {
	const hosts: Record<keyof typeof core, Solid> = {
		main: solid('main', looks('--nest-salmon'), core.main),
		annex: solid('annex', looks('--nest-terracotta'), core.annex),
		bone: solid('bone', looks('--nest-bone'), core.bone),
		upperYellow: solid('upper-yellow', looks('--nest-yellow'), core.upperYellow)
	};
	const dark: Box3[] = [];
	const r = openings.recessM;
	const recessY = (id: 'main' | 'annex', [x0, x1, z0, z1]: readonly number[]) => {
		const y = lo(core[id], 1);
		hosts[id] = carveVolume(hosts[id], box3(x0, x1, y - 1, y + r, z0, z1));
		dark.push(box3(x0, x1, y + r - 0.02, y + r, z0, z1));
	};
	recessY('main', openings.door);
	recessY('main', openings.window);
	recessY('annex', openings.annexDoor);
	const [bu0, bu1, bz0, bz1] = openings.boneOpening;
	const bx = lo(core.bone, 0);
	hosts.bone = carveVolume(hosts.bone, box3(bx - 1, bx + r, bu0, bu1, bz0, bz1));
	dark.push(box3(bx + r - 0.02, bx + r, bu0, bu1, bz0, bz1));

	const placed = volumes.map((spec) => placeVolume(spec, p, layout));
	const drawables: Drawable[] = [];
	for (const v of placed) {
		const { spec, box } = v;
		const [ax, s] = faceAxis(spec.face);
		const hostFace = s > 0 ? hi(core[spec.host as keyof typeof core], ax) : lo(core[spec.host as keyof typeof core], ax);
		const depth = s * (hostFace - (s > 0 ? lo(box, ax) : hi(box, ax)));
		const guest = solid(spec.id, looks(spec.color), box);
		if (spec.kind === 'chute') {
			const mouth = box3(box[0], box[1], hostFace - 1, hostFace + depth, 0.2, hi(box, 2) + 0.3);
			hosts[spec.host as keyof typeof core] = carveVolume(hosts[spec.host as keyof typeof core], mouth);
			dark.push(box3(box[0], box[1], hostFace + depth - 0.02, hostFace + depth, 0.2, hi(box, 2) + 0.3));
			drawables.push(...chuteDrawables(spec, box));
			continue;
		}
		if (spec.kind === 'wedge') {
			drawables.push(wedgeDrawable(spec, box));
			continue;
		}
		const result = insert(guest, hosts[spec.host as keyof typeof core], Math.max(0, depth), spec.face, {
			clearanceM: p.seamClearanceM,
			planeM: hostFace
		});
		hosts[spec.host as keyof typeof core] = result.host;
		if (spec.kind === 'hollow')
			for (const part of hollowSolids(spec.id, spec, result.guest.boxes[0]))
				drawables.push(...emitWeldedSolid(part));
		else if (spec.role === 'roof') drawables.push(...deckDrawables(spec, result.guest.boxes[0]));
		else drawables.push(...emitWeldedSolid(result.guest));
	}
	for (const host of Object.values(hosts)) drawables.push(...emitWeldedSolid(host));
	drawables.push(...emitWeldedSolid(solid('reveals', looks('--nest-door'), ...dark)));
	drawables.push(round('post', '--nest-beige', [-4.7, -2.75], 0.07, 0, 3.2));
	bollards.forEach((b, i) =>
		drawables.push(round(`bollard-${i}`, b.color, [b.dx, layout.Y0 + b.dy], b.r, 0, b.top))
	);
	return { drawables, placed };
}
