import './build-regressions.test';
import './house-frame.test';
import './dress-asset-loads.test';
import { expect, test } from 'bun:test';
import { readDressDeadLoads, readHouseScale } from '../../domain/house-dress';
import { readLoadedStructure, readStructuralChecks } from '../architecture-structure';
import { runBearPhase } from './bear-phase';
import { buildBodies, wing } from './body-test-fixture';
import { readHouseDeadLoads } from './dress-loads';
import {
	buildHouse,
	createEditedHouse,
	createHouseBuildContext,
	createHouseDocument,
	type HouseDocument,
	type HouseSettings,
	type PartSpec
} from './index';

function addParts(settings: HouseSettings, parts: readonly PartSpec[] = []) {
	return parts.reduce(
		(document, part) => createEditedHouse(document, { action: 'add-part', part }),
		createHouseDocument({ settings })
	);
}

function build(document: HouseDocument, neighbors: readonly HouseDocument[] = []) {
	const context = createHouseBuildContext(
		{
			version: 'scene/1',
			seed: 1,
			highestHouseNumber: 1 + neighbors.length,
			houses: [document, ...neighbors]
		},
		document.id
	);
	return buildHouse(document, context);
}

function roof(shape: string): PartSpec {
	return { kind: 'dress', options: { type: 'roof', on: 'base-1', shape } };
}

test('area and face-addressed dress loads preserve the applied-to-reacted force', () => {
	const document = createHouseDocument();
	const phase = buildBodies([wing(0)]);
	const { site, layout, loadCase } = runBearPhase(document, phase.context, phase);
	const items = [
		{ id: 'skin', host: 'wing-1/top', load: { kind: 'area', areaM2: 12, densityKNPerM2: 0.5 } },
		{ id: 'finish', host: 'wing-1', load: { kind: 'point', forceKN: 2 } }
	] as const;
	expect(readDressDeadLoads(items).map(({ forceKN }) => forceKN)).toEqual([6, 2]);
	const deadLoads = readHouseDeadLoads(items);
	expect(deadLoads).toEqual([
		{ body: 'wing-1', face: 'top', forceKN: 6 },
		{ body: 'wing-1', forceKN: 2 }
	]);
	const bare = readStructuralChecks(readLoadedStructure(loadCase, layout, site));
	const dressed = readStructuralChecks(readLoadedStructure(loadCase, layout, site, deadLoads));
	expect(dressed.unsupportedBodies).toEqual([]);
	expect(dressed.forceBalance.conserved).toBe(true);
	expect(dressed.forceBalance.appliedKN - bare.forceBalance.appliedKN).toBeCloseTo(8);
	expect(dressed.forceBalance.reactedKN - bare.forceBalance.reactedKN).toBeCloseTo(8);
});

function onEastWall(
	openings: ReturnType<typeof build>['geometry']['dress']['openings'],
	wallEast: number
) {
	return openings.filter(({ body, faces }) => {
		const points = faces.flat();
		const middle = points.reduce((sum, [east]) => sum + east, 0) / points.length;
		return body === 'base-1' && Math.abs(middle - wallEast) < 0.000001;
	});
}

test.each(['neutral', 'organic'] as const)(
	'a neighbor and a flush sibling hide %s panes only where they cover the wall',
	(style) => {
		const row = addParts({ typology: 'row', style, height: 7 });
		const neighbor = createHouseDocument({
			id: 'house-2',
			settings: {
				height: 3.5,
				site: { kind: 'polygon', at: [12, 0] }
			}
		});
		const bareWall = onEastWall(build(row).geometry.dress.openings, 6);
		expect(bareWall.length).toBeGreaterThan(0);
		const upperWall = onEastWall(build(row, [neighbor]).geometry.dress.openings, 6);
		expect(upperWall.length).toBeGreaterThan(0);
		expect(upperWall.length).toBeLessThan(bareWall.length);
		expect(upperWall.flatMap(({ faces }) => faces.flat()).every((point) => point[2] >= 3.5)).toBe(
			true
		);
		const withSibling = createEditedHouse(row, {
			action: 'add-part',
			part: {
				kind: 'mass',
				options: { type: 'box', role: 'annex', on: 'base-1.east', width: 3, depth: 12 }
			}
		});
		const siblingWall = onEastWall(build(withSibling).geometry.dress.openings, 6);
		expect(siblingWall.length).toBe(upperWall.length);
		expect(siblingWall.flatMap(({ faces }) => faces.flat()).every((point) => point[2] >= 3.5)).toBe(
			true
		);
	}
);

test('one active roof owns the roof load and dome caps alone', () => {
	const organic = { typology: 'row', style: 'organic' } as const;
	for (const shape of ['flat', 'wedge', 'cone', 'dome'] as const) {
		const result = build(addParts(organic, [roof(shape)]));
		expect(result.geometry.dress.roofs.map(({ shape }) => shape)).toEqual(
			shape === 'flat' ? [] : [shape]
		);
		expect(result.geometry.dress.plantings.some(({ slot }) => slot === 'planter')).toBe(
			shape === 'dome'
		);
		expect(result.checks.unsupportedBodies).toEqual([]);
		expect(result.checks.forceBalance.conserved).toBe(true);
	}
	const neutral = { typology: 'row', style: 'neutral' } as const;
	const bare = build(addParts(neutral)).checks.forceBalance;
	const dressed = build(addParts(neutral, [roof('dome')])).checks.forceBalance;
	const appliedIncrease = dressed.appliedKN - bare.appliedKN;
	expect(appliedIncrease).toBeGreaterThan(0);
	expect(dressed.reactedKN - bare.reactedKN).toBeCloseTo(appliedIncrease);
});

test('site area supplies dress scale and a courtyard planting fits in the free center', () => {
	expect([450, 451, 3999, 4000].map(readHouseScale)).toEqual([
		'calm',
		'regular',
		'regular',
		'large'
	]);
	const courtyard = build(
		addParts({ typology: 'courtyard' }, [
			{ kind: 'dress', options: { type: 'planting', on: 'wing-1' } }
		])
	);
	const tree = courtyard.geometry.dress.plantings;
	expect(tree.map(({ slot }) => slot)).toEqual(['trunk', 'crown']);
	const westFace = Math.min(...courtyard.geometry.bodies.map(({ bounds }) => bounds.min[0]));
	const points = tree.flatMap(({ faces }) => faces.flat());
	expect(points.every(([east]) => east < westFace)).toBe(true);
	expect(points.some(([east]) => east < 0)).toBe(true);
	expect(points.some(([east]) => east > 0)).toBe(true);
});
