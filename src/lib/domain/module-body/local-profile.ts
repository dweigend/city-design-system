import { defaults } from '../../../config/module-body';
import { bounds, type Vec2, type Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { readLoopNormal } from '../address-space';
import type { BodyPatch, ModuleBody } from './body';
import type { BodyPlacementParameters } from './placement-types';

const tolerance = defaults.bodyPlacementToleranceM;
const half = /* Exact arithmetic: midpoint weight. */ 0.5;
const boxSides = ['south', 'east', 'north', 'west'] as const;
const boxNormals: readonly Vec3[] = /* Exact arithmetic: normals of an axis-aligned box. */ [
	[0, -1, 0],
	[1, 0, 0],
	[0, 1, 0],
	[-1, 0, 0],
	[0, 0, -1],
	[0, 0, 1]
];

function sameNormal(a: Vec3, b: Vec3) {
	return a.every((value, i) => Math.abs(value - b[i]) <= tolerance);
}

/** Generated profiles use a single box slot. Each physical face has a named socket, and
 * the orthogonal faces inherit the matching slot neighbor. */
export function readLocalProfile(body: ModuleBody, profile: BodyPlacementParameters['profile']) {
	if (profile === 'cell-union') return body.patches;
	if (profile !== 'box' && profile !== 'faceted-round')
		throw new RangeError('Unsupported placement profile.');
	if (
		body.cells.length !== 1 ||
		body.patches.length !== boxNormals.length ||
		!boxNormals.every((normal) => body.patches.some((patch) => sameNormal(patch.normal, normal)))
	)
		throw new RangeError(`${profile} requires a single axis-aligned box slot.`);
	const extent = bounds(body.patches.flatMap(({ inset }) => inset));
	if (!extent) throw new RangeError('Body profile has no extent.');
	const {
		min: [x0, y0, z0],
		max: [x1, y1, z1]
	} = extent;
	const count = defaults.bodyRoundFacetCount;
	const step = /* Exact arithmetic: a full turn. */ (2 * Math.PI) / count;
	const third = /* Exact arithmetic: vertex after the fan edge. */ 2;
	const outline: readonly Vec2[] =
		profile === 'box'
			? [
					[x0, y0],
					[x1, y0],
					[x1, y1],
					[x0, y1]
				]
			: Array.from({ length: count }, (_, i) => {
					const angle = (i + half) * step;
					return [
						(x0 + x1 + Math.cos(angle) * (x1 - x0)) * half,
						(y0 + y1 + Math.sin(angle) * (y1 - y0)) * half
					];
				});
	const at = (index: number, cap: 'base' | 'top') => {
		const [x, y] = outline[index];
		return {
			key: encodeKey([profile, cap, String(index)]),
			point: [x, y, cap === 'base' ? z0 : z1] as Vec3
		};
	};
	const base = outline.map((_, i) => at(i, 'base'));
	const top = outline.map((_, i) => at(i, 'top'));
	const patch = (name: string, ring: typeof base): BodyPatch => {
		const loop = ring.map(({ point }) => point);
		const normal = readLoopNormal(loop);
		const slot = body.patches.find((face) => sameNormal(face.normal, normal));
		const vertices = ring.map(({ key }) => key);
		return {
			id: encodeKey([profile, name]),
			cell: body.cells[0],
			across: slot?.across ?? null,
			dockable: slot?.dockable ?? true,
			loop,
			inset: loop,
			normal,
			vertices,
			triangles: vertices
				.slice(1, -1)
				.map((vertex, i) => [vertices[0], vertex, vertices[i + third]])
		};
	};
	return [
		patch('base', base.toReversed()),
		patch('top', top),
		...base.map((point, i) => {
			const next = (i + 1) % base.length;
			return patch(profile === 'box' ? boxSides[i] : `facet-${i}`, [
				point,
				base[next],
				top[next],
				top[i]
			]);
		})
	];
}
