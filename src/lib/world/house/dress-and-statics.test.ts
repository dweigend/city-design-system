import { expect, test } from 'bun:test';
import { readDressDeadLoads, readHouseScale } from '../../domain/house-dress';
import { readLoadedStructure, readStructuralChecks } from '../architecture-structure';
import { runBearPhase } from './bear-phase';
import { buildBodies, wing } from './test-support-bodies';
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
		const bareOpenings = build(row).geometry.dress.openings;
		const bareWall = onEastWall(bareOpenings, 6);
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
		const { geometry } = build(withSibling);
		expect(geometry.bodies.find(({ id }) => id === 'box-1')?.type).toBe('box');
		const siblingWall = onEastWall(geometry.dress.openings, 6);
		expect(siblingWall.length).toBe(upperWall.length);
		expect(siblingWall.flatMap(({ faces }) => faces.flat()).every((point) => point[2] >= 3.5)).toBe(
			true
		);
		const edit = { kind: 'dress', options: { type: 'opening', on: 'base-1.east' } } as const;
		const openings = build(createEditedHouse(row, { action: 'add-part', part: edit })).geometry
			.dress.openings;
		expect(onEastWall(openings, 6).some(({ id }) => id.startsWith('opening-1/'))).toBe(true);
		expect(openings.filter(({ id }) => id.startsWith('opening/'))).toEqual(
			bareOpenings.filter((opening) => !bareWall.includes(opening))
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
	const field = { kind: 'dress', options: { type: 'field', on: 'base-1.top' } } as const;
	const dome = roof('dome');
	expect(build(addParts(neutral, [field, dome])).parts.at(-2)?.status).toBe('applied');
	expect(build(addParts(neutral, [dome, field])).parts.at(-1)?.status).toBe('skipped');
});

test('replacing a dome refits its asset and drops its incompatible planter load', () => {
	const settings = { typology: 'row', style: 'neutral' } as const;
	const porthole = {
		kind: 'dress',
		options: { type: 'asset', on: 'base-1', asset: 'porthole', forceKN: 2 }
	} as const;
	const planter = {
		kind: 'dress',
		options: { type: 'planting', on: 'base-1', forceKN: 5 }
	} as const;
	const mounted = [roof('dome'), porthole, planter];
	const flat = build(addParts(settings, [roof('flat'), porthole]));
	const replacement = build(addParts(settings, [...mounted, roof('flat')]));
	expect(replacement.geometry.dress.assets).toEqual(flat.geometry.dress.assets);
	expect(replacement.figures.heightM).toBe(flat.figures.heightM);
	expect(replacement.geometry.dress.plantings).toEqual([]);
	expect(replacement.parts.at(-2)).toMatchObject({ status: 'skipped', reason: 'no-fit' });
	expect(replacement.checks.forceBalance).toEqual(flat.checks.forceBalance);
	const wedge = build(addParts(settings, [...mounted, roof('wedge')]));
	expect(wedge.parts.slice(-3, -1)).toMatchObject([
		{ status: 'skipped', reason: 'no-fit' },
		{ status: 'skipped', reason: 'no-fit' }
	]);
	expect(wedge.geometry.dress.assets).toEqual([]);
	expect(wedge.checks.forceBalance).toEqual(
		build(addParts(settings, [roof('wedge')])).checks.forceBalance
	);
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
