import type { Vec3 } from '../../core/geometry';
import { readPortRef } from '../../domain/module-body';
import {
	buildSpanStock,
	hasSpanOverlap,
	readConnectionKey,
	type PortPair
} from '../../domain/module-connection';
import { accessDeckThicknessM, readStairTreads } from '../../domain/movement-network';
import { intersectsBody, readBodySolids } from './body-collision';
import {
	readPlacedBodies,
	type BodyRegistry,
	type BodyState,
	type SpanContact
} from './body-state';
import type { HouseSpanGeometry, SkipReason, SpanOptions } from './contract';
import { fitHouseRamp } from './span-ramp';
import type { ResolvedTarget } from './targets';

type SpanFit = Readonly<{
	contacts: readonly [Vec3, Vec3];
	seats: readonly Vec3[];
	material: SpanContact['material'];
	clearance: SpanContact['clearance'];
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
	const fit = buildSpanStock(
		ports,
		{ mode: type, maxSpanM, widthM, clearanceM },
		readStockMaterials(entries),
		{ thicknessM: accessDeckThicknessM, readTreads: readStairTreads }
	);

	if (typeof fit === 'string')
		return fit.startsWith('Span clearance blocked') ? 'collision' : 'no-fit';
	return {
		contacts: fit.contacts,
		seats: fit.seats,
		clearance: fit.clearance,
		material: fit.pieces
	};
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
	return { ...fit, clearance: [fit.clearance], material: [fit.faces] };
}

function overlapsSpan(candidate: SpanFit, existing: SpanContact) {
	const overlaps = (pieces: SpanFit['material'], volumes: SpanFit['clearance']) =>
		pieces.some((piece) => volumes.some((volume) => hasSpanOverlap(piece, volume)));
	return (
		overlaps(candidate.material, existing.material) ||
		overlaps(candidate.material, existing.clearance) ||
		overlaps(existing.material, candidate.clearance)
	);
}

export function applySpan(
	[from, to]: readonly [ResolvedTarget, ResolvedTarget],
	options: SpanOptions,
	{ entries, spanContacts }: BodyState,
	id: string
): { span: HouseSpanGeometry; contact: SpanContact } | SkipReason {
	if (!from.port || !to.port) return 'missing-target';
	const ends = [readPortRef(from.port), readPortRef(to.port)] as const;
	const key = readConnectionKey(ends);
	if (spanContacts.some((span) => span.key === key)) return 'collision';
	const fit = fitSpan([from.port, to.port], options, entries);
	if (typeof fit === 'string') return fit;
	if (spanContacts.some((span) => overlapsSpan(fit, span))) return 'collision';
	return {
		span: {
			id,
			type: options.type,
			from: options.from,
			to: options.to,
			slot: 'span',
			faces: fit.material.flat()
		},
		contact: {
			id,
			from: from.body,
			to: to.body,
			contacts: fit.contacts,
			seats: fit.seats,
			material: fit.material,
			clearance: fit.clearance,
			key,
			ends
		}
	};
}
