import type { HouseHandle } from '#lib/catalog';
import type { HouseResult, PartReading } from '$lib/world/house';

/** Part kinds the inspector can add as a sample, each with one fixed type. */
export const sampleKinds = ['mass', 'cut', 'shell', 'frame', 'dress', 'pose'] as const;
export type SampleKind = (typeof sampleKinds)[number];

/** Adds one sample user part on the house's first body, or on the whole house without bodies. */
export function addSamplePart(house: HouseHandle, kind: SampleKind) {
	const body = house.read().parts.find((reading) => reading.part.kind === 'mass')?.body;
	const on = body ? { on: body } : {};
	switch (kind) {
		case 'mass':
			return house.add('mass', { type: 'box', role: 'wing', ...on });
		case 'cut':
			return house.add('cut', { type: 'loggia', story: 2, ...on });
		case 'shell':
			return house.add('shell', { type: 'band', ...on });
		case 'frame':
			return house.add('frame', { type: 'grid', ...on });
		case 'dress':
			return house.add('dress', { type: 'planting', ...on });
		case 'pose':
			return house.add('pose', { type: 'turn', yaw: Math.PI / 8, ...on });
	}
}

/** One row of the parts list: base or user part, its target and applied or skipped status. */
export function readPartRow(reading: PartReading, index: number) {
	const { part } = reading;
	const id = 'id' in part ? part.id : undefined;
	const on = part.options.on;
	return {
		key: id ?? `base-${index}`,
		id,
		label: id ?? reading.body ?? `${part.kind} ${index + 1}`,
		kind: part.kind,
		type: part.options.type,
		target: typeof on === 'string' ? on : 'house',
		status: reading.status,
		reason: reading.status === 'skipped' ? reading.reason : undefined
	};
}

/** Key figures and the structural verdict of a house reading. */
export function readFigures({ figures, checks }: HouseResult) {
	const { unsupportedBodies, forceBalance } = checks;
	return {
		bodyCount: figures.bodyCount,
		heightM: figures.heightM,
		stories: figures.stories,
		totalLoadKN: figures.totalLoadKN,
		applied: figures.appliedPartCount,
		skipped: figures.skippedPartCount,
		structurePasses: unsupportedBodies.length === 0 && forceBalance.conserved
	};
}
