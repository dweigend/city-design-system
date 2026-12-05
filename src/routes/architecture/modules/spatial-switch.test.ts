import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { latticeVolumes } from '../../../lib/domain/city-volume';
import { addressSpaceOp } from '../../../lib/world/architecture-graph';
import { createExample } from './example';
import { clickModule } from './interaction';
import { createStudyDoc } from './study-graph';
import { readCanonicalOccupied, runOccupiedStudy } from './study-execution';
import { createStudyRunner } from './study-runner';
import { createStudyPlan, readStudySite, studySizing } from './study-site';

// Frame and occupancy references at the study's default height.
const runReferences = [
	[
		'organic',
		false,
		'1826c6f11d4649e49766a7b1a92d41a5cdfb8a4e5114981bf7fa2435b536d0e0',
		'9f03bd1a7f1b97a23190499a6072e69a4e409c1592b5db1c0ee83e4dcad683ca'
	],
	[
		'organic',
		true,
		'99f4dad2402adcca0c3c670a4a2ca188d99d59355aafce9cfc129cd4c49c33b2',
		'9f03bd1a7f1b97a23190499a6072e69a4e409c1592b5db1c0ee83e4dcad683ca'
	],
	[
		'free-quad',
		false,
		'58696c99c2fb4b936e8b1ffa69472b7ada4a6570e0bf5e869227765ef28f9ab7',
		'6b3885b88534d6e97eac50cad5fec825b85bde29f3a8d47ce0983887dab5f2e0'
	],
	[
		'free-quad',
		true,
		'cc859c07cf31524c6ddc2598c47cb3956b23db6b574e06684fdcd6b2bca16b6e',
		'6b3885b88534d6e97eac50cad5fec825b85bde29f3a8d47ce0983887dab5f2e0'
	],
	[
		'square',
		false,
		'0ac657eaf715e8759469a83772d1f50f13c623f06a11c9067c74310ab2edbcc3',
		'dad1bca0c6deccee06062e91f50973bedd82924fc1ab702dcfd2c2b9a45eabed'
	],
	[
		'square',
		true,
		'f0f33bcee929126e1f1cad43a399723299adfa1516c03fea7789eae360dfe8c5',
		'dad1bca0c6deccee06062e91f50973bedd82924fc1ab702dcfd2c2b9a45eabed'
	]
] as const;

// Address-space v5 (#270) rejoins Voronoi fragments and snaps joints to exact storey planes.
const references = [
	[
		'organic',
		'voronoi-3d',
		false,
		3290,
		55705,
		'2ea4d91316c6bc358eb5a726e6a4e89b26d3b54c5f8e97c71b82d61fffae5d69',
		'10aede36f7f5de03868efe7015905eb4d466738d3d9dcb5fa70e97a813610993',
		28646.852454277363
	],
	[
		'organic',
		'voronoi-3d',
		true,
		4418,
		63358,
		'4ff2bfae229e34429a82309df585cece54e24ff5fde07659aed7dcd98450dfbb',
		'1e39d3e5387959f9e40e6c9ab8c006ff2e10aa47c89a0abbbc41b210e7df8f53',
		35808.56556784672
	],
	[
		'free-quad',
		'octet',
		false,
		29256,
		161040,
		'722750eae0ef9f90dcd020a32700616fb347c33bd5563764b19f3585fe3a53c5',
		'58b6ab3d6026006e0acc0eb61d1810ef24f2952de40e0cb1607cf5da53bb283f',
		27130.132112918105
	],
	[
		'free-quad',
		'octet',
		true,
		30503,
		168522,
		'47d2208374b4f9d138b2b3409232aa800827474f92baaf70bc7292cdca7f721e',
		'27515492075a19fa3ecef76d4c526bf481eea820b13598d3174ba073508bca50',
		33912.66514114762
	],
	[
		'square',
		'octree',
		false,
		6380,
		43697,
		'e7f757060d18042bee31c044ddf15635da05be45d19b01518015b93289d1d97a',
		'd82de2ed58019e5512752474dc203832e5f7a2f0cb34e7c02d9c1a3780566e5d',
		28800
	],
	[
		'square',
		'octree',
		true,
		7586,
		51287,
		'18ec3e63f05c859da4ec3717862410b8bf6c563fcc6475e623d016a76fcbb852',
		'67a0f71feb4cb62f214967577e7279035086c966c64478ca9d8ca61b68e2f9af',
		36000
	]
] as const;

function fingerprint(value: unknown) {
	return createHash('sha256')
		.update(
			JSON.stringify(value, (_key, child: unknown) =>
				child instanceof Map ? [...child] : child instanceof Set ? [...child] : child
			)
		)
		.digest('hex');
}

function isDeeplyFrozen(value: unknown, seen = new WeakSet<object>()): boolean {
	if (value === null || typeof value !== 'object' || seen.has(value)) return true;
	seen.add(value);
	return (
		Object.isFrozen(value) && Object.values(value).every((child) => isDeeplyFrozen(child, seen))
	);
}

test.each(references)(
	'%s × %s (basement %s) preserves the complete cold site',
	(grid, lattice, basement, cellCount, faceCount, latticeHash, addressHash, volume) => {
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
		expect(fingerprint(site.lattice)).toBe(latticeHash);
		expect(fingerprint(site.space.cells)).toBe(addressHash);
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
		const reference = runReferences.find(
			([carrier, below]) => carrier === grid && below === basement
		);
		if (!occupied || !reference) throw new Error('Expected the complete reference run');
		const [, , runHash, presetHash] = reference;
		const run = runOccupiedStudy(occupied, state.placed, { system: 'frame', suggestions: true });
		expect(fingerprint(state)).toBe(presetHash);
		expect(fingerprint([run.foundations, run.loads, run.gravity.reactions])).toBe(runHash);
		if (grid === 'square') {
			const edgeCell = 'cell/-3,-4/0/level/0/octree/0/-5,-7,0/0';
			const neighbor = 'cell/-4,-4/0/level/0/octree/0/-6,-7,0/0';
			expect(site.space.boundary(edgeCell).some(({ across }) => across === neighbor)).toBe(true);
		}
	},
	30_000
);

test('a first selection preserves occupancy and the full version-five address result', () => {
	expect(addressSpaceOp.version).toBe('5');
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
