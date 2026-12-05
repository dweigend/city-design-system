import type { Vec2 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { acrylicSlab, acrylicWallRing } from './acrylic';
import type { BaseShellParams, NestCore } from './types';

/** Placeholder shell until an arm writes its own rule: a plain acrylic box around the core
 * bounds, with a ground apron, four walls and a lid. */
export function placeholderShell(id: string, core: NestCore, params: BaseShellParams): Drawable[] {
	const { shellOffsetM: gap, wallThicknessM: t, topClearanceM } = params;
	const { min, max } = core.bounds;
	const ring: Vec2[] = [
		[min[0] - gap - t, min[1] - gap - t],
		[max[0] + gap + t, min[1] - gap - t],
		[max[0] + gap + t, max[1] + gap + t],
		[min[0] - gap - t, max[1] + gap + t]
	];
	const base = core.groundZ;
	const top = max[2] + topClearanceM + t;
	return [
		acrylicSlab(`${id}-apron`, ring, base - t, base),
		...acrylicWallRing(id, ring, base, top - t, { thicknessM: t }),
		acrylicSlab(`${id}-lid`, ring, top - t, top)
	];
}
