import { expect, test } from 'bun:test';
import { study } from '../../../../scripts/config/pierce-acceptance';
import { bodyPierceDefaults } from '../../../lib/domain/module-body';
import { readVariantAcceptance } from '../../../lib/world/variant-acceptance';
import { generate } from './pierce-acceptance';
import { pierceCores, readPierceStudy, type PierceStudyParams } from './pierce-study';

const seed = study.pierceChangeSeed;
const timeoutMs = /* Exact arithmetic: two graph passes and the checker per variant. */ 30_000;
const { protrusion } = bodyPierceDefaults;

/** The eight seeds and three predefined changes of #232, on one core. */
const variants = (core: (typeof pierceCores)[number]) =>
	[
		...study.pierceSeeds.map((value) => ({ label: 'Seed', seed: value, params: { core } })),
		{ label: 'Selection marked', seed, params: { core, selection: 'marked' } },
		{ label: 'Protrusion min', seed, params: { core, protrusion: protrusion.min } },
		{ label: 'Protrusion max', seed, params: { core, protrusion: protrusion.max } }
	] as const satisfies readonly { label: string; seed: number; params: PierceStudyParams }[];

for (const core of pierceCores)
	test(
		`${core}: 11 of 11 active variants pass the pierce, sink and shell presence and the hard invariants`,
		() => {
			const failures = variants(core).flatMap(({ label, seed: value, params }) => {
				const { report } = readVariantAcceptance({
					generate,
					seeds: [value],
					paramChanges: [{ label, params }]
				});
				return report.variants[0].failures.map((failure) => ({ label, value, ...failure }));
			});
			expect(failures).toEqual([]);
		},
		timeoutMs * 6
	);

test.each(pierceCores)('%s: the off control passes with no pierce', (core) => {
	const { report } = readVariantAcceptance({
		generate,
		seeds: [seed],
		paramChanges: [{ label: 'Selection off', params: { core, selection: 'off' } }]
	});
	expect(report.variants[0].failures).toEqual([]);
	expect(report.variants[0].measures?.form.pierceCount).toBe(0);
});

test('infeasible locked facets fail without trying a coarser shell', () => {
	expect(() => readPierceStudy(1, { core: 'tower', facets: 12 })).toThrow(
		'Rule could not fit a pierce within the selected shell'
	);
});
