import { isFiniteVector, type Vec3 } from '../../core/geometry';

export type SurfaceSample = Readonly<{
	id: string;
	position: Vec3;
	neighborIds: readonly string[];
	light: number;
	moisture: number;
	exposure: number;
}>;

function surfaceError(
	code: 'invalid-surface-sample' | 'invalid-surface-link',
	message: string
): RangeError {
	return Object.assign(new RangeError(message), { code });
}

function isWeight(value: number): boolean {
	return Number.isFinite(value) && value >= 0 && value <= 1;
}

function readSampleLinks(sample: SurfaceSample): ReadonlySet<string> {
	if (
		!sample ||
		typeof sample.id !== 'string' ||
		!sample.id.trim() ||
		!isFiniteVector(sample.position, 3) ||
		![sample.light, sample.moisture, sample.exposure].every(isWeight) ||
		!Array.isArray(sample.neighborIds)
	) {
		throw surfaceError(
			'invalid-surface-sample',
			'Expected a named finite surface sample with unit weights'
		);
	}
	const links = new Set<string>(sample.neighborIds);
	if (links.has(sample.id) || links.size !== sample.neighborIds.length) {
		throw surfaceError('invalid-surface-link', `Self or duplicate link at "${sample.id}"`);
	}
	return links;
}

export function readSurface(samples: readonly SurfaceSample[]): ReadonlyMap<string, SurfaceSample> {
	const samplesById = new Map<string, SurfaceSample>();
	const linksById = new Map<string, ReadonlySet<string>>();
	for (const sample of samples) {
		const links = readSampleLinks(sample);
		if (samplesById.has(sample.id))
			throw surfaceError('invalid-surface-sample', `Duplicate sample "${sample.id}"`);
		samplesById.set(sample.id, sample);
		linksById.set(sample.id, links);
	}
	for (const { id, position, neighborIds } of samples) {
		for (const neighborId of neighborIds) {
			const neighbor = samplesById.get(neighborId);
			if (
				!neighbor ||
				!linksById.get(neighborId)?.has(id) ||
				position.every((value, axis) => value === neighbor.position[axis])
			) {
				throw surfaceError(
					'invalid-surface-link',
					`Expected a reciprocal nonzero link from "${id}" to "${neighborId}"`
				);
			}
		}
	}
	return samplesById;
}
