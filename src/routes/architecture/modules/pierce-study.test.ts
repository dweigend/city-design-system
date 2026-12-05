import { expect, test } from 'bun:test';
import { study } from '../../../../scripts/config/pierce-acceptance';
import { bodyPierceDefaults } from '../../../lib/domain/module-body';
import { runVariantAcceptance } from '../../../lib/world/variant-acceptance';
import { generate } from './pierce-acceptance';
import { pierceCores, type PierceStudyParams } from './pierce-study';

const seed = study.pierceChangeSeed;
const timeoutMs = /* Exact arithmetic: two graph passes and the checker per variant. */ 30_000;
const { protrusion } = bodyPierceDefaults;

/** The eight seeds and the four predefined parameter changes of #232, on one core. */
const variants = (core: (typeof pierceCores)[number]) =>
	[
		...study.pierceSeeds.map((value) => ({ label: 'Seed', seed: value, params: { core } })),
		{ label: 'Selection off', seed, params: { core, selection: 'off' } },
		{ label: 'Selection marked', seed, params: { core, selection: 'marked' } },
		{ label: 'Protrusion min', seed, params: { core, protrusion: protrusion.min } },
		{ label: 'Protrusion max', seed, params: { core, protrusion: protrusion.max } }
	] as const satisfies readonly { label: string; seed: number; params: PierceStudyParams }[];

for (const core of pierceCores)
	test(
		`${core}: 12 of 12 variants pass the pierce, sink and shell presence and the hard invariants`,
		() => {
			const failures = variants(core).flatMap(({ label, seed: value, params }) => {
				const { report } = runVariantAcceptance({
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
