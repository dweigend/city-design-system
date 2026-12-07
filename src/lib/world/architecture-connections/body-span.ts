import { displacement, dotProduct, readLoopAreaVector, unitVector } from '../../core/geometry';
import { accessDeckThicknessM, readStairTreads } from '../../domain/movement-network';
import {
	buildSpanStock,
	fitBodySpan,
	readConnectionKey,
	spanStock,
	type PortPair,
	type SpanParameters
} from '../../domain/module-connection';
import { readPortRef, type SinkSolid } from '../../domain/module-body';

/** Stable ID of the span across its two addressed endpoints. */
export function readSpanId(ends: SpanParameters['ends']) {
	return `span/${readConnectionKey(ends)}`;
}

/** Fits and resolves stock into measured convex pieces, or returns the first fit rejection. */
export function buildBodySpan(
	ports: PortPair,
	params: SpanParameters,
	materials: readonly SinkSolid[]
) {
	const fit = buildSpanStock(ports, params, materials, {
		thicknessM: accessDeckThicknessM,
		readTreads: readStairTreads
	});
	if (typeof fit === 'string') return fit;
	const { pieces, ...geometry } = fit;
	const id = readSpanId(params.ends);
	return { id, ...geometry, material: pieces.map((facesM) => ({ body: id, facesM })) };
}

/** Searches facing pairs in stable port order, choosing the shortest clear, fitting span. */
export function readSpanCandidate(
	ports: readonly PortPair[number][],
	mode: SpanParameters['mode'],
	materials: readonly SinkSolid[],
	maxSpanM?: number
) {
	const candidates = ports.flatMap((first, i) =>
		ports.slice(i + 1).flatMap((second) => {
			const pair = [first, second] as const;
			const fit = fitBodySpan(pair, mode, maxSpanM);
			return typeof fit === 'string' ? [] : [{ pair, run: fit.run }];
		})
	);
	const ordered = candidates.sort((a, b) => a.run - b.run);
	for (const {
		pair: [a, b]
	} of ordered) {
		const params = { mode, ends: [readPortRef(a), readPortRef(b)], maxSpanM } as const;
		if (typeof buildBodySpan([a, b], params, materials) !== 'string') return params;
	}
}

/** True for convex, outward-faced body material supported by the clearance solver. */
export function validateSpanSolid({ facesM }: SinkSolid) {
	const points = facesM.flat();
	return facesM.every((face) => {
		const normal = unitVector(readLoopAreaVector(face));
		return points.every(
			(point) => dotProduct(displacement(face[0], point), normal) <= spanStock.toleranceM
		);
	});
}
