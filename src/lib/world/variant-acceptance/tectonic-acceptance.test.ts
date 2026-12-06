import { expect, test } from 'bun:test';
import { tectonicScales, testHouseIds } from '../architecture-studies';
import {
	readTestHouseEvidence,
	readThreeScaleEvidence,
	readVariantAcceptance,
	type AcceptanceInput
} from './index';

const seeds = Array.from({ length: 12 }, (_, seed) => seed);

function requireFounded(input: AcceptanceInput) {
	expect(input.gravity.balanced).toBe(true);
	expect(input.gravity.unsupported).toEqual([]);
	return input;
}

test('the flat building, ensemble and tower each pass twelve measured variants', () => {
	const { report } = readVariantAcceptance({
		generate: (seed, params) => requireFounded(readThreeScaleEvidence(seed, params)),
		seeds,
		paramChanges: tectonicScales.map((scale) => ({ label: scale, params: { scale } }))
	});
	const failures = report.variants.flatMap(({ label, seed, failures }) =>
		failures.map(({ rule, message }) => [label, seed, rule, message])
	);
	expect(failures).toEqual([]);
	expect(report.coherent).toBe(36);
	expect(report.diversity.every(({ score }) => score > 0)).toBe(true);
}, 60_000);

for (const id of testHouseIds) {
	test(`${id} passes twelve measured seeds with distinct forms`, () => {
		const { report } = readVariantAcceptance({
			generate: (seed, params) => requireFounded(readTestHouseEvidence(seed, params)),
			seeds,
			paramChanges: [{ label: id, params: { id } }]
		});
		const failures = report.variants.flatMap(({ seed, failures }) =>
			failures.map(({ rule, message, measured }) => [seed, rule, message, measured])
		);
		expect(failures).toEqual([]);
		expect(report.coherent).toBe(seeds.length);
		expect(report.diversity[0].score).toBeGreaterThan(0);
	}, 30_000);
}

test('raising the first or final external stair target port 20 m fails both L7 and H12', () => {
	for (const id of ['th-14', 'th-24', 'th-26'] as const) {
		for (const pick of ['first', 'final'] as const) {
			const { report } = readVariantAcceptance({
				generate: (seed) => {
					const base = readTestHouseEvidence(seed, { id });
					const thresholds =
						base.walkablePorts?.filter(({ target }) => 'threshold' in target) ?? [];
					const stairPort = (pick === 'first' ? thresholds[0] : thresholds.at(-1))?.port;
					if (!stairPort) throw new RangeError(`Expected stair threshold port on ${id}`);
					return {
						...base,
						geometry: {
							...base.geometry,
							ports: base.geometry.ports.map((port) =>
								port.owner === stairPort.module && port.socket === stairPort.socket
									? {
											...port,
											frame: {
												...port.frame,
												origin: [
													port.frame.origin[0],
													port.frame.origin[1],
													port.frame.origin[2] + 20
												] as const
											}
										}
									: port
							)
						}
					};
				},
				seeds: [7],
				paramChanges: [{ label: `${id}-raised-${pick}-port`, params: {} }]
			});
			const rules = new Set(report.variants[0].failures.map(({ rule }) => rule));
			expect(rules.has('L7')).toBe(true);
			expect(rules.has('H12')).toBe(true);
		}
	}
});
