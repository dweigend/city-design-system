import { defaults } from '../../../config/branching-growth';
import type { Vec3 } from '../../core/geometry';
import type { Random } from '../../core/random';
import { readSurface, type SurfaceSample } from './surface-samples';

export type SurfaceColonizationSpec = Readonly<{
	stepBudget: number;
}>;

export type SurfaceParticle = Readonly<{
	sampleId: string;
	anchorId: string;
	parentSampleId: string | null;
	position: Vec3;
	step: number;
}>;

export type SurfaceColonization = Readonly<{
	version: 'open-dla/1';
	particles: readonly SurfaceParticle[];
	stepsUsed: number;
	termination: 'no-anchors' | 'saturated' | 'step-budget';
}>;

type Contact = { parent: SurfaceParticle; count: number };
type Walk = { sample: SurfaceSample; stepsLeft: number };

function validateSurfaceSpec(
	anchorIds: readonly string[],
	samples: readonly SurfaceSample[],
	spec: SurfaceColonizationSpec
): void {
	if (
		!spec ||
		typeof spec !== 'object' ||
		Array.isArray(spec) ||
		!Array.isArray(samples) ||
		!Array.isArray(anchorIds)
	) {
		throw Object.assign(
			new TypeError('Expected ordered anchors, samples and a colonization spec'),
			{ code: 'invalid-surface-spec' }
		);
	}
	if (
		!Number.isSafeInteger(spec.stepBudget) ||
		spec.stepBudget < 0 ||
		spec.stepBudget > defaults.surfaceMaximumStepBudget
	) {
		throw Object.assign(new RangeError('Surface step budget is outside its supported range'), {
			code: 'invalid-surface-step-budget'
		});
	}
}

function seedSurface(
	anchorIds: readonly string[],
	samplesById: ReadonlyMap<string, SurfaceSample>
): Map<string, SurfaceParticle> {
	const occupied = new Map<string, SurfaceParticle>();
	for (const anchorId of anchorIds) {
		const sample = samplesById.get(anchorId);
		if (!sample || occupied.has(anchorId)) {
			throw Object.assign(new RangeError(`Unknown or duplicate surface anchor "${anchorId}"`), {
				code: 'invalid-surface-anchor'
			});
		}
		occupied.set(anchorId, {
			sampleId: anchorId,
			anchorId,
			parentSampleId: null,
			position: [...sample.position],
			step: /* Exact arithmetic: anchors precede the first walk step. */ 0
		});
	}
	return occupied;
}

function readContact(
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
function adhesion(sample: SurfaceSample, contactCount: number): number {
	const suitability = Math.min(sample.light, sample.moisture, 1 - sample.exposure);
	const offset = contactCount - defaults.surfacePreferredContactCount;
	return suitability / (1 + defaults.surfaceContactFalloff * offset * offset);
}

function advanceWalk(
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

export function buildSurfaceColonization(
	anchorIds: readonly string[],
	samples: readonly SurfaceSample[],
	spec: SurfaceColonizationSpec,
	rng: Random
): SurfaceColonization {
	validateSurfaceSpec(anchorIds, samples, spec);
	const samplesById = readSurface(samples);
	const occupied = seedSurface(anchorIds, samplesById);
	let stepsUsed = 0;
	let walk: Walk | undefined;
	while (occupied.size && occupied.size < samplesById.size && stepsUsed < spec.stepBudget) {
		stepsUsed++;
		walk = advanceWalk(walk, rng.number(), samples, samplesById, occupied);
		const roll = rng.number();
		if (!walk) continue;
		const { sample, stepsLeft } = walk;
		const contact = readContact(sample, occupied);
		if (contact && roll < adhesion(sample, contact.count)) {
			const { parent } = contact;
			occupied.set(sample.id, {
				sampleId: sample.id,
				anchorId: parent.anchorId,
				parentSampleId: parent.sampleId,
				position: [...sample.position],
				step: stepsUsed
			});
			walk = undefined;
		} else if (stepsLeft === 0) {
			walk = undefined;
		}
	}

	let termination: SurfaceColonization['termination'] = 'step-budget';
	if (!occupied.size) termination = 'no-anchors';
	else if (occupied.size === samplesById.size) termination = 'saturated';
	return { version: 'open-dla/1', particles: [...occupied.values()], stepsUsed, termination };
}
