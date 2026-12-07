import { expect, test } from 'bun:test';
import { latticeVolumes } from '../../../lib/domain/city-volume';
import { addressSpaceOp } from '../../../lib/world/architecture-graph';
import { createExample } from './example';
import { clickModule } from './interaction';
import { readCanonicalOccupied } from '../../../lib/world/architecture-studies';
import { createStudyDoc } from './study-graph';
import { createStudyRunner } from '../../../lib/world/architecture-studies';
import { createStudyPlan, readStudySite, studySizing } from './study-site';

// Address-space v5 (#270) rejoins Voronoi fragments and snaps joints to exact storey planes.
const references = [
	['organic', 'voronoi-3d', true, 4418, 63358, 35808.56556784672],
	['free-quad', 'octet', false, 29256, 161040, 27130.132112918105],
	['square', 'octree', false, 6380, 43697, 28800]
] as const;

function isDeeplyFrozen(value: unknown, seen = new WeakSet<object>()): boolean {
	if (value === null || typeof value !== 'object' || seen.has(value)) return true;
	seen.add(value);
	return (
		Object.isFrozen(value) && Object.values(value).every((child) => isDeeplyFrozen(child, seen))
	);
}

test.each(references)(
	'%s × %s (basement %s) keeps reciprocal faces and the expected volume',
	(grid, lattice, basement, cellCount, faceCount, volume) => {
		const plan = createStudyPlan(grid);
		const result = addressSpaceOp.run(plan, {
			lattice,
			sizing: studySizing,
			basement
		});
		if (!result.ok) throw new Error(result.message);
		const site = result.value;
		expect(site.space.cells).toHaveLength(cellCount);
		expect(site.space.cells.reduce((count, { faces }) => count + faces.length, 0)).toBe(faceCount);

		expect(isDeeplyFrozen(site.lattice)).toBe(true);
		expect(isDeeplyFrozen(site.space.cells)).toBe(true);
		expect(latticeVolumes(site.lattice).reduce((total, cell) => total + cell, 0)).toBe(volume);

		const bays = new Map(site.lattice.cells.map((bay) => [bay.id, bay]));
		let datumPairs = 0;
		for (const { id, bay, level, depth, faces } of site.space.cells) {
			if (depth > 0) {
				expect(level).toBe(-1);
				expect(depth).toBe(1);
			}
			for (const face of faces) {
				if (face.across === null) continue;
				const peer = site.space.cell(face.across);
				if (peer?.faces.find(({ id }) => id === face.id)?.across !== id)
					throw new Error(`Nonreciprocal face on ${id}`);
				if (level === -1 && peer.level === 0) {
					const below = bays.get(bay);
					const above = bays.get(peer.bay);
					expect(below?.ceilingFace).toBe(above?.floorFace);
					datumPairs++;
				}
			}
		}
		expect(datumPairs > 0).toBe(basement);
		const view = readStudySite(site, plan, lattice);
		const state = createExample(view);
		const occupied = readCanonicalOccupied(view, state.occupancy, new Map(), 0);
		if (!occupied) throw new Error('Expected occupied site');

		if (grid === 'square') {
			const edgeCell = 'cell/-3,-4/0/level/0/octree/0/-5,-7,0/0';
			const neighbor = 'cell/-4,-4/0/level/0/octree/0/-6,-7,0/0';
			expect(site.space.boundary(edgeCell).some(({ across }) => across === neighbor)).toBe(true);
		}
	},
	30_000
);

test('a first selection preserves occupancy and the cached address result', () => {
	const lattice = 'octree';
	const plan = { revision: 'square', value: createStudyPlan('square') };
	const doc = createStudyDoc({
		lattice,
		basement: false,
		storeys: 4,
		steps: 0,
		suggestions: true,
		system: 'frame'
	});
	const runner = createStudyRunner();
	const result = runner.readSite(doc, plan, doc);
	if (!result.ok) throw new Error(result.message);
	const site = readStudySite(result.value, plan.value, lattice);
	const state = createExample(site);
	const [cell, module] = [...state.occupancy][0];
	const selected = clickModule(site, { state }, { kind: 'module', cell, module, socket: '' });
	expect(selected.selected).toBe(module);
	expect(selected.state).toBe(state);
	expect(runner.readSite(doc, plan, doc)).toBe(result);
	expect(site.space.cells).toHaveLength(6380);
});
