import { defaults } from '../../../config/variant-acceptance';
import { encodeKey } from '../../core/ref';
import type { BodyFaceRef } from '../../domain/module-body';
import { faceKey, failed, type Measurements } from './context';
import { pierce } from './pierce-presence';
import { measureAnchorDepth, sink } from './sink-presence';
import type { PresenceOperation } from './types';

type InsertIntent = Extract<PresenceOperation, { kind: 'insert-intent' }>;

function matchesHosts(
	expected: readonly BodyFaceRef[],
	measured: readonly Readonly<{ face: BodyFaceRef }>[]
) {
	return (
		expected.length === measured.length &&
		expected.every((face, index) => faceKey(face) === faceKey(measured[index].face))
	);
}

export function checkInsertIntent(intent: InsertIntent, context: Measurements) {
	const { id, guest, hosts, depthM, mode, shell } = intent;
	const { geometry } = context.input;
	const missing = () => [
		failed(
			`presence:${mode}`,
			[id, guest],
			'Expected insert has no matching guest, hosts or openings'
		)
	];
	if (mode === 'sink') {
		const evidence = geometry.sinks?.find((entry) => entry.id === id);
		if (!evidence || evidence.guest !== guest || !matchesHosts(hosts, evidence.entryFaces))
			return missing();
		return sink({ ...evidence, kind: 'sink', depthM }, context);
	}
	const evidence = geometry.pierces?.find((entry) => entry.id === id);
	const plates = hosts.filter(({ body }) => body === shell);
	const anchors = hosts.filter(({ body }) => body !== shell);
	const openings = plates.map(({ body, face }) => encodeKey([id, body, face]));
	if (
		!evidence ||
		!shell ||
		evidence.guest !== guest ||
		evidence.shell !== shell ||
		!matchesHosts(anchors, evidence.anchors) ||
		openings.length !== evidence.openings.length ||
		!openings.every((openingId, index) => {
			const opening = geometry.openings.find(({ id }) => id === openingId);
			return (
				evidence.openings[index] === openingId &&
				opening?.group === id &&
				faceKey(opening.host) === faceKey(plates[index])
			);
		})
	)
		return missing();
	const failures = pierce({ ...evidence, kind: 'pierce', openings }, context);
	const guests = context.solids.filter(({ body }) => body === guest);
	for (const [index, { face, outerM }] of evidence.anchors.entries()) {
		const measured = measureAnchorDepth(
			outerM,
			evidence.envelopes.filter(({ body }) => body === face.body),
			guests
		);
		const tolerance = defaults.geometryToleranceM;
		if (measured <= tolerance || (index === 0 && measured < depthM - tolerance))
			failures.push(
				failed(
					'presence:pierce',
					[id, guest, faceKey(face)],
					'Pierce guest falls short of its anchor depth',
					measured
				)
			);
	}
	return failures;
}

export function checkPiercePolicy(
	{ id, required, guests }: Extract<PresenceOperation, { kind: 'pierce-policy' }>,
	{ input }: Measurements
) {
	const intended = input.operations.filter(
		(op): op is InsertIntent => op.kind === 'insert-intent' && op.mode === 'pierce'
	);
	const measured = input.geometry.openings.filter(({ kind }) => kind === 'pierce');
	const matchesSelection =
		guests?.every((guest) => intended.some((op) => op.guest === guest)) ?? true;
	const allDeclared = measured.every(({ id: opening }) =>
		intended.some(({ id, shell, hosts }) =>
			hosts.some(({ body, face }) => body === shell && encodeKey([id, body, face]) === opening)
		)
	);
	return !!intended.length === required &&
		!!measured.length === required &&
		matchesSelection &&
		allDeclared
		? []
		: [
				failed(
					'presence:pierce',
					[id],
					required
						? 'Expected pierce selection has no matching measured openings'
						: 'Control must have no pierce'
				)
			];
}
