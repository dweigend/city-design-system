import { bodyAlignment } from '../../domain/module-body';
import { scaled, sum, type Vec3 } from '../../core/geometry';
import type { BodyFaceRef } from '../../domain/module-body';
import { plane, prepareSolid } from './measurement-geometry';
import type { AcceptanceInput, AcceptanceFailure } from './types';

export const faceKey = ({ body, face }: BodyFaceRef) => JSON.stringify([body, face]);

export function measureInput(input: AcceptanceInput) {
	const { geometry } = input;
	const faces = new Map(geometry.faces.map((face) => [faceKey(face.id), face]));
	const originals = new Map(
		input.hostBoundaries?.map(({ face, outerM }) => [faceKey(face), outerM])
	);
	const bodyFaces = new Map<string, (typeof geometry.faces)[number][]>();
	for (const face of geometry.faces) {
		const group = bodyFaces.get(face.parent) ?? [];
		group.push(face);
		bodyFaces.set(face.parent, group);
	}
	const solids = input.solids.map(prepareSolid);
	const zero = /* Exact arithmetic: origin for summing the rim vertices. */ 0;
	const openings = geometry.openings.map((opening) => {
		const key = faceKey(opening.host);
		const envelope =
			originals.get(key) ??
			faces.get(key)?.outerM ??
			geometry.faces.find((face) => faceKey(face.source) === key)?.outerM;
		return {
			...opening,
			hostBoundary: envelope,
			plane: envelope && plane(envelope),
			center: scaled(
				opening.rimM.reduce((total, point) => sum(total, point), [zero, zero, zero] as Vec3),
				1 / opening.rimM.length
			)
		};
	});
	const joints = new Map(input.bear.graph.joints.map((joint) => [joint.id, joint]));
	const loose = new Set(input.gravity.unsupported);
	const foundation = new Set(input.bear.foundationJoints);
	const reactions = new Set(input.gravity.reactions.map(({ joint }) => joint));
	const validFoundation = (id: string) => {
		const joint = joints.get(id);
		return joint !== undefined && joint.support !== 'free' && !loose.has(id) && reactions.has(id);
	};
	const hasFoundation =
		foundation.size > 0 &&
		[...foundation].every(validFoundation) &&
		[...joints.values()].every(({ id, support }) => support === 'free' || foundation.has(id));
	const isFounded = (id: string) => hasFoundation && joints.has(id) && !loose.has(id);
	return { input, faces, bodyFaces, solids, openings, hasFoundation, isFounded };
}

export type Measurements = ReturnType<typeof measureInput>;

export function failed(
	rule: string,
	subjects: readonly string[],
	message: string,
	measured?: number
): AcceptanceFailure {
	return {
		rule,
		subjects,
		message,
		...(measured !== undefined && Number.isFinite(measured) ? { measured } : {})
	};
}

export const near = (a: number, b: number) => Math.abs(a - b) <= bodyAlignment.positionToleranceM;
