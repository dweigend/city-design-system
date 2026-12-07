import { defaults } from '../../../config/variant-acceptance';
import {
	crossProduct,
	displacement,
	dotProduct,
	interpolation,
	measurePolygon,
	scaled,
	sum,
	unitVector,
	type Vec3
} from '../../core/geometry';
import { faceKey, failed, type Measurements } from './context';
import {
	clips,
	edges,
	insideOrOn,
	plane,
	ringGap,
	sameBoundary,
	section
} from './measurement-geometry';
import type { AcceptanceFailure, PresenceOperation } from './types';

type Pierce = Extract<PresenceOperation, { kind: 'pierce' }>;
type Opening = Measurements['openings'][number];
type Solid = Measurements['solids'][number];

const rule = 'presence:pierce';
const tolerance = defaults.geometryToleranceM;
const flip = /* Exact arithmetic: reverses a direction. */ -1;

function inside(point: Vec3, solid: Solid) {
	return solid.facesM.every((face) => plane(face).depth(point) <= tolerance);
}

/** The host plate face carries a hole whose boundary is the opening rim, on the exit plane. */
function hasCut(opening: Opening, context: Measurements) {
	const exit = opening.plane;
	if (!exit) return false;
	const rim = opening.rimM.map(exit.project);
	const key = faceKey(opening.host);
	return (context.bodyFaces.get(opening.host.body) ?? []).some(
		(face) =>
			(faceKey(face.id) === key || faceKey(face.source) === key) &&
			face.outerM.every((point) => Math.abs(exit.depth(point)) <= tolerance) &&
			face.holesM.some(
				(hole) =>
					hole.every((point) => Math.abs(exit.depth(point)) <= tolerance) &&
					sameBoundary(hole.map(exit.project), rim)
			)
	);
}

/** The guest solid that crosses the exit plane inside the rim with the most reach to spare, and
 * its own reach outside and inside: one continuous solid must pass through the opening. */
function crossing(opening: Opening, guests: readonly Solid[]) {
	const exit = opening.plane;
	if (!exit) return undefined;
	const rim = opening.rimM.map(exit.project);
	const reaches = guests.flatMap((solid) => {
		const depths = solid.points.map(exit.depth);
		const cut = section(solid, exit);
		if (measurePolygon(cut).area <= tolerance ** 2) return [];
		if (!cut.every((point) => insideOrOn(point, rim, tolerance))) return [];
		return [{ outside: Math.max(...depths), inside: -Math.min(...depths) }];
	});
	if (!reaches.length) return undefined;
	const slack = ({ outside, inside }: (typeof reaches)[number]) =>
		Math.min(outside - defaults.pierceProtrusionM, inside - defaults.pierceContinueM);
	return reaches.toSorted((a, b) => slack(b) - slack(a))[0];
}

/** Probes just inside every rim edge, a little outside and a little inside the exit plane. Each
 * probe lies within the cut, so only a collar can fill it: together they close the frame. */
function collarCloses(opening: Opening, shell: readonly Solid[]) {
	const exit = opening.plane;
	if (!exit) return false;
	const probe = defaults.pierceCollarProbeM;
	return edges(opening.rimM).every(([a, b]) => {
		const along = unitVector(displacement(a, b));
		let inward = crossProduct(exit.normal, along);
		if (dotProduct(inward, displacement(a, opening.center)) < 0) inward = scaled(inward, flip);
		return defaults.pierceCollarSamples.every((fraction) => {
			const point = sum(interpolation(a, b, fraction), scaled(inward, probe));
			return [probe, -probe].every((offset) => {
				const probed = sum(point, scaled(exit.normal, offset));
				return shell.some((solid) => inside(probed, solid));
			});
		});
	});
}

function margins(opening: Opening, context: Measurements, pierce: Pierce): AcceptanceFailure[] {
	const exit = opening.plane;
	if (!exit || !opening.hostBoundary)
		return [failed(rule, [pierce.id, opening.id], 'Pierce opening has no host plate')];
	const rim = opening.rimM.map(exit.project);
	const outline = opening.hostBoundary.map(exit.project);
	const corner = ringGap(rim, outline);
	const failures =
		corner >= defaults.pierceCornerMarginM
			? []
			: [failed(rule, [pierce.id, opening.id], 'Pierce opening crowds the plate edge', corner)];
	for (const other of context.openings) {
		if (
			other.id === opening.id ||
			other.kind !== 'pierce' ||
			faceKey(other.host) !== faceKey(opening.host)
		)
			continue;
		const gap = ringGap(rim, other.rimM.map(exit.project));
		if (gap < defaults.pierceOpeningSpacingM && opening.id < other.id)
			failures.push(
				failed(rule, [pierce.id, opening.id, other.id], 'Pierce openings crowd each other', gap)
			);
	}
	return failures;
}

/** FORM-15 pierce: every declared opening is a real cut through the shell plate, the guest passes
 * through it without touching shell material, protrudes outside and continues inside into the
 * body that anchors it, a collar closes around the cut, and the opening keeps its corner margin
 * and its gap to the other openings on the plate. */
export function pierce(operation: Pierce, context: Measurements): AcceptanceFailure[] {
	const { id, guest, shell, openings, envelopes } = operation;
	if (!openings.length) return [failed(rule, [id], 'Pierce declares no exit openings')];
	const guests = context.solids.filter(({ body }) => body === guest);
	const shellSolids = context.solids.filter(({ body }) => body === shell);
	const failures: AcceptanceFailure[] = [];
	if (!guests.length || !shellSolids.length)
		return [failed(rule, [id], 'Pierce guest or shell has no measured material')];
	if (guests.some((a) => shellSolids.some((b) => clips(a, b))))
		failures.push(failed(rule, [id, guest, shell], 'Guest touches shell material outside its cut'));
	const anchored = guests.some(({ points }) =>
		envelopes.some(({ facesM }) => points.some((point) => strictlyWithin(point, facesM)))
	);
	if (!anchored)
		failures.push(failed(rule, [id, guest], 'Guest does not continue into its anchoring body'));
	for (const openingId of openings) {
		const opening = context.openings.find((candidate) => candidate.id === openingId);
		if (!opening || opening.kind !== 'pierce' || opening.host.body !== shell) {
			failures.push(failed(rule, [id, openingId], 'Pierce has no resolved exit opening'));
			continue;
		}
		if (!hasCut(opening, context))
			failures.push(failed(rule, [id, openingId], 'Shell plate has no cut for the opening'));
		const reach = crossing(opening, guests);
		if (!reach)
			failures.push(failed(rule, [id, openingId], 'Guest does not pass through the opening'));
		else {
			if (reach.outside < defaults.pierceProtrusionM)
				failures.push(
					failed(rule, [id, openingId], 'Guest protrusion past the cut falls short', reach.outside)
				);
			if (reach.inside < defaults.pierceContinueM)
				failures.push(
					failed(rule, [id, openingId], 'Guest does not continue inside the shell', reach.inside)
				);
		}
		if (!collarCloses(opening, shellSolids))
			failures.push(failed(rule, [id, openingId], 'Collar does not close around the opening'));
		failures.push(...margins(opening, context, operation));
	}
	return failures;
}

/** Whether a point lies strictly inside a closed convex envelope, past the tolerance. */
function strictlyWithin(point: Vec3, facesM: readonly (readonly Vec3[])[]) {
	return facesM.every((face) => plane(face).depth(point) < -tolerance);
}
