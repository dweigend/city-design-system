import { dotProduct, displacement, type Vec3 } from '../../core/geometry';
import { createSweptTube } from '../../core/mesh';
import type { Drawable } from '../surface';
import type { VerticalSpan } from '../../world/vertical-city';
import { defaults } from '../../../config/paths-projection';
import { accessSurfaces, pathSurfaces } from './surfaces';
import { local, trace } from './assembly';
import { serviceColors } from './tubes';
import type { PathsFrame } from './types';

function face(id: string, points: readonly Vec3[]): Drawable {
	return {
		...accessSurfaces.deck,
		id,
		shape: {
			kind: 'mesh',
			positions: points.flat(),
			indices: /* Exact arithmetic: two triangles cover a quad. */ [0, 1, 2, 0, 2, 3]
		}
	};
}

function walk(span: VerticalSpan, frame: PathsFrame) {
	const {
		section,
		centerline: [a, b],
		sweep
	} = span;
	if (section.kind !== 'people') return [];
	const [dx, dy, dz] = displacement(a, b);
	const zAt = (x: number, y: number) =>
		a[2] + (dz * ((x - a[0]) * dx + (y - a[1]) * dy)) / (dx * dx + dy * dy);
	const plane = (offset: number) =>
		sweep.outline.map(([x, y]) => local(frame, [x, y, zAt(x, y) + offset]));
	const deck = plane(/* Exact arithmetic: deck plane is the centerline datum. */ 0);
	const soffit = plane(-section.slabM);
	const ceiling = plane(section.heightM);
	const roof = plane(section.heightM + section.wallM);
	const base = span.id;
	const roofTrace: number[] = [];
	trace(
		roofTrace,
		[a, b].map(([x, y, z]) => local(frame, [x, y, z + section.heightM + section.wallM])),
		defaults.lineLiftM
	);
	const sides = sweep.outline.map((_, i) => {
		const j = (i + 1) % sweep.outline.length;
		return face(base + '/slab/' + i, [deck[i], soffit[i], soffit[j], deck[j]]);
	});
	return [
		face(base + '/deck', deck),
		face(base + '/soffit', soffit.toReversed()),
		...sides,
		{ ...face(base + '/roof', roof), stroke: pathSurfaces.route.stroke, strokeSegments: roofTrace },
		face(base + '/ceiling', ceiling.toReversed()),
		.../* Exact arithmetic: the two long sides join the docking planes. */ [
			[0, 1],
			[2, 3]
		].map(([i, j]) => ({
			...face(base + '/glazing/' + i, [deck[i], deck[j], ceiling[j], ceiling[i]]),
			finish: 'glass' as const,
			opacity: '--alpha-glass' as const,
			preserveColor: true
		}))
	];
}

function pipe(span: VerticalSpan, frame: PathsFrame): Drawable[] {
	const { section, role, centerline, ports } = span;
	if (section.kind !== 'pipe' || role === 'people') return [];
	const [a, b] = centerline;
	const [dx, dy, dz] = displacement(a, b);
	const run = Math.hypot(dx, dy);
	const axis: Vec3 = [dx / run, dy / run, dz / run];
	const radius = section.diameterM / 2;
	const segments = defaults.projectedTubeRadialSegments;
	const rings = ports.map(({ object: { frame: end } }) =>
		Array.from({ length: segments }, (_, i) => {
			const angle = (i * 2 * Math.PI) / segments;
			const u = radius * Math.cos(angle);
			const v = radius * Math.sin(angle);
			const offset: Vec3 = [-axis[1] * u, axis[0] * u, v];
			const t = -dotProduct(offset, end.normal) / dotProduct(axis, end.normal);
			return local(frame, [
				end.origin[0] + offset[0] + axis[0] * t,
				end.origin[1] + offset[1] + axis[1] * t,
				end.origin[2] + offset[2] + axis[2] * t
			]);
		})
	);
	const indices = rings[0].flatMap((_, i) => {
		const j = (i + 1) % segments;
		return [i, j, j + segments, i, j + segments, i + segments];
	});
	const material = { ...accessSurfaces.deck, color: serviceColors[role], preserveColor: true };
	return [
		{
			...material,
			id: span.id,
			shape: {
				kind: 'mesh',
				positions: rings.flat(/* Exact arithmetic: flatten rings of XYZ tuples. */ 2),
				indices
			}
		},
		...ports.flatMap(({ id, access }) => {
			if (access.kind !== 'service') return [];
			const points = access.riser.map((point) => local(frame, point));
			const tube = createSweptTube(points, { radius, radialSegments: segments });
			return [{ ...material, id: id + '/riser', shape: tube.body }];
		})
	];
}

/** Projects committed skywalk sections and directed service conduits in the host metric frame. */
export function projectBuildingLinks(
	spans: readonly VerticalSpan[],
	frame: PathsFrame
): Drawable[] {
	return spans.flatMap((span) => (span.role === 'people' ? walk(span, frame) : pipe(span, frame)));
}
