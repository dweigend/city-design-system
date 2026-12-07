import { dotProduct, type Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { encodePair } from '../../core/ref';
import { defaults } from '../../../config/spatial-module-presentation';
import type { ModuleBody } from '../../domain/module-body';
import type { MemberGraph } from '../../domain/structure';
import type { Drawable } from '../surface';

function bodyRims(bodies: readonly ModuleBody[]) {
	const rims = new Set<string>();
	for (const { patches } of bodies) {
		const normals = new Map<string, Vec3>();
		for (const { normal, vertices } of patches)
			for (const [i, a] of vertices.entries()) {
				const edge = encodePair(a, vertices[(i + 1) % vertices.length]);
				const previous = normals.get(edge);
				if (!previous) normals.set(edge, normal);
				else if (dotProduct(previous, normal) < defaults.coplanarNormalCosine) rims.add(edge);
			}
	}
	return rims;
}

/** Draws spatial members as depth-tested strokes, with the strongest lines at body creases. */
export function projectSpatialModuleFrame(
	graph: MemberGraph,
	bodies: readonly ModuleBody[]
): Drawable[] {
	const rims = bodyRims(bodies);
	const positions = new Map(graph.joints.map(({ id, position }) => [id, position]));
	const primary: number[] = [];
	const secondary: number[] = [];
	for (const { from, to } of graph.members) {
		const segments = rims.has(encodePair(from, to)) ? primary : secondary;
		segments.push(
			...required(positions.get(from), 'member start'),
			...required(positions.get(to), 'member end')
		);
	}
	const specifications = [
		{
			id: 'structure/spatial-rims',
			color: '--ink',
			surfaceRole: 'body',
			width: defaults.rimStrokePx,
			opacity: /* Exact arithmetic: fully opaque rim stroke. */ 1,
			segments: primary
		},
		{
			id: 'structure/spatial-members',
			color: '--ink-3',
			surfaceRole: 'structure',
			width: defaults.memberStrokePx,
			opacity: defaults.spatialMemberOpacity,
			segments: secondary
		}
	] as const;
	return specifications.flatMap(
		({ id, color, surfaceRole, width, opacity, segments }): Drawable[] =>
			segments.length
				? [
						{
							id,
							color,
							finish: 'line',
							surfaceRole,
							shape: { kind: 'mesh', positions: [], indices: [] },
							fillVisible: false,
							strokeSegments: segments,
							stroke: {
								color,
								width,
								opacity,
								hidden: /* Exact arithmetic: no hidden-line contribution. */ 0
							}
						}
					]
				: []
	);
}
