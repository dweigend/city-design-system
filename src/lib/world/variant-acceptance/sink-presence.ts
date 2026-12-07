import { defaults } from '../../../config/variant-acceptance';
import { measurePolygon, scaled, sum, type Vec2, type Vec3 } from '../../core/geometry';
import { faceKey, failed, type Measurements } from './context';
import { clips, insideOrOn, plane, prepareSolid, section } from './measurement-geometry';
import type { AcceptanceSolid, PresenceOperation } from './types';

const tolerance = defaults.geometryToleranceM;
const midpoint = /* Exact arithmetic: midpoint weight. */ 0.5;
const rule = 'presence:sink';
const exact = /* Exact arithmetic: sample centres require no containment padding. */ 0;

function centers(values: readonly number[]) {
	const ordered = [...new Set(values)].sort((a, b) => a - b);
	return ordered
		.slice(1)
		.flatMap((value, i) =>
			value - ordered[i] > tolerance ? [(value + ordered[i]) * midpoint] : []
		);
}

function hidesMaterial(
	face: Measurements['input']['geometry']['faces'][number],
	solids: Measurements['solids']
) {
	const local = plane(face.outerM);
	const outline = face.outerM.map(local.project);
	const holes = face.holesM.map((hole) => hole.map(local.project));
	const offset = scaled(local.normal, tolerance + tolerance);
	const outward = plane(face.outerM.map((point) => sum(point, offset)));
	return solids.some((solid) => {
		const crossSection = section(solid, outward);
		if (measurePolygon(crossSection).area <= tolerance ** 2) return false;
		const vertices = [...outline, ...holes.flat(), ...crossSection];
		return centers(vertices.map(([x]) => x)).some((x) =>
			centers(vertices.map(([, y]) => y)).some((y) => {
				const point: Vec2 = [x, y];
				return (
					insideOrOn(point, outline, exact) &&
					holes.every((hole) => !insideOrOn(point, hole, exact)) &&
					insideOrOn(point, crossSection, exact)
				);
			})
		);
	});
}

/** Measures penetration of the guest through a declared entry and into its uncut host. */
export function measureAnchorDepth(
	outerM: readonly Vec3[],
	envelopes: readonly AcceptanceSolid[],
	guests: Measurements['solids']
) {
	const entry = plane(outerM);
	const hosts = envelopes.map(prepareSolid);
	return Math.max(
		0,
		...guests.flatMap((solid) => {
			if (!hosts.some((host) => clips(solid, host))) return [];
			const depths = solid.points.map(entry.depth);
			const crossSection = section(solid, entry);
			if (Math.max(...depths) <= tolerance || measurePolygon(crossSection).area <= tolerance ** 2)
				return [];
			return [-Math.min(...depths)];
		})
	);
}

export function sink(
	{ id, guest, entryFaces, envelopes, depthM }: Extract<PresenceOperation, { kind: 'sink' }>,
	{ input, solids }: Measurements
) {
	const guests = solids.filter(({ body }) => body === guest);
	if (!entryFaces.length || !Number.isFinite(depthM) || depthM <= tolerance)
		return [failed(rule, [id], 'Sink has no measurable entries or requested depth')];
	const failures = entryFaces.flatMap(({ face, outerM }, index) => {
		const measured = measureAnchorDepth(
			outerM,
			envelopes.filter(({ body }) => body === face.body),
			guests
		);
		const remnants = solids.filter(({ body }) => body === face.body);
		const hasPocket =
			remnants.length > 0 &&
			remnants.every((remnant) => guests.every((solid) => !clips(remnant, solid)));
		// Only the primary face fixes the guest pose. A stepped secondary host must still intersect it.
		return hasPocket && measured > tolerance && (index > 0 || measured >= depthM - tolerance)
			? []
			: [
					failed(
						rule,
						[id, guest, faceKey(face)],
						'Guest misses requested depth or has no pocket',
						measured
					)
				];
	});
	const participants = new Set([guest, ...entryFaces.map(({ face }) => face.body)]);
	for (const face of input.geometry.faces) {
		if (participants.has(face.parent) && hidesMaterial(face, solids))
			failures.push(
				failed(rule, [id, faceKey(face.id)], 'Resolved face lies inside occupied material')
			);
	}
	return failures;
}
