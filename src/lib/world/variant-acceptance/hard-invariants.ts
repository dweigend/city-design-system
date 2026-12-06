import { bodyAlignment } from '../../domain/module-body';
import { defaults } from '../../../config/variant-acceptance';
import {
	crossProduct,
	displacement,
	isSegmentIntersection,
	length,
	type Vec2
} from '../../core/geometry';
import { measureCirculation } from './circulation';
import { measureOpeningMargins } from './opening-margins';
import { measureDatums } from './storey-datums';
import { faceKey, failed, near, type Measurements } from './context';
import { clips, edges, insideOrOn, plane, regionGap, ringGap } from './measurement-geometry';
import type { AcceptanceFailure } from './types';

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
		...measureDatums(context),
		...measureOpeningMargins(context, circulation.landedDoors),
		...axes(context),
		...faceOffsets(context),
		...openingJoints(context),
		...loadPaths(context),
		...circulation.failures,
		...materialClips(context)
	];
}
