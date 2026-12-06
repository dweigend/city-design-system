import { expect, test } from 'bun:test';
import { study } from '../../../../scripts/config/shell-acceptance';
import { encodeKey } from '../../../lib/core/ref';
import { bodyShellRanges } from '../../../lib/domain/module-body';
import { readArchitectureStudyGraph } from '../../../lib/world/architecture-studies';
import { readVariantAcceptance } from '../../../lib/world/variant-acceptance';
import { generate, readShellOutline } from './shell-acceptance';
import { readShellStudy, type ShellStudyParams } from './shell-study';

const seed = study.shellChangeSeed;

/** The eight seeds and the four predefined parameter changes of #231. */
const shellVariants = [
	...study.shellSeeds.map((value) => ({ label: 'Seed', seed: value, params: {} })),
	{ label: 'Offset min', seed, params: { offsetM: bodyShellRanges.offsetM.min } },
	{ label: 'Offset max', seed, params: { offsetM: bodyShellRanges.offsetM.max } },
	{ label: 'Rim high', seed, params: { rimM: bodyShellRanges.rimM.max } },
	{ label: 'Shell yaw max', seed, params: { yawMax: true } }
] as const satisfies readonly { label: string; seed: number; params: ShellStudyParams }[];

test('the eight seeds draw slab, tower and block cores with and without wings', () => {
	const choices = study.shellSeeds.map((value) => readShellStudy(value).choices);
	expect(new Set(choices.map(({ core }) => core))).toEqual(new Set(['slab', 'tower', 'block']));
	for (const core of ['slab', 'tower', 'block'])
		expect(
			new Set(choices.filter((c) => c.core === core).map(({ wings }) => wings.length > 0))
		).toEqual(new Set([true, false]));
}, 15_000);

test.each(shellVariants.map((variant) => [`${variant.label} ${variant.seed}`, variant] as const))(
	'%s passes the shell presence and the hard invariants',
	(_, { label, seed: value, params }) => {
		const { report } = readVariantAcceptance({
			generate,
			seeds: [value],
			paramChanges: [{ label, params }]
		});
		expect(report.variants[0].failures).toEqual([]);
		expect(report.coherent).toBe(1);
	}
);

test('a guest added after the shell leaves the outline unchanged', () => {
	const shell = (guest: boolean) =>
		readShellStudy(seed, { guest }).geometry.faces.filter(({ parent }) => parent === 'shell');
	const bare = readShellStudy(seed);
	const guested = readShellStudy(seed, { guest: true });
	expect(guested.bodies.some(({ id }) => id === 'guest')).toBe(true);
	expect(bare.bodies.some(({ id }) => id === 'guest')).toBe(false);
	expect(shell(true)).toEqual(shell(false));
});

test('changing the core moves the shell', () => {
	const tower = readShellOutline(readShellStudy(seed, { core: 'tower' }).geometry);
	const block = readShellOutline(readShellStudy(seed, { core: 'block' }).geometry);
	expect(tower).not.toEqual(block);
	const extent = (points: readonly (readonly number[])[]) =>
		Math.max(...points.map(([x]) => x)) - Math.min(...points.map(([x]) => x));
	expect(extent(block)).toBeGreaterThan(extent(tower));
});

test('an offset copy of the core fails the presence invariant', () => {
	const copy = readVariantAcceptance({
		generate,
		seeds: [seed],
		paramChanges: [{ label: 'Copy', params: { facets: 4, yawDeg: 0 } }]
	});
	expect(copy.report.variants[0].failures.map(({ message }) => message)).toContain(
		'Shell outline is an offset copy of its core'
	);
});

test('a shell that leaves out a wing standing through its plates is rejected', () => {
	const winged = study.shellSeeds.find((value) => readShellStudy(value).choices.wings.length);
	if (winged === undefined) throw new Error('Expected a seed with wings');
	const { doc, inputs } = readShellStudy(winged);
	const mainOnly = {
		...doc,
		nodes: doc.nodes.map((node) =>
			node.op === 'body-shell'
				? { ...node, params: { ...(node.params as object), core: ['main'] } }
				: node
		)
	};
	const result = readArchitectureStudyGraph(mainOnly, { seed: winged, inputs });
	expect(result.ok ? '' : result.message).toContain('Shell plates cross body wing');
});

test('an untouched shell wing meets its foundation at its physical floor', () => {
	const { bodies, bearing, choices } = readShellStudy(seed);
	expect(choices.wings.length).toBeGreaterThan(0);
	for (const { id } of choices.wings) {
		const wing = bodies.find((body) => body.id === id);
		const floor = wing?.patches.find(({ normal }) => normal[2] < 0);
		if (!floor) throw new Error(`Missing floor for ${id}`);
		const pad = bearing.foundations.find(
			({ id }) => id === encodeKey(['foundation', floor.cell, floor.id])
		);
		expect(pad?.shape.kind === 'prism' && pad.shape.top).toBeCloseTo(floor.inset[0][2]);
	}
});
