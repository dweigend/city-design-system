import { expect, test } from 'bun:test';
import { Random } from '../random';
import { resolvePortAssembly, type AssemblyFieldReader, type PortAssemblyOptions } from './index';
import { archetype, grammar, jsonRoundTrip, oneSlice, rule, singleStep } from './fixtures.test';

const assembly = grammar({
	archetypes: [archetype('branch'), archetype('cap')],
	neighbors: [rule('branch', 'cap'), rule('branch', 'branch')]
});
const seed = { id: 'root', archetypeId: 'branch', portId: 'exit' };
const settings: PortAssemblyOptions = {
	revision: 'rules/1',
	conflicts: () => false,
	budget: oneSlice
};

test('grows through generated ports, rejecting conflicts and preferring greater field scores', () => {
	const reads: string[] = [];
	const result = resolvePortAssembly(
		[seed],
		assembly,
		({ from, to }) => {
			reads.push(from.id + '/' + to.archetypeId);
			return to.archetypeId === 'cap' ? 100 : 1;
		},
		Random.create(),
		{ ...settings, placementCount: 2, conflicts: ({ to }) => to.archetypeId === 'cap' }
	);
	expect(result).toMatchObject({
		status: 'resolved',
		output: {
			placements: [
				{ index: 0, from: seed, to: { archetypeId: 'branch', portId: 'entry' } },
				{ index: 1, from: { placementIndex: 0 }, to: { archetypeId: 'branch', portId: 'entry' } }
			],
			openPorts: [{ placementIndex: 1, portId: 'exit' }]
		}
	});
	expect(reads.slice(0, 2)).toEqual(['root/branch', 'root/cap']);
	const preferred = resolvePortAssembly(
		[seed],
		assembly,
		({ to }) => (to.archetypeId === 'cap' ? 2 : 1),
		Random.create(),
		settings
	);
	expect(preferred).toMatchObject({
		status: 'resolved',
		output: { placements: [{ to: { archetypeId: 'cap' } }] }
	});
});

test('slicing and JSON restoration preserve callback order, placements and RNG draw position', () => {
	const seeds = [{ ...seed, id: 'assembly:seed' }, seed];
	const fullReads: string[] = [];
	const slicedReads: string[] = [];
	const reader =
		(reads: string[]): AssemblyFieldReader =>
		({ from }, placements) => {
			reads.push(`${placements.length}/${from.id}`);
			return 1;
		};
	const rng = Random.create({ seed: 3 });
	const options = { ...settings, placementCount: 2 };
	const full = resolvePortAssembly(seeds, assembly, reader(fullReads), rng, options);
	const slicedOptions = { ...options, budget: singleStep };
	let sliced = resolvePortAssembly(seeds, assembly, reader(slicedReads), rng, slicedOptions);
	let stepsUsed = 0;
	while (sliced.status === 'paused') {
		stepsUsed += sliced.stepsUsed;
		sliced = resolvePortAssembly([...seeds].reverse(), assembly, reader(slicedReads), rng, {
			...slicedOptions,
			continuation: jsonRoundTrip(sliced.continuation)
		});
	}
	expect(full.status).toBe('resolved');
	expect(sliced.status).toBe('resolved');
	if (sliced.status !== 'resolved') return;
	expect(JSON.stringify({ ...sliced, stepsUsed: stepsUsed + sliced.stepsUsed })).toBe(
		JSON.stringify(full)
	);
	expect(slicedReads).toEqual(fullReads);
	expect(slicedReads[0]).toBe('0/assembly:seed');
	expect(sliced.output.randomState).not.toEqual(rng.state);
});

test('distinguishes blocked frontiers, exhausted budgets and invalid callbacks', () => {
	const rng = Random.create();
	const zero: AssemblyFieldReader = () => 0;
	const limited = resolvePortAssembly([seed], assembly, zero, rng, {
		...settings,
		budget: { stepLimit: 1, sliceSteps: 1 }
	});
	expect(limited.status).toBe('budget-exhausted');
	if (limited.status !== 'budget-exhausted') return;
	expect(
		resolvePortAssembly([seed], assembly, zero, rng, {
			...settings,
			continuation: limited.continuation
		}).status
	).toBe('unsatisfiable');
	expect(
		resolvePortAssembly([seed], assembly, zero, rng, {
			...settings,
			revision: 'rules/2',
			continuation: limited.continuation
		})
	).toMatchObject({ status: 'invalid-input', code: 'invalid-continuation' });
	expect(resolvePortAssembly([seed], assembly, () => Infinity, rng, settings)).toMatchObject({
		status: 'invalid-input',
		code: 'invalid-field'
	});
	expect(
		resolvePortAssembly([seed], assembly, () => 1, rng, {
			...settings,
			conflicts: () => {
				throw new Error('conflict failed');
			}
		})
	).toMatchObject({
		status: 'invalid-input',
		code: 'invalid-conflict',
		message: 'conflict failed'
	});
});

test('keeps canonical target identity across a JSON restore after each port step', () => {
	const grammarX = grammar({ archetypes: [archetype('x')], neighbors: [rule('x', 'x')] });
	const seeds = [{ ...seed, archetypeId: 'x' }];
	const reader: AssemblyFieldReader = ({ to }, p) => Number(p.length === 0 || p[0].to === to);
	const rng = Random.create();
	const options = { ...settings, placementCount: 2 };
	const full = resolvePortAssembly(seeds, grammarX, reader, rng, {
		...options,
		budget: { ...oneSlice, sliceSteps: 100 }
	});
	const slicedOptions = { ...options, budget: singleStep };
	let sliced = resolvePortAssembly(seeds, grammarX, reader, rng, slicedOptions);
	let stepsUsed = 0;
	while (sliced.status === 'paused') {
		stepsUsed += sliced.stepsUsed;
		sliced = resolvePortAssembly(seeds, grammarX, reader, rng, {
			...slicedOptions,
			continuation: jsonRoundTrip(sliced.continuation)
		});
	}
	expect(full.status).toBe('resolved');
	expect(sliced.status).toBe('resolved');
	if (sliced.status !== 'resolved') return;
	for (const { from, to } of sliced.output.placements) {
		expect(to).toBe(grammarX.neighbors[0].to);
		expect(Object.isFrozen(to)).toBe(true);
		expect(Object.isFrozen(from)).toBe(true);
	}
	expect(JSON.stringify({ ...sliced, stepsUsed: stepsUsed + sliced.stepsUsed })).toBe(
		JSON.stringify(full)
	);

	// Resuming with a fresh JSON-cloned grammar preserves both key-based and intra-run checks.
	const keyReader: AssemblyFieldReader = ({ to }, placements) =>
		Number(
			to.archetypeId === 'x' &&
				to.portId === 'entry' &&
				(placements.length === 0 || placements[0].to === to)
		);
	let cloned = resolvePortAssembly(seeds, grammarX, keyReader, rng, slicedOptions);
	let clonedSteps = 0;
	while (cloned.status === 'paused') {
		clonedSteps += cloned.stepsUsed;
		cloned = resolvePortAssembly(seeds, jsonRoundTrip(grammarX), keyReader, rng, {
			...slicedOptions,
			continuation: jsonRoundTrip(cloned.continuation)
		});
	}
	expect(cloned.status).toBe('resolved');
	if (cloned.status !== 'resolved') return;
	expect(JSON.stringify({ ...cloned, stepsUsed: clonedSteps + cloned.stepsUsed })).toBe(
		JSON.stringify(full)
	);
});
