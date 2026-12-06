import { expect, test } from 'bun:test';
import { study } from '../../../../scripts/config/local-frame-acceptance';
import { runLocalFrameAcceptance } from '../../../../scripts/local-frame-acceptance';
import { required } from '../../../lib/core/invariant';
import { readBayCells } from '../../../lib/domain/address-space';
import { readLatticeBay } from '../../../lib/domain/city-volume';
import { readModuleBodies } from '../../../lib/domain/module-body';
import { readLoadPath } from '../../../lib/world/architecture-structure';
import { readVariantAcceptance } from '../../../lib/world/variant-acceptance';
import { generate } from './frame-study';
import { createSite } from './study-site';

test.each([
	['antiprism', '/cell'],
	['braced', ''],
	['centered', ''],
	['tetrahedral', '']
] as const)('one occupied %s unit keeps only its own column members', (lattice, suffix) => {
	const site = createSite('frontage-strip', lattice);
	const plan = 'west/strip/[1,0]';
	const occupancy = new Map([[`${plan}/level/2${suffix}`, 'm1']]);
	const expected = new Set(
		[0, 1, 2].flatMap((level) =>
			readLatticeBay(site.lattice, `${plan}/level/${level}`).members.map(({ id }) => id)
		)
	);
	const bodies = readModuleBodies(site, occupancy);
	const { graph } = readLoadPath('frame', { site, occupancy, bodies }, []);
	if (lattice === 'antiprism') {
		const columnJoints = new Set(
			[0, 1, 2].flatMap((level) =>
				readBayCells(site.space, `${plan}/level/${level}`)
					.filter(({ planCells }) => planCells.every((id) => id === plan))
					.flatMap(({ joints }) => joints)
			)
		);
		expect(graph.joints.every(({ id }) => columnJoints.has(id))).toBe(true);
		expect(graph.members.length).toBe(24);
	} else {
		const solidEdges = new Set(
			[0, 1, 2].flatMap((level) =>
				readBayCells(site.space, `${plan}/level/${level}`).flatMap(({ faces }) =>
					faces.flatMap(({ vertices }) =>
						vertices.map((vertex, i) =>
							JSON.stringify([vertex, vertices[(i + 1) % vertices.length]].sort())
						)
					)
				)
			)
		);
		expect([...expected].some((id) => !solidEdges.has(id))).toBe(true);
		expect(graph.members.map(({ id }) => id).sort()).toEqual([...expected].sort());
	}
});

test('a floating octet cell hangs from support bays that stay below its roof (FORM-8)', () => {
	const site = createSite('hex', 'octet');
	const cell = 'cell/2,-3/0/level/2/octet/0/6,-12,4/0';
	const joints = required(site.space.cell(cell), 'floating octet cell').joints;
	const positions = new Map(site.lattice.nodes.map(({ id, position }) => [id, position]));
	const roof = Math.max(...joints.map((id) => required(positions.get(id), 'cell joint')[2]));
	const occupancy = new Map([[cell, 'm1']]);
	const bodies = readModuleBodies(site, occupancy);
	const { graph, gravity, unsupported } = readLoadPath('frame', { site, occupancy, bodies }, []);
	expect(graph.members.length).toBeGreaterThan(0);
	// Lattice joints are exact, so no support joint may rise above the roof at all.
	expect(Math.max(...graph.joints.map(({ position }) => position[2]))).toBeLessThanOrEqual(roof);
	expect(graph.joints.some(({ support }) => support === 'pinned')).toBe(true);
	expect(unsupported.size).toBe(0);
	expect(gravity.reactedKN).toBeCloseTo(gravity.appliedKN);
});

test.each([false, true])(
	'the changed local-frame variant validates its transformed faces (damaged %s)',
	(damaged) => {
		const { report } = readVariantAcceptance({
			seeds: [study.frameChangeSeed],
			paramChanges: [{ label: 'Maximum yaw', params: { rule: 'maximum' } }],
			generate: (seed, params: Parameters<typeof generate>[1]) => {
				const evidence = generate(seed, params);
				if (!damaged) return evidence;
				const operation = evidence.operations?.find(({ kind }) => kind === 'frame');
				if (!operation || operation.kind !== 'frame') throw new Error('Expected an authored frame');
				return {
					...evidence,
					geometry: {
						...evidence.geometry,
						faces: evidence.geometry.faces.filter(({ frame }) => frame !== operation.frame)
					}
				};
			}
		});
		const [{ failures }] = report.variants;
		if (damaged)
			expect(failures).toContainEqual(expect.objectContaining({ rule: 'presence:frame' }));
		else expect(failures).toEqual([]);
	}
);

test('all twelve frame-study variants meet the acceptance invariants', () => {
	const { coherent, total, variants } = runLocalFrameAcceptance();
	expect(variants.flatMap(({ failures }) => failures)).toEqual([]);
	expect(coherent).toBe(12);
	expect(total).toBe(12);
}, 30_000);
