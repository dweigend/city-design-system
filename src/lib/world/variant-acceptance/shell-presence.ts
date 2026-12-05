import { defaults } from '../../../config/variant-acceptance';
import { convexHull, interpolation, type Vec2, type Vec3 } from '../../core/geometry';
import { failed, type Measurements } from './context';
import { coversSegment, edges, insideOrOn, plane, ringGap } from './measurement-geometry';
import type { AcceptanceFailure, PresenceOperation } from './types';

const xy = ([x, y]: Vec3): Vec2 => [x, y];

function facetSegments(faces: readonly (readonly Vec3[])[], heightM: number) {
	return faces.flatMap((face) =>
		edges(face).flatMap(([a, b]) => {
			if (a[2] >= heightM && b[2] >= heightM) return [[xy(a), xy(b)] as const];
			if (a[2] < heightM && b[2] < heightM) return [];
			const cut = interpolation(a, b, (heightM - a[2]) / (b[2] - a[2]));
			return [[xy(cut), xy(a[2] > b[2] ? a : b)] as const];
		})
	);
}

export function shell(
	{ id, body, core }: Extract<PresenceOperation, { kind: 'shell' }>,
	{ bodyFaces }: Measurements
): AcceptanceFailure[] {
	const shellFaces = bodyFaces.get(body)?.filter(({ role }) => role === 'shell') ?? [];
	const coreFaces = core.flatMap((coreBody) => bodyFaces.get(coreBody) ?? []);
	if (
		!shellFaces.length ||
		!core.length ||
		core.includes(body) ||
		core.some((name) => !bodyFaces.has(name))
	) {
		return [failed('presence:shell', [id], 'Shell or selected core has no tagged geometry')];
	}
	const corePoints = coreFaces.flatMap(({ outerM }) => outerM);
	const coreTop = Math.max(...corePoints.map((point) => point[2]));
	const exterior = shellFaces.filter(
		({ outerM }) => Math.abs(plane(outerM).normal[2]) <= defaults.parallelTolerance
	);
	const sides = exterior.map(({ outerM }) => outerM);
	const outline = convexHull(shellFaces.flatMap(({ outerM }) => outerM.map(xy)));
	const inner = convexHull(corePoints.map(xy));
	const coreFrames = new Set(coreFaces.map(({ frame }) => frame));
	const boundary = edges(outline);
	const below = facetSegments(sides, -Infinity);
	const separate =
		outline.length >= 3 &&
		inner.length >= 3 &&
		!shellFaces.some(({ frame }) => coreFrames.has(frame)) &&
		inner.every((point) => insideOrOn(point, outline, defaults.geometryToleranceM)) &&
		ringGap(inner, outline) >= defaults.shellOutlineGapM &&
		boundary.every((edge) => coversSegment(edge, below));
	const above = facetSegments(sides, coreTop + defaults.shellRimHeightM);
	const raised = boundary.filter((edge) => coversSegment(edge, above)).length;
	return [
		...(!separate
			? [
					failed(
						'presence:shell',
						[id],
						'Shell has no independent enclosing outline in its own frame'
					)
				]
			: []),
		...(raised < defaults.shellRimFaceCount
			? [
					failed(
						'presence:shell',
						[id],
						'Too few exterior shell facets rise above the core',
						raised
					)
				]
			: [])
	];
}
