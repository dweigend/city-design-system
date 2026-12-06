import { expect, test } from 'bun:test';
import {
	createMaterialLedger,
	createVolumePassportRegister,
	readMaterialReserve,
	readVolumeMerge,
	readVolumePassport,
	readVolumeStock,
	type VolumePassport
} from '../../domain/volume-passport';
import { Random } from '../../core/random';
import { buildSoilColumn } from '../../domain/subsurface';
import { buildRootDown, buildDigestAndFruit } from './index';

const owner = { ownerId: 'owner', ensembleId: 'site' };
const volume = (address: string, volumeM3: number, material: string): VolumePassport => ({
	address,
	volumeM3,
	siteAddress: 'yard',
	cells: [address],
	use: 'vacant',
	datum: 'above',
	owner,
	damage: 0,
	vacancy: { vacant: true, ticks: 10 },
	age: { buildPhase: 1, ageTicks: 10 },
	foundation: { kind: 'shallow', bearingStratum: 'sand-gravel', depthM: 1 },
	provenance: { material, history: [`built:${address}`] }
});

test('salvage and fruit conserve original material lots across a merge and repeated reclamation', () => {
	const a = volume('A', 8, 'masonry');
	const b = volume('B', 5, 'timber');
	const initial = {
		register: createVolumePassportRegister([a, b]),
		ledger: createMaterialLedger()
	};
	const salvage = buildDigestAndFruit(
		{ address: 'salvage-A', kind: 'reclaim', source: 'A' },
		initial
	);
	expect(readVolumeStock(salvage.register.volumes.A)).toEqual([]);
	expect(salvage.register.volumes.A.volumeM3).toBe(8);
	const merged = readVolumeMerge(
		salvage.register,
		[{ a: 'A', b: 'B', orientation: 'horizontal' }],
		['A', 'B'],
		{
			address: 'C',
			owner,
			siteAddress: 'yard'
		}
	);
	expect(merged.combined.volumeM3).toBe(13);
	expect(merged.combined.remainingStock).toMatchObject([
		{ source: 'B', volumeM3: 5, material: 'timber' }
	]);
	expect(merged.combined.provenance.history).toContain('built:A');
	expect(readVolumePassport(merged.register, 'A')).toBeUndefined();

	const fruit = buildDigestAndFruit(
		{
			address: 'fruit-A',
			kind: 'fruit',
			material: 'masonry',
			nutrientKg: 0.6,
			target: {
				address: 'A',
				siteAddress: 'yard',
				cells: ['A'],
				datum: 'above',
				owner,
				use: 'vacant',
				volumeM3: 3
			}
		},
		{ register: merged.register, ledger: salvage.ledger }
	);
	expect(fruit.register.volumes.A.provenance).toMatchObject({
		reclaimedFrom: 'A',
		history: ['built:A', 'A', 'deposit', 'fruit-A']
	});
	const combined = buildDigestAndFruit(
		{ address: 'salvage-C', kind: 'reclaim', source: 'C' },
		fruit
	);
	expect(readMaterialReserve(combined.ledger, 'timber').materialM3).toBe(5);
	expect(readMaterialReserve(combined.ledger, 'masonry').materialM3).toBe(5);
	expect(
		readMaterialReserve(combined.ledger).materialM3 + combined.register.volumes.A.volumeM3
	).toBe(13);
	expect(readVolumeStock(combined.register.volumes.C)).toEqual([]);
	expect(buildDigestAndFruit({ address: 'again', kind: 'reclaim', source: 'C' }, combined)).toBe(
		combined
	);
	expect(combined.ledger.lots.map(({ source }) => source)).toEqual(['A', 'B']);
	const recovered = buildDigestAndFruit(
		{ address: 'salvage-reused-A', kind: 'reclaim', source: 'A' },
		combined
	);
	expect(
		recovered.ledger.lots
			.filter(({ source }) => source === 'A')
			.map(({ origin }) => origin?.buildPhase)
	).toEqual([1, 2]);
	expect(readMaterialReserve(recovered.ledger, 'masonry').materialM3).toBe(8);
	expect(readMaterialReserve(recovered.ledger, 'timber').materialM3).toBe(5);
	expect(readVolumeStock(recovered.register.volumes.A)).toEqual([]);
	for (const source of ['A', 'C'])
		expect(buildDigestAndFruit({ address: 'again', kind: 'reclaim', source }, recovered)).toBe(
			recovered
		);
});

test('two generations sharing one origin address can coexist in one register', () => {
	const initial = {
		register: createVolumePassportRegister([
			volume('A', 6, 'masonry'),
			volume('B', 4, 'timber'),
			volume('D', 5, 'masonry')
		]),
		ledger: createMaterialLedger()
	};
	const merged = readVolumeMerge(
		initial.register,
		[{ a: 'A', b: 'B', orientation: 'horizontal' }],
		['A', 'B'],
		{ address: 'C', owner, siteAddress: 'yard' }
	);
	const salvaged = buildDigestAndFruit(
		{ address: 'salvage-D', kind: 'reclaim', source: 'D' },
		{ register: merged.register, ledger: initial.ledger }
	);
	const fruited = buildDigestAndFruit(
		{
			address: 'fruit-A',
			kind: 'fruit',
			material: 'masonry',
			nutrientKg: 0.4,
			target: {
				address: 'A',
				siteAddress: 'yard',
				cells: ['A'],
				datum: 'above',
				owner,
				use: 'vacant',
				volumeM3: 3
			}
		},
		salvaged
	);
	expect(
		readVolumeStock(fruited.register.volumes.C).map(({ source, buildPhase }) => [
			source,
			buildPhase
		])
	).toEqual([
		['A', 1],
		['B', 1]
	]);
	expect(
		readVolumeStock(fruited.register.volumes.A).map(({ source, buildPhase }) => [
			source,
			buildPhase
		])
	).toEqual([['A', 2]]);
});

test('U04 RootDown routes feeder loads through four distinct deposits to competent rock across seeds', () => {
	for (const seed of [3, 35, 91]) {
		const column = buildSoilColumn('root-core', 0, Random.create({ seed }));
		const root = buildRootDown(
			{
				address: 'load-core',
				position: [0, 0, 5],
				loadKn: 100,
				feeders: [{ address: 'branch', position: [2, 0, 8], loadKn: 50 }]
			},
			column,
			[]
		);
		const deposits = column.strata.filter(({ topZ }) => topZ > root.toe.position[2]);
		expect(deposits.map(({ kind }) => kind)).toEqual([
			'humus',
			'cultural',
			'clay-silt',
			'sand-gravel',
			'limestone-sandstone'
		]);
		expect(root.foundation.bearingStratum).toBe('limestone-sandstone');
		expect(root.gravity.reactions).toEqual([{ joint: root.toe.id, forceKN: 150 }]);
	}
});
