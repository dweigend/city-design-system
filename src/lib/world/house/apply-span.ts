import type { Vec3 } from '../../core/geometry';
import { readPortRef } from '../../domain/module-body';
import type { PortPair } from '../../domain/module-connection';
import { buildBodySpan } from '../architecture-connections';
import { intersectsBody, readBodySolids } from './body-collision';
import { readPlacedBodies, type BodyRegistry, type SpanContact } from './body-state';
import type { HouseSpanGeometry, SkipReason, SpanOptions } from './contract';
import { fitHouseRamp } from './span-ramp';
import type { ResolvedTarget } from './targets';

type SpanFit = Readonly<{
	contacts: readonly [Vec3, Vec3];
	faces: HouseSpanGeometry['faces'];
}>;

function readStockMaterials(entries: BodyRegistry) {
	return readPlacedBodies(entries).flatMap((placed) =>
		readBodySolids(placed).map((facesM) => ({ body: placed.id, facesM }))
	);
}

function hasBlockedClearance(entries: BodyRegistry, clearance: HouseSpanGeometry['faces']) {
	return readPlacedBodies(entries).some((placed) => intersectsBody(clearance, placed));
}

function fitStockSpan(
	ports: PortPair,
	options: SpanOptions,
	entries: BodyRegistry
): SpanFit | SkipReason {
	const { type, maxSpanM, widthM, clearanceM } = options;
	if (type === 'ramp') return 'no-fit';
	const ends = [readPortRef(ports[0]), readPortRef(ports[1])] as const;
	const fit = buildBodySpan(
		ports,
		{ mode: type, ends, maxSpanM, widthM, clearanceM },
		readStockMaterials(entries)
	);
	if (typeof fit === 'string')
		return fit.startsWith('Span clearance blocked') ? 'collision' : 'no-fit';
	return { contacts: fit.contacts, faces: fit.material.flatMap(({ facesM }) => facesM) };
}

function fitSpan(
	ports: PortPair,
	options: SpanOptions,
	entries: BodyRegistry
): SpanFit | SkipReason {
	if (options.type !== 'ramp') return fitStockSpan(ports, options, entries);
	const fit = fitHouseRamp(ports, options);
	if (!fit) return 'no-fit';
	if (hasBlockedClearance(entries, fit.clearance)) return 'collision';
	return fit;
}

export function applySpan(
	[from, to]: readonly [ResolvedTarget, ResolvedTarget],
	options: SpanOptions,
	entries: BodyRegistry,
	id: string
): { span: HouseSpanGeometry; contact: SpanContact } | SkipReason {
	if (!from.port || !to.port) return 'missing-target';
	const fit = fitSpan([from.port, to.port], options, entries);
	if (typeof fit === 'string') return fit;
	return {
		span: {
			id,
			type: options.type,
			from: options.from,
			to: options.to,
			slot: 'span',
			faces: fit.faces
		},
		contact: {
			id,
			from: from.body,
			to: to.body,
			contacts: fit.contacts,
			ends: [readPortRef(from.port), readPortRef(to.port)]
		}
	};
}
