import { defaults } from '../../../config/branching-growth';
import type { Vec3 } from '../../core/geometry';
import type { SurfaceSample } from './surface-samples';

export type SurfaceParticle = Readonly<{
	sampleId: string;
	anchorId: string;
	parentSampleId: string | null;
	position: Vec3;
	step: number;
}>;

type Contact = { parent: SurfaceParticle; count: number };
export type Walk = { sample: SurfaceSample; stepsLeft: number };

export function readContact(
	sample: SurfaceSample,
	occupied: ReadonlyMap<string, SurfaceParticle>
): Contact | undefined {
	let parent: SurfaceParticle | undefined;
	let count = 0;
	for (const neighborId of sample.neighborIds) {
		const neighbor = occupied.get(neighborId);
		if (!neighbor) continue;
		if (parent && parent.anchorId !== neighbor.anchorId) return undefined;
		parent ??= neighbor;
		count++;
	}
	if (parent) return { parent, count };
}

// Discrete Open DLA after Desbenoit, Galin and Akkouche (2004), §3.2.2.
// Rational bell curve avoids Math.exp in topological decisions (PD-9).
export function adhesion(sample: SurfaceSample, contactCount: number): number {
	const suitability = Math.min(sample.light, sample.moisture, 1 - sample.exposure);
	const offset = contactCount - defaults.surfacePreferredContactCount;
	return suitability / (1 + defaults.surfaceContactFalloff * offset * offset);
}

export function advanceWalk(
	walk: Walk | undefined,
	draw: number,
	samples: readonly SurfaceSample[],
	samplesById: ReadonlyMap<string, SurfaceSample>,
	occupied: ReadonlyMap<string, SurfaceParticle>
): Walk | undefined {
	if (!walk) {
		const launch = samples[Math.floor(draw * samples.length)];
		if (!occupied.has(launch.id))
			return { sample: launch, stepsLeft: defaults.surfaceWalkerLifetime - 1 };
		return;
	}
	const { sample, stepsLeft } = walk;
	const neighborId = sample.neighborIds[Math.floor(draw * sample.neighborIds.length)];
	const neighbor = samplesById.get(neighborId);
	return {
		sample: neighbor && !occupied.has(neighbor.id) ? neighbor : sample,
		stepsLeft: stepsLeft - 1
	};
}
