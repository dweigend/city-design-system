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

// Structural and geometric references after #220 (single-plinth carrier + bear v3 line hierarchy).
const runReferences = [
	[
		'organic',
		false,
		'0c306ba2c1a7989822f23f5c8f7bf09cf5800d8f1bd4076dbdae2731e80b06c3',
		'5deb2988b48e78cbfff96e5dd6dca81477756b1dfef85a7511cde9b3b753b5a5'
	],
	[
		'organic',
		true,
		'f5d20fb096afbc0d7c2cbcece6a54c9d2600fab6cacca10eb564ff834ce6175a',
		'5deb2988b48e78cbfff96e5dd6dca81477756b1dfef85a7511cde9b3b753b5a5'
	],
	[
		'free-quad',
		false,
		'463a2af0ed50d02c5f7ca972d42304fb05e04334051ef23120057e26ca6e2264',
		'1d94c6ae91915a1f3883538c88c353eb2f5af47402ccad8f0ee248f9cbef48dc'
	],
	[
		'free-quad',
		true,
		'c72ceb578891088103b9b2d372d57927c240b098f904b1ffefe24aa3be9edcdf',
		'1d94c6ae91915a1f3883538c88c353eb2f5af47402ccad8f0ee248f9cbef48dc'
	],
	[
		'square',
		false,
		'6968ed5f81cba944ef559298a80b586c9df6b4992c1f788acaa759c3f3453499',
		'3576d25587c676b695b1892aaf9b57d7fb9a70f8fca67de90121129a153b4d06'
	],
	[
		'square',
		true,
		'3048398026ce8fec7712aa494573ac52e7c10413eb9284afa5d754760297adb2',
		'3576d25587c676b695b1892aaf9b57d7fb9a70f8fca67de90121129a153b4d06'
	]
] as const;

const references = [
	[
		'organic',
		'voronoi-3d',
		false,
		7731,
		66021,
		'58f380aa7aeececde26ac71c5667fb8c5523ecc2159ea97a8617277c4d0ece86',
		'68e04e5c6e2e27aeaef5ada192bdf560e98f043383ddcbd80941adb3965c4305',
		28646.85245427727
	],
	[
		'organic',
		'voronoi-3d',
		true,
		8859,
		73674,
		'cd0d096f6af118218974cc20cdedbd634837906113a09a10b213489b1b0e4c5a',
		'be462163144eda43685dd8d29ab34b82f60afef216bad5a9c91d6add549daa28',
		35808.565567846636
	],
	[
		'free-quad',
		'octet',
		false,
		29256,
		161040,
		'f3b9555603436b8d5f12357800f3b12712d1b9553ce31789c7d6afbe19397712',
		'b467a52dc70b49b3406ea18b7e9989c6a0dfc7dd5b6260f24517dad879e08cc1',
		27130.132112918105
	],
	[
		'free-quad',
		'octet',
		true,
		30503,
		168522,
		'b1a3a2f5d44c1220bbfd81a0d761a684a732e29d36d9b33f3970053eb121c219',
		'edeadb55ff89f195405db0a83340a79172795cd950e513a67f498c57c169758b',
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

test('a first selection preserves occupancy and the full version-four address result', () => {
	expect(addressSpaceOp.version).toBe('4');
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
