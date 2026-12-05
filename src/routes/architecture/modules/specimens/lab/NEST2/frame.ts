import type { Bounds3, Vec2, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import type { StudySpecimen } from '../../specimen';
import { acrylicPlateBetween, acrylicSlab, acrylicPlate } from '../NEST/acrylic';
import { readDrawablesBounds } from '../NEST/types';
import { nest2Camera, type Nest2Params } from './config';
import { buildHouse, readShellLayout, uvAxes, type Panel, type PlacedVolume, type Rect, type ShellLayout } from './house';
import { expandBox, hi, lo, type SolidLook } from './insert';

/** Acrylic look for welded shell solids (matches the NEST plates). */
export const acrylicLook: SolidLook = {
	color: '--nest-acrylic',
	finish: 'glass',
	opacity: '--alpha-nest-acrylic',
	stroke: { color: '--nest-acrylic-edge', width: 1.4, opacity: 0.95, hidden: 0.4, recede: 0.25 }
};

/** The openings a panel needs: every piercing volume whose cut box crosses the panel's slab,
 * projected to (u, v) and grown by the cut clearance. */
export function panelHoles(
	panel: Panel,
	placed: readonly PlacedVolume[],
	layout: ShellLayout,
	p: Nest2Params
): Rect[] {
	const [ua, va] = uvAxes(panel.axis);
	const w0 = Math.min(panel.plane, panel.plane + panel.sign * layout.t);
	const w1 = Math.max(panel.plane, panel.plane + panel.sign * layout.t);
	return placed.flatMap((v): Rect[] => {
		if (!v.pierce || !v.cutBox || v.wall?.id !== panel.id) return [];
		const b = expandBox(v.cutBox, p.cutClearanceM);
		if (hi(b, panel.axis) < w0 || lo(b, panel.axis) > w1) return [];
		return [[lo(b, ua), hi(b, ua), lo(b, va), hi(b, va)]];
	});
}

/** A point on a panel: (u, v) in its plane at depth w along its axis. */
export function panelPoint(panel: Panel, u: number, v: number, w: number): Vec3 {
	const [ua, va] = uvAxes(panel.axis);
	const out: [number, number, number] = [0, 0, 0];
	out[panel.axis] = w;
	out[ua] = u;
	out[va] = v;
	return out;
}

/** The notched baseplate, the splayed left leg and the folded zig-zag right strut. All are
 * measured from the shell layout, which is measured from the core bounds. */
export function shellFrame(layout: ShellLayout, p: Nest2Params, prefix: string): Drawable[] {
	const { X0, X1, X1u, Y0, Y0u, Y1, waist, t } = layout;
	const YF = Y0 - p.apronFrontM;
	const L = p.legReachM;
	const plan: Vec2[] = [
		[X0 - 0.8, YF + 1.4],
		[X0 + 1.6, YF],
		[X0 + 2.7, YF + 0.85],
		[X0 + 3.8, YF],
		[X1 + 0.4, YF + 0.5],
		[X1u + 1.0, Y0u + 0.1],
		[X1u + 0.35, Y0 + 1.5],
		[X1u + p.strutReachM + 0.2, Y1 - 1.0],
		[X1u + 0.2, Y1 + 0.7],
		[X0 + 0.5, Y1 + 0.6],
		[X0 - 0.6, Y1 - 0.4],
		[X0 - 0.15, (Y0 + Y1) / 2 + 0.7],
		[X0 - L - 0.3, Y0 + 1.6],
		[X0 - L + 0.3, Y0 - 1.0]
	];
	const base = acrylicSlab(`${prefix}-base`, plan, -p.apronThicknessM, 0);
	const opts = { thicknessM: t };
	const legTop: [Vec3, Vec3] = [
		[X0 - t, Y0u, waist],
		[X0 - t, Y0 + 2.2, waist]
	];
	const legFoot: [Vec3, Vec3] = [
		[X0 - L, Y0 - 0.8, 0],
		[X0 - L, Y0 + 1.5, 0]
	];
	const leg = acrylicPlateBetween(`${prefix}-leg`, legTop, legFoot, {
		...opts,
		outward: [-1, 0, 1]
	});
	const legCheek = acrylicPlate(
		`${prefix}-leg-cheek`,
		[legTop[0], legFoot[0], [X0 - t, Y0 - 0.8, 0]],
		{ ...opts, outward: [0, -1, 0] }
	);
	const zigs = Math.max(1, Math.round(p.strutZigs));
	const ys: [number, number] = [Y1 - 2.9, Y1 - 0.7];
	const levels: [Vec3, Vec3][] = [];
	for (let k = 0; k <= zigs; k++) {
		const z = waist * (1 - k / zigs);
		const x = X1u + t + p.strutReachM * (k === 0 ? 0 : k % 2 === 1 ? 0.75 : 0.2) + (k === zigs ? 0.2 : 0);
		levels.push([
			[x, ys[0], z],
			[x, ys[1], z]
		]);
	}
	const strut = levels
		.slice(1)
		.map((low, k) =>
			acrylicPlateBetween(`${prefix}-strut-${k}`, levels[k], low, { ...opts, outward: [1, 0, 0] })
		);
	return [base, leg, legCheek, ...strut];
}

/** A NEST2 specimen: the core with its inserted volumes and the shell an arm builds around it. */
export function createNest2Specimen(
	id: string,
	title: string,
	params: Nest2Params,
	buildShell: (
		layout: ShellLayout,
		placed: readonly PlacedVolume[],
		p: Nest2Params
	) => readonly Drawable[]
): StudySpecimen {
	let built: { drawables: readonly Drawable[]; focus: Bounds3 } | undefined;
	const read = () => {
		if (built) return built;
		const layout = readShellLayout(params);
		const house = buildHouse(params, layout);
		const shell = buildShell(layout, house.placed, params);
		const drawables = [...house.drawables, ...shell, ...shellFrame(layout, params, id)];
		const focus = readDrawablesBounds(drawables) ?? { min: [-8, -8, 0], max: [8, 8, 9] };
		built = { drawables, focus };
		return built;
	};
	return {
		id,
		title,
		seed: 12,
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
