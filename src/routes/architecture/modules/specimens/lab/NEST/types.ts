import { bounds, type Bounds3, type Vec3 } from '../../../../../../lib/core/geometry';
import type { Shape } from '../../../../../../lib/core/object';
import type { ModuleBody } from '../../../../../../lib/domain/module-body';
import type { Drawable } from '../../../../../../lib/scene/surface';

/** One world-space box of a nested core, for example a coloured block or a module body. */
export type NestCoreVolume = Readonly<{ id: string; box: Bounds3; role?: string }>;

/** The house a shell wraps: its volumes, their joint bounds and the ground it stands on. */
export type NestCore = Readonly<{
	id: string;
	volumes: readonly NestCoreVolume[];
	bounds: Bounds3;
	groundZ: number;
}>;

/** Parameters every shell rule reads; arms may extend them with their own keys. */
export type BaseShellParams = Readonly<{
	/** Clear gap between the core bounds and the shell's inner face. */
	shellOffsetM: number;
	facetCount: number;
	/** Plan rotation of the shell against the core axes. */
	shellYawRad: number;
	/** Number of splayed legs or apron arms reaching to the ground. */
	legCount: number;
	topSlopeRad: number;
	wallThicknessM: number;
	/** Clear height between the core top and the shell's lowest roof point. */
	topClearanceM: number;
}>;

/** Builds an outer shell around a core: the "house in house" operation of one arm. */
export type ShellRule<P extends BaseShellParams = BaseShellParams> = (
	core: NestCore,
	params: P
) => readonly Drawable[];

/** Nests a core in the shell a rule builds. The core stays untouched, so the same rule and
 * parameters transfer from one core (th-12) to another (th-26). */
export function nest<P extends BaseShellParams>(
	core: NestCore,
	shellRule: ShellRule<P>,
	params: P
): readonly Drawable[] {
	return shellRule(core, params);
}

/** The joint bounds of boxes, or nothing for none. */
export function unionBounds(boxes: readonly (Bounds3 | undefined)[]): Bounds3 | undefined {
	return bounds(boxes.flatMap((box) => (box ? [box.min, box.max] : [])));
}

/** A core from its volumes; ground is the lowest volume base. */
export function createNestCore(id: string, volumes: readonly NestCoreVolume[]): NestCore {
	const box = unionBounds(volumes.map(({ box }) => box));
	if (!box) throw new RangeError(`Nest core "${id}" has no volumes`);
	return { id, volumes, bounds: box, groundZ: box.min[2] };
}

/** Reads a core from module bodies: one world-space volume per body, from its outer faces. */
export function readNestCoreFromBodies(id: string, bodies: readonly ModuleBody[]): NestCore {
	const volumes = bodies.flatMap(({ id: body, patches }): NestCoreVolume[] => {
		const box = bounds(patches.flatMap(({ loop }) => loop));
		return box ? [{ id: body, box, role: 'module' }] : [];
	});
	return createNestCore(id, volumes);
}

function shapePoints(shape: Shape): Vec3[] {
	if (shape.kind === 'mesh') {
		const points: Vec3[] = [];
		for (let i = 0; i < shape.positions.length; i += 3)
			points.push([shape.positions[i], shape.positions[i + 1], shape.positions[i + 2]]);
		return points;
	}
	if (shape.kind === 'prism')
		return shape.polygon.flatMap(([x, y]): Vec3[] => [
			[x, y, shape.base],
			[x, y, shape.top]
		]);
	const { center, size, rotation } = shape;
	const reach = Math.hypot(size[0], size[1]) / 2;
	const fixed = rotation === 0;
	const [rx, ry] = fixed ? [size[0] / 2, size[1] / 2] : [reach, reach];
	return [
		[center[0] - rx, center[1] - ry, center[2] - size[2] / 2],
		[center[0] + rx, center[1] + ry, center[2] + size[2] / 2]
	];
}

/** The world bounds of drawables' shapes (rotated boxes by their plan circle). */
export function readDrawablesBounds(drawables: readonly Drawable[]): Bounds3 | undefined {
	return bounds(drawables.flatMap(({ shape }) => shapePoints(shape)));
}
