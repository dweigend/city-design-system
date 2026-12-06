import { bodyAlignment } from '../../domain/module-body';
import { defaults } from '../../../config/variant-acceptance';
import {
	crossProduct,
	displacement,
	isSimpleRing,
	isSegmentIntersection,
	length,
	type Vec2
} from '../../core/geometry';
import { measureCirculation } from './circulation';
import { faceKey, failed, near, type Measurements } from './context';
import {
	clips,
	edges,
	insideOrOn,
	plane,
	regionGap,
	ringGap,
	section,
	segmentGap
} from './measurement-geometry';
import type { AcceptanceFailure } from './types';

function datums({ input, openings, bodyFaces }: Measurements) {
	const elevations = Object.values(input.storeysM).filter(Number.isFinite);
	return [
		...(input.landings ?? []).flatMap(({ door, port, level }) => {
			const opening = openings.find(({ id }) => id === door);
			if (
				opening?.kind !== 'door' ||
				opening.host.body !== port.module ||
				opening.host.face !== port.socket
			)
				return [failed('L1', [door], 'Expected landing has no door on its declared socket')];
			return input.geometry.datums.some(
				(datum) => datum.body === port.module && datum.level === level
			)
				? []
				: [failed('L1', [door], 'Expected landing has no published datum')];
		}),
		...input.geometry.datums.flatMap(({ body, level, elevationM }) => {
			const intended = input.storeysM[level];
			const offset = Math.abs(elevationM - intended);
			return bodyFaces.has(body) &&
				Number.isFinite(intended) &&
				near(offset, /* Exact arithmetic: Zero datum offset represents exact alignment. */ 0)
				? []
				: [failed('L1', [body, String(level)], 'Elevation misses its storey datum', offset)];
		}),
		...openings.flatMap(({ id, kind, rimM }) => {
			if (kind !== 'door') return [];
			const height = Math.min(...rimM.map((point) => point[2]));
			const intended = input.landings?.find(({ door }) => door === id)?.elevationM;
			if (input.landings && intended === undefined)
				return [failed('L1', [id], 'Door has no declared landing')];
			const offset =
				intended === undefined
					? Math.min(...elevations.map((datum) => Math.abs(height - datum)))
					: Math.abs(height - intended);
			return near(
				offset,
				/* Exact arithmetic: Zero threshold offset represents exact alignment. */ 0
			)
				? []
				: [failed('L1', [id], 'Door threshold misses its storey datum', offset)];
		})
	];
}

function margins(context: Measurements, landedDoors: ReadonlySet<string>) {
	return context.openings.flatMap((opening) => {
		const { id, host, plane: face, hostBoundary, rimM } = opening;
		if (!face || !hostBoundary)
			return [failed('L2', [id], 'Opening has no resolved host boundary')];
		const outline = hostBoundary.map(face.project);
		const rim = rimM.map(face.project);
		const tolerance = defaults.geometryToleranceM;
		if (!isSimpleRing(rim) || rimM.some((point) => Math.abs(face.depth(point)) > tolerance))
			return [failed('L2', [id], 'Opening rim is degenerate or off its host plane')];
		const minimum = defaults.openingEdgeMarginM - tolerance;
		const floor = Math.min(...rimM.map((point) => point[2]));
		const failures = edges(outline).flatMap(([a, b], index) => {
			const [from, to] = edges(hostBoundary)[index];
			if (landedDoors.has(id) && near(from[2], floor) && near(to[2], floor)) return [];
			const clearance = Math.min(...edges(rim).map(([c, d]) => segmentGap(a, b, c, d)));
			return clearance >= minimum
				? []
				: [
						failed(
							'L2',
							[id, faceKey(host), String(index)],
							'Opening is too close to a host edge',
							clearance
						)
					];
		});
		if (rim.some((point) => !insideOrOn(point, outline, tolerance))) {
			failures.push(failed('L2', [id, faceKey(host)], 'Opening extends outside its host boundary'));
		}
		const gapByBody = new Map<string, number>();
		const landingSpans = new Set(
			context.input.geometry.links.flatMap(({ id, role, ends }) =>
				role !== 'support' &&
				landedDoors.has(opening.id) &&
				ends.some(({ module, socket }) => module === host.body && socket === host.face)
					? [id]
					: []
			)
		);
		const declaredGuests = new Set(
			context.input.operations.flatMap((operation) =>
				(operation.kind === 'pierce' && operation.openings.includes(id)) ||
				(operation.kind === 'insert-intent' &&
					operation.mode === 'pierce' &&
					opening.group === operation.id)
					? [operation.guest]
					: []
			)
		);
		for (const solid of context.solids) {
			if (
				solid.body === host.body ||
				declaredGuests.has(solid.body) ||
				landingSpans.has(solid.body)
			)
				continue;
			const cut = section(solid, face);
			const gap = regionGap(rim, cut);
			if (gap < minimum)
				gapByBody.set(solid.body, Math.min(gap, gapByBody.get(solid.body) ?? Infinity));
		}
		return [
			...failures,
			...[...gapByBody].map(([body, gap]) =>
				failed('L2', [id, body], 'Opening is too close to neighboring material', gap)
			)
		];
	});
}

