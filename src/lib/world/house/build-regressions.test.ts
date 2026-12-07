import { expect, test } from 'bun:test';
import {
	buildHouse,
	createEditedHouse,
	createHouseBuildContext,
	createHouseDocument,
	type HouseSettings,
	type PartSpec
} from './index';

function build(settings: HouseSettings, parts: readonly PartSpec[] = []) {
	const house = parts.reduce(
		(document, part) => createEditedHouse(document, { action: 'add-part', part }),
		createHouseDocument({ seed: 1, settings })
	);
	const context = createHouseBuildContext(
		{ version: 'scene/1', seed: 1, highestHouseNumber: 1, houses: [house] },
		house.id
	);
	return buildHouse(house, context);
}

test.each(['base-1.east', 'base-1'] as const)('a posed annex loses contact with %s', (on) => {
	const result = build({ typology: 'row', style: 'neutral' }, [
		{ kind: 'mass', options: { type: 'box', role: 'annex', on } },
		{ kind: 'pose', options: { type: 'turn', on: 'box-1', offset: [100, 0, 9] } }
	]);
	expect(result.parts.at(-1)?.status).toBe('applied');
	expect(result.checks.unsupportedBodies).toEqual(['box-1']);
	expect(result.checks.forceBalance.conserved).toBe(false);
});

test('explicit site offsets cannot overhang the footprint', () => {
	for (const east of [5, 100]) {
		const result = build({ typology: 'courtyard' }, [
			{ kind: 'mass', options: { type: 'box', role: 'annex', offsetM: [east, 0] } }
		]);
		expect(result.parts.at(-1)).toMatchObject({ status: 'skipped', reason: 'no-fit' });
	}
});

test('a translated and rotated site preserves the row footprint and dimensions', () => {
	const translation = [523.4, 746.98] as const;
	const origin = build({ typology: 'row', site: { kind: 'polygon', rotate: 0.31 } });
	const translated = build({
		typology: 'row',
		site: { kind: 'polygon', rotate: 0.31, at: translation }
	});
	expect(origin.figures.footprintAreaM2).toBe(144);
	expect(translated.figures.footprintAreaM2).toBe(origin.figures.footprintAreaM2);
	const reference = origin.geometry.bodies[0].polygonalFaces.flat();
	const shifted = translated.geometry.bodies[0].polygonalFaces.flat();
	expect(shifted).toHaveLength(reference.length);
	for (const [index, [east, north, elevation]] of shifted.entries()) {
		expect(east - translation[0]).toBeCloseTo(reference[index][0], 10);
		expect(north - translation[1]).toBeCloseTo(reference[index][1], 10);
		expect(elevation).toBeCloseTo(reference[index][2], 10);
	}
});

test('a large Memphis build uses the large roof and opening rules', () => {
	const result = build({ typology: 'row', style: 'memphis', width: 64 });
	expect(result.geometry.dress.roofs.map(({ shape }) => shape)).toEqual(['wedge']);
	expect(
		result.geometry.dress.openings.some(({ faces }) => faces.flat().some(([, , z]) => z > 3.5))
	).toBe(false);
});

test('neutral opening bands honor authored pitch and size', () => {
	const openings = (pitchM: number, sizeM: number) =>
		build({ typology: 'row', style: 'neutral' }, [
			{ kind: 'dress', options: { type: 'opening', on: 'base-1.east', pitchM, sizeM } }
		]).geometry.dress.openings.filter(({ id }) => id.startsWith('opening-1/'));
	const dense = openings(0.1, 0.05);
	expect(dense.length).toBeGreaterThan(40);
	expect(openings(100, 0.05)).toEqual([]);
	const width = (panes: ReturnType<typeof openings>) => {
		const north = panes[0].faces.flat().map(([, north]) => north);
		return Math.max(...north) - Math.min(...north);
	};
	expect(width(openings(2, 0.2))).toBeCloseTo(0.2);
	expect(width(openings(2, 0.8))).toBeCloseTo(0.8);
});

test('the reported height reaches the dome apex', () => {
	const result = build({ typology: 'row', style: 'neutral' }, [
		{ kind: 'dress', options: { type: 'roof', on: 'base-1', shape: 'dome' } }
	]);
	const apex = Math.max(
		...result.geometry.dress.roofs.flatMap(({ faces }) => faces.flat().map((point) => point[2]))
	);
	expect(apex).toBeCloseTo(18.725);
	expect(result.figures.heightM).toBe(apex);
});
