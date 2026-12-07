import { expect, test } from 'bun:test';
import { readAsset } from '../asset-registry';
import {
	buildHouse,
	createEditedHouse,
	createHouseBuildContext,
	createHouseDocument,
	createEditedScene,
	createSceneDocument,
	houseStructures,
	listHouseVariants,
	styleIds,
	typologyIds,
	type HouseDocument,
	type PartSpec
} from './index';

function build(document: HouseDocument) {
	const context = createHouseBuildContext(
		{ version: 'scene/1', seed: 7, highestHouseNumber: 1, houses: [document] },
		document.id
	);
	return buildHouse(document, context);
}

test.each(['row', 'hall'] as const)('a %s keeps its parts across styles', (typology) => {
	for (const width of [12, 64]) {
		const neutral = createHouseDocument({ settings: { typology, width, height: 3.5 } });
		const organic = build({ ...neutral, style: 'organic' });
		expect(organic.parts).toEqual(build(neutral).parts);
		expect(organic.geometry.bodies[0].type).toBe('pod');
	}
});

for (const typology of typologyIds)
	for (const structure of houseStructures)
		test(`${typology} retains founded geometry in twelve variants on ${structure}`, () => {
			const silhouettes = new Set<string>();
			for (const style of styleIds) {
				const document = createHouseDocument({ seed: 7, settings: { typology, structure, style } });
				const variants = listHouseVariants(document, 12);
				expect(variants).toHaveLength(12);
				for (const variant of variants) {
					const result = build(variant);
					expect(result.parts.every(({ status }) => status === 'applied')).toBe(true);
					expect(result.checks.unsupportedBodies).toEqual([]);
					expect(result.checks.forceBalance.conserved).toBe(true);
					silhouettes.add(
						JSON.stringify(result.geometry.bodies.map(({ polygonalFaces }) => polygonalFaces))
					);
				}
			}
			expect(silhouettes.size).toBeGreaterThan(1);
		}, 60_000);

test.each(houseStructures)(
	'the eight target-syntax user parts apply on a Memphis %s courtyard',
	(structure) => {
		const parts: PartSpec[] = [
			{ kind: 'mass', options: { type: 'box', role: 'annex', stories: 3 } },
			{ kind: 'span', options: { type: 'stair', from: 'wing-1.west', to: 'box-1.east' } },
			{ kind: 'cut', options: { type: 'loggia', on: 'wing-1', story: 2 } },
			{ kind: 'dress', options: { type: 'roof', on: 'core-1', shape: 'dome' } },
			{ kind: 'dress', options: { type: 'asset', on: 'core-1', asset: 'porthole' } },
			{ kind: 'frame', options: { type: 'mast' } },
			{ kind: 'shell', options: { type: 'tensile-sail', on: 'core-1' } },
			{ kind: 'pose', options: { type: 'turn', on: 'wing', yaw: 0.3 } }
		];
		const courtyardScene = createEditedScene(createSceneDocument({ seed: 7 }), {
			action: 'add-house',
			source: {
				typology: 'courtyard',
				style: 'memphis',
				width: 12,
				height: 10.5,
				complexity: 0.4,
				structure
			}
		});
		const [courtyard] = courtyardScene.houses;
		const edited = parts.reduce(
			(document, part) => createEditedHouse(document, { action: 'add-part', part }),
			courtyard
		);
		const result = build(edited);
		const userParts = result.parts.filter(({ part }) => 'id' in part);
		expect(
			userParts.map(({ part, status, ...reading }) => [
				part.options.type,
				status === 'skipped' && 'reason' in reading ? reading.reason : status
			])
		).toEqual([
			['box', 'applied'],
			['turn', 'applied'],
			['loggia', 'applied'],
			['tensile-sail', 'applied'],
			['stair', 'applied'],
			['mast', 'applied'],
			['roof', 'applied'],
			['asset', 'applied']
		]);
		expect(result.checks.unsupportedBodies).toEqual([]);
		expect(result.checks.forceBalance.conserved).toBe(true);
		expect(readAsset('porthole').tags).toContain('dome-apex');
	}
);
