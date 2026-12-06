import { expect, test } from 'bun:test';
import type { Vec3 } from '../../core/geometry';
import { Random } from '../../core/random';
import { buildSurfaceColonization, type SurfaceSample } from './index';

const seed = 314;
const environment = { light: 1, moisture: 1, exposure: 0 };
const nearPosition: Vec3 = [0, 0, 0.2];
const samples: readonly SurfaceSample[] = [
	{ id: 'anchor', position: [0, 0, 0], neighborIds: ['near'], ...environment },
	{ id: 'far', position: [0, 0, 0.4], neighborIds: ['near'], ...environment },
	{ id: 'near', position: nearPosition, neighborIds: ['anchor', 'far'], ...environment }
];
const anchorIds: readonly string[] = ['anchor'];
const surface = { samples, anchorIds, stepBudget: 25 };

function captureError(run: () => unknown): unknown {
	try {
		run();
	} catch (error) {
		return error;
	}
	throw new Error('Expected validation to throw');
}

function runSurface(spec: typeof surface, rng: Random) {
	return buildSurfaceColonization(spec.anchorIds, spec.samples, spec, rng);
}

test('a surface walker launches away from the colony and walks into contact on a wall', () => {
	const result = runSurface({ ...surface, stepBudget: 2 }, Random.create({ seed: 1 }));
	expect(result.termination).toBe('step-budget');
	expect(result.stepsUsed).toBe(2);
	const attachments = result.particles.map(({ sampleId, anchorId, parentSampleId, step }) => [
		sampleId,
		anchorId,
		parentSampleId,
		step
	]);
	expect(attachments).toEqual([
		['anchor', 'anchor', null, 0],
		['near', 'anchor', 'anchor', 2]
	]);
	expect(result.particles[1].position).toEqual(nearPosition);
	expect(result.particles[1].position).not.toBe(nearPosition);
});

test('surface colonization repeats from one stream and charges two draws per step', () => {
	const rng = Random.create({ seed: 1 });
	const replay = rng.copy();
	const expected = rng.copy();
	const result = runSurface(surface, rng);
	expect(result.termination).toBe('saturated');
	expect(result.particles.map(({ sampleId }) => sampleId)).toEqual(['anchor', 'near', 'far']);
	expect(runSurface(surface, replay)).toStrictEqual(result);
	for (let step = 0; step < result.stepsUsed; step++) {
		expected.number();
		expected.number();
	}
	expect(rng.state).toEqual(expected.state);
});

test.each([{ light: 0 }, { moisture: 0 }, { exposure: 1 }])(
	'unfavorable environmental weight blocks attachment (%j)',
	(weight) => {
		const blocked = samples.map((sample) =>
			sample.id === 'near' ? { ...sample, ...weight } : sample
		);
		const result = runSurface({ ...surface, samples: blocked }, Random.create({ seed: 1 }));
		expect(result.particles.map(({ sampleId }) => sampleId)).toEqual(['anchor']);
		expect(result.stepsUsed).toBe(surface.stepBudget);
		expect(result.termination).toBe('step-budget');
	}
);

test('competing colonies leave a shared contact site vacant', () => {
	const result = runSurface({ ...surface, anchorIds: ['far', 'anchor'] }, Random.create({ seed }));
	expect(result.particles.map(({ sampleId }) => sampleId)).toEqual(['far', 'anchor']);
	expect(result.termination).toBe('step-budget');
});

test('two occupied neighbors from the same colony lower adhesion below a single contact', () => {
	const singleContact: readonly SurfaceSample[] = [
		{ id: 'anchor', position: [0, 0, 0], neighborIds: ['wing'], ...environment },
		{ id: 'wing', position: [0.2, 0, 0], neighborIds: ['anchor', 'site'], ...environment },
		{ id: 'site', position: [0.4, 0, 0], neighborIds: ['wing'], ...environment }
	];
	const doubleContact: readonly SurfaceSample[] = [
		{ id: 'anchor', position: [0, 0, 0], neighborIds: ['wing', 'site'], ...environment },
		{ id: 'wing', position: [0.2, 0, 0], neighborIds: ['anchor', 'site'], ...environment },
		{ id: 'site', position: [0.1, 0.2, 0], neighborIds: ['anchor', 'wing'], ...environment }
	];
	let slowerOnDouble = 0;
	for (let runSeed = 1; runSeed <= 40; runSeed++) {
		const one = buildSurfaceColonization(
			['anchor'],
			singleContact,
			{ stepBudget: 60 },
			Random.create({ seed: runSeed })
		);
		const two = buildSurfaceColonization(
			['anchor'],
			doubleContact,
			{ stepBudget: 60 },
			Random.create({ seed: runSeed })
		);
		if (one.particles[1]?.sampleId === 'wing' && two.particles[1]?.sampleId === 'wing') {
			expect(two.particles[2]?.anchorId).toBe('anchor');
			if (two.stepsUsed > one.stepsUsed) slowerOnDouble++;
		}
	}
	expect(slowerOnDouble).toBeGreaterThan(0);
});

test('no anchors, no budget and already saturated consume no draws', () => {
	const rng = Random.create({ seed });
	const saved = rng.state;
	expect(runSurface({ ...surface, anchorIds: [] }, rng).termination).toBe('no-anchors');
	expect(runSurface({ ...surface, stepBudget: 0 }, rng).termination).toBe('step-budget');
	expect(runSurface({ ...surface, anchorIds: samples.map(({ id }) => id) }, rng).termination).toBe(
		'saturated'
	);
	expect(rng.state).toEqual(saved);
});

const selfLinks = samples.map((sample) => ({ ...sample, neighborIds: ['anchor'] }));
const collapsed = samples.map((sample) => ({ ...sample, position: nearPosition }));
const badWeights = samples.map((sample) => ({ ...sample, moisture: Number.NaN }));

test.each([
	[{ ...surface, stepBudget: Infinity }, 'invalid-surface-step-budget'],
	[{ ...surface, anchorIds: ['unknown'] }, 'invalid-surface-anchor'],
	[{ ...surface, anchorIds: ['anchor', 'anchor'] }, 'invalid-surface-anchor'],
	[{ ...surface, samples: selfLinks }, 'invalid-surface-link'],
	[{ ...surface, samples: collapsed }, 'invalid-surface-link'],
	[{ ...surface, samples: badWeights }, 'invalid-surface-sample']
] as const)('rejects invalid surface inputs atomically (%j)', (spec, code) => {
	const rng = Random.create({ seed });
	const saved = rng.state;
	expect(captureError(() => runSurface(spec, rng))).toMatchObject({ code });
	expect(rng.state).toEqual(saved);
});
