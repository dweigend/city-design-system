import { expect, test } from 'bun:test';
import { Random } from '../../core/random';
import { buildBodies, wing } from './test-support-bodies';
import { runDressPhase } from './dress-phase';
import {
	buildHouse,
	createEditedHouse,
	createHouseBuildContext,
	createHouseDocument,
	createTypologyPart,
	type PartSpec
} from './index';

test('an earlier skipped body does not change the seed of a later asset placement', () => {
	const document = createHouseDocument();
	const asset: PartSpec = {
		kind: 'dress',
		options: { type: 'asset', asset: 'surface/card', on: 'wing' }
	};
	const firstWing = createTypologyPart('mass', { type: 'box', role: 'wing', width: () => 0 });
	const placed = buildBodies([wing(-4), wing(4)], [asset]);
	const skipped = buildBodies([firstWing, wing(4)], [asset]);
	const random = Random.create({ seed: document.seed });
	const complete = runDressPhase(document, placed.context, placed, random);
	const partial = runDressPhase(document, skipped.context, skipped, random);
	expect(partial.parts[0]).toMatchObject({
		bodies: [
			{ body: 'wing-1', status: 'skipped', reason: 'skipped-target' },
			{ body: 'wing-2', status: 'applied' }
		]
	});
	const rightAsset = complete.geometry.assets.find(({ body }) => body === 'wing-2');
	if (!rightAsset) throw new Error('Expected the east wing asset');
	expect(rightAsset.seed).toBe(random.derive('part/asset-1').derive('wing-2/asset').seed);
	expect(partial.geometry.assets).toEqual([rightAsset]);
});

test('a face field adds its authored load once and unknown dress assets skip', () => {
	const row = createHouseDocument({ settings: { typology: 'row' } });
	const field = createEditedHouse(row, {
		action: 'add-part',
		part: {
			kind: 'dress',
			options: { type: 'field', on: 'base-1.top', family: 'card', forceKN: 4 }
		}
	});
	const dressed = createEditedHouse(field, {
		action: 'add-part',
		part: { kind: 'dress', options: { type: 'asset', on: 'base-1', asset: 'unknown-asset' } }
	});
	const context = createHouseBuildContext(
		{ version: 'scene/1', seed: 1, highestHouseNumber: 1, houses: [row] },
		row.id
	);
	const bare = buildHouse(row, context);
	const result = buildHouse(dressed, context);
	expect(result.geometry.dress.fields).toHaveLength(1);
	const [roof] = bare.geometry.bodies[0].polygonalFaces.filter((face) =>
		face.every((point) => point[2] === bare.geometry.bodies[0].bounds.max[2])
	);
	const east = roof.map((point) => point[0]);
	const north = roof.map((point) => point[1]);
	const roofArea =
		(Math.max(...east) - Math.min(...east)) * (Math.max(...north) - Math.min(...north));
	expect(result.geometry.dress.fields[0]?.areaM2).toBeCloseTo(roofArea);
	expect(result.parts.at(-1)).toMatchObject({ status: 'skipped', reason: 'no-fit' });
	expect(result.checks.forceBalance.appliedKN - bare.checks.forceBalance.appliedKN).toBeCloseTo(4);
	expect(result.checks.forceBalance.conserved).toBe(true);
});
