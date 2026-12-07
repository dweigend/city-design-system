import { defaults } from '../../../config/branching-growth';
import type { Random } from '../../core/random';
import { advanceWalk, adhesion, readContact, type SurfaceParticle } from './surface-walker';
import { readSurface, type SurfaceSample } from './surface-samples';

export type SurfaceColonizationSpec = Readonly<{
	stepBudget: number;
}>;

export type SurfaceColonization = Readonly<{
	version: 'open-dla/1';
	particles: readonly SurfaceParticle[];
	stepsUsed: number;
	termination: 'no-anchors' | 'saturated' | 'step-budget';
}>;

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

export type SurfaceWalkState = Readonly<{
	particles: readonly SurfaceParticle[];
	stepsUsed: number;
	walk?: Readonly<{ sampleId: string; stepsLeft: number }>;
}>;

function readWalker(
	state: SurfaceWalkState | undefined,
	samples: ReadonlyMap<string, SurfaceSample>
) {
	if (!state?.walk) return;
	const sample = samples.get(state.walk.sampleId);
	if (!sample) throw new RangeError('Saved walker references an unknown sample');
	return { sample, stepsLeft: state.walk.stepsLeft };
}

function attachParticle(
	occupied: Map<string, SurfaceParticle>,
	sample: SurfaceSample,
	parent: SurfaceParticle,
	step: number
) {
	occupied.set(sample.id, {
		sampleId: sample.id,
		anchorId: parent.anchorId,
		parentSampleId: parent.sampleId,
		position: [...sample.position],
		step
	});
}

export function runSurfaceColonizationSlice(
	anchorIds: readonly string[],
	samples: readonly SurfaceSample[],
	spec: SurfaceColonizationSpec,
	rng: Random,
	sliceSteps: number,
	saved?: SurfaceWalkState
): { result: SurfaceColonization } | { continuation: SurfaceWalkState } {
	if (!saved) validateSurfaceSpec(anchorIds, samples, spec);
	if (!Number.isSafeInteger(sliceSteps) || sliceSteps < 0)
		throw new RangeError('Invalid surface slice budget');
	const samplesById = saved
		? new Map(samples.map((sample) => [sample.id, sample]))
		: readSurface(samples);
	const occupied = saved
		? new Map(saved.particles.map((particle) => [particle.sampleId, particle]))
		: seedSurface(anchorIds, samplesById);
	const { stepsUsed, walk } = runWalkSteps(
		occupied,
		samples,
		samplesById,
		spec,
		rng,
		sliceSteps,
		saved
	);

	const particles = [...occupied.values()];
	const termination = readTermination(occupied.size, samplesById.size, stepsUsed, spec.stepBudget);
	if (termination) return { result: { version: 'open-dla/1', particles, stepsUsed, termination } };
	return {
		continuation: {
			particles,
			stepsUsed,
			...(walk && { walk: { sampleId: walk.sample.id, stepsLeft: walk.stepsLeft } })
		}
	};
}

function runWalkSteps(
	occupied: Map<string, SurfaceParticle>,
	samples: readonly SurfaceSample[],
	samplesById: ReadonlyMap<string, SurfaceSample>,
	spec: SurfaceColonizationSpec,
	rng: Random,
	sliceSteps: number,
	saved?: SurfaceWalkState
) {
	let stepsUsed = saved?.stepsUsed ?? 0;
	let walk = readWalker(saved, samplesById);
	const limit = Math.min(spec.stepBudget, stepsUsed + sliceSteps);
	while (
		stepsUsed < limit &&
		!readTermination(occupied.size, samplesById.size, stepsUsed, spec.stepBudget)
	) {
		stepsUsed++;
		walk = advanceWalk(walk, rng.number(), samples, samplesById, occupied);
		const roll = rng.number();
		if (!walk) continue;
		const { sample, stepsLeft } = walk;
		const contact = readContact(sample, occupied);
		if (contact && roll < adhesion(sample, contact.count)) {
			attachParticle(occupied, sample, contact.parent, stepsUsed);
			walk = undefined;
		} else if (stepsLeft === 0) {
			walk = undefined;
		}
	}
	return { stepsUsed, walk };
}

function readTermination(count: number, capacity: number, stepsUsed: number, limit: number) {
	if (count === 0) return 'no-anchors';
	if (count === capacity) return 'saturated';
	if (stepsUsed === limit) return 'step-budget';
}

export function buildSurfaceColonization(
	anchorIds: readonly string[],
	samples: readonly SurfaceSample[],
	spec: SurfaceColonizationSpec,
	rng: Random
): SurfaceColonization {
	const run = runSurfaceColonizationSlice(anchorIds, samples, spec, rng, spec?.stepBudget);
	if ('result' in run) return run.result;
	throw new RangeError('Surface colonization did not complete its step budget');
}