function axes({ openings }: Measurements) {
	return openings.flatMap(({ id, center, plane: host, bayAxisM: [from, to] }) => {
		const axis = displacement(from, to);
		const span = length(axis);
		if (span <= defaults.geometryToleranceM)
			return [failed('L3', [id], 'Bay axis has no direction')];
		if (
			host &&
			(!near(
				host.depth(from),
				/* Exact arithmetic: A point in the host plane has zero signed depth. */ 0
			) ||
				!near(
					host.depth(to),
					/* Exact arithmetic: A point in the host plane has zero signed depth. */ 0
				))
		)
			return [failed('L3', [id], 'Bay axis leaves its host plane')];
		const error = length(crossProduct(displacement(from, center), axis)) / span;
		return near(error, /* Exact arithmetic: Zero bay-axis error represents exact alignment. */ 0)
			? []
			: [failed('L3', [id], 'Opening center misses its bay axis', error)];
	});
}

function isNearMiss(offset: number) {
	return offset > bodyAlignment.positionToleranceM && offset < bodyAlignment.readableOffsetM;
}

function faceOffsets({ input }: Measurements) {
	const seats = new Map(
		input.geometry.links
			.filter(({ role }) => role === 'support')
			.map(({ id, ends: [seat] }) => [id, seat.module])
	);
	const joins = (a: string, b: string) => seats.get(a) === b || seats.get(b) === a;
	const faces = input.geometry.faces
		.filter(
			({ role }) => role === 'exterior' || role === 'shell' || role === 'span' || role === 'support'
		)
		.map((face) => ({ face, local: plane(face.outerM) }));
	return faces.flatMap(({ face: a, local }, index) =>
		faces.slice(index + 1).flatMap(({ face: b, local: peer }) => {
			if (
				a.parent === b.parent ||
				joins(a.parent, b.parent) ||
				length(crossProduct(local.normal, peer.normal)) > defaults.parallelTolerance
			)
				return [];
			const offset = Math.abs(local.depth(b.outerM[0]));
			return isNearMiss(offset) &&
				regionGap(a.outerM.map(local.project), b.outerM.map(local.project)) <
					bodyAlignment.readableOffsetM
				? [
						failed(
							'L5',
							[faceKey(a.id), faceKey(b.id)],
							'Parallel faces are neither flush nor clearly offset',
							offset
						)
					]
				: [];
		})
	);
}

function openingsIntersect(a: readonly Vec2[], b: readonly Vec2[]) {
	return (
		a.some((point) =>
			insideOrOn(point, b, /* Exact arithmetic: Exact containment includes the rim boundary. */ 0)
		) ||
		b.some((point) =>
			insideOrOn(point, a, /* Exact arithmetic: Exact containment includes the rim boundary. */ 0)
		) ||
		edges(a).some(([p, q]) => edges(b).some(([s, t]) => isSegmentIntersection(p, q, s, t)))
	);
}

function openingJoints({ openings }: Measurements) {
	return openings.flatMap((a, index) =>
		openings.slice(index + 1).flatMap((b) => {
			if (!a.plane || !b.plane || faceKey(a.host) !== faceKey(b.host)) return [];
			const first = a.rimM.map(a.plane.project);
			const second = b.rimM.map(a.plane.project);
			if (openingsIntersect(first, second))
				return [failed('clipping', [a.id, b.id], 'Opening rims intersect on the same host face')];
			const gap = ringGap(first, second);
			return isNearMiss(gap)
				? [failed('L5', [a.id, b.id], 'Nearby opening rims leave an unreadable strip of wall', gap)]
				: [];
		})
	);
}

function loadPaths({ input, bodyFaces, hasFoundation, isFounded }: Measurements) {
	const failures: AcceptanceFailure[] = [];
	if (!hasFoundation)
		failures.push(failed('L6', [], 'Bearing graph has missing or unaccounted foundation contacts'));
	if (!input.gravity.balanced)
		failures.push(failed('L6', [], 'Gravity reactions do not balance the applied load'));
	for (const rejected of input.gravity.rejectedTransfers ?? [])
		failures.push(failed('L6', [rejected.id], 'Gravity rejected a load transfer'));
	for (const body of bodyFaces.keys()) {
		const joints = Object.hasOwn(input.bear.bodyJoints, body) ? input.bear.bodyJoints[body] : [];
		if (!joints.length || joints.some((joint) => !isFounded(joint)))
			failures.push(failed('L6', [body], 'Body has a bearing without a path to a foundation'));
	}
	return failures;
}

function materialClips({ solids, bodyFaces }: Measurements) {
	const measuredBodies = new Set(solids.map(({ body }) => body));
	const failures = [...bodyFaces.keys()].flatMap((body) =>
		measuredBodies.has(body)
			? []
			: [failed('clipping', [body], 'Body has no post-cut material to measure')]
	);
	const seen = new Set<string>();
	for (const [index, a] of solids.entries()) {
		for (const b of solids.slice(index + 1)) {
			if (a.body === b.body) continue;
			const key = JSON.stringify([a.body, b.body].sort());
			if (seen.has(key) || !clips(a, b)) continue;
			seen.add(key);
			failures.push(
				failed('clipping', [a.body, b.body], 'Occupied material overlaps outside the resolved cuts')
			);
		}
	}
	return failures;
}

export function hardInvariants(context: Measurements) {
	const circulation = measureCirculation(context);
	return [
		...datums(context),
		...margins(context, circulation.landedDoors),
		...axes(context),
		...faceOffsets(context),
		...openingJoints(context),
		...loadPaths(context),
		...circulation.failures,
		...materialClips(context)
	];
}
