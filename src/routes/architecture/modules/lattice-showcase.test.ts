import { readAddressedStudy } from '../../../lib/world/architecture-studies';
import { expect, test } from 'bun:test';
import { readClusters } from '../../../lib/domain/address-space';
import { readModuleCells } from '../../../lib/domain/module-body';
import { createExample } from './example';
import { readStudy } from './projection';
import { createSite } from './study-site';

const view = { system: 'frame', suggestions: true, guide: false } as const;
const acceptance = [
	['bands', 'antiprism'],
	['contour', 'diagrid'],
	['polar', 'tree'],
	['voronoi', 'freudenthal'],
	['hex', 'octet'],
	['square', 'box']
] as const;

function readShowcase(grid: string, lattice: string) {
	const site = createSite(grid, lattice as Parameters<typeof createSite>[1]);
	const state = createExample(site);
	return { site, state, study: readStudy(site, readAddressedStudy(site, state, view), view) };
}

/** Joints of the occupied cells: the body lattice the frame must follow. */
function bodyJoints({ site, state }: ReturnType<typeof readShowcase>) {
	return new Set([...state.occupancy.keys()].flatMap((id) => site.space.cell(id)?.joints ?? []));
}

/** Outward directions of the exposed body faces, rounded so coplanar patches agree. */
function readSignature({ study }: ReturnType<typeof readShowcase>) {
	const directions = new Set<string>();
	for (const { patches } of study.bodies)
		for (const { normal } of patches)
			directions.add(normal.map((value) => value.toFixed(1)).join());
	return directions;
}

test.each([
	['bands', 'antiprism'],
	['contour', 'diagrid']
] as const)('%s × %s frames only the occupied lattice, with no free columns', (grid, lattice) => {
	const showcase = readShowcase(grid, lattice);
	const joints = bodyJoints(showcase);
	const { graph } = showcase.study.loadPath;
	expect(graph.members.length).toBeGreaterThan(0);
	for (const { from, to } of graph.members) {
		expect(joints.has(from)).toBe(true);
		expect(joints.has(to)).toBe(true);
	}
	// Shared pyramids and frustums bring their inclined struts into the frame (FORM-8).
	expect(graph.members.some(({ role }) => role === 'brace')).toBe(true);
});

test('polar × tree stands as a grounded plinth carrying one branching crown', () => {
	const showcase = readShowcase('polar', 'tree');
	const { site, state, study } = showcase;
	const joints = bodyJoints(showcase);
	const { graph, gravity, unsupported } = study.loadPath;
	expect(graph.members.every(({ from, to }) => joints.has(from) && joints.has(to))).toBe(true);
	expect(unsupported.size).toBe(0);
	expect(gravity.reactedKN).toBeCloseTo(gravity.appliedKN);
	// The crown meets the plinth only at the feet: one foot per sector branches out on the
	// planes above it, so plinth and crown are two bodies (FORM-12, FORM-14).
	const levels = readClusters(site.space, ({ id }) => state.occupancy.has(id)).map((cluster) =>
		[...new Set(cluster.map((id) => site.space.cell(id)?.level))].sort()
	);
	expect(levels.sort()).toEqual([[0], [1, 2, 3]]);
	expect(study.foundations.length).toBeGreaterThan(0);
});

test.each(acceptance)('%s × %s is grounded and fully carried by its frame', (grid, lattice) => {
	const { site, state, study } = readShowcase(grid, lattice);
	const modules = readModuleCells(site, state.occupancy);
	const [cells] = [...modules.values()].sort((a, b) => b.length - a.length);
	if (!cells) throw new Error('Expected a preset module');
	expect(readClusters(site.space, () => true, cells)).toHaveLength(1);
	const { gravity, unsupported } = study.loadPath;
	expect(study.foundations.length).toBeGreaterThan(0);
	expect(unsupported.size).toBe(0);
	expect(gravity.appliedKN).toBeGreaterThan(0);
	expect(gravity.reactedKN).toBeCloseTo(gravity.appliedKN);
});

test('the acceptance lattices show distinct silhouettes', () => {
	const signatures = acceptance.map(([grid, lattice]) => ({
		name: `${grid} × ${lattice}`,
		directions: readSignature(readShowcase(grid, lattice))
	}));
	const keys = signatures.map(({ directions }) => [...directions].sort().join('|'));
	expect(new Set(keys).size).toBe(acceptance.length);
	const count = (name: string) =>
		signatures.find((signature) => signature.name === name)?.directions.size ?? 0;
	// The orthogonal box keeps four walls, a roof and a floor; crystals expose many facets.
	expect(count('square × box')).toBe(6);
	for (const faceted of ['bands × antiprism', 'voronoi × freudenthal', 'hex × octet'])
		expect(count(faceted)).toBeGreaterThan(count('square × box') + 4);
}, 30_000);
