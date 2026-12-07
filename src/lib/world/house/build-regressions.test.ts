import { expect, test } from 'bun:test';
import { readHouseScale } from '../../domain/house-dress';
import { readLoadedStructure } from '../architecture-structure';
import { readHouseBearings } from './bear-phase';
import { readBodySite } from './body-site';
import { runHouseBodyPhase } from './build-house';
import { createHouseStream } from './streams';
import {
	buildHouse,
	createEditedHouse,
	createHouseBuildContext,
	createHouseDocument,
	houseStructures,
	type HouseSettings,
	type PartSpec
} from './index';

function prepare(settings: HouseSettings, parts: readonly PartSpec[] = [], seed = 1) {
	const house = parts.reduce(
		(document, part) => createEditedHouse(document, { action: 'add-part', part }),
		createHouseDocument({ seed, settings })
	);
	const context = createHouseBuildContext(
		{ version: 'scene/1', seed, highestHouseNumber: 1, houses: [house] },
		house.id
	);
	return { house, context };
}

function build(settings: HouseSettings, parts: readonly PartSpec[] = [], seed = 1) {
	const { house, context } = prepare(settings, parts, seed);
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

test('a rotated 4000-square-meter site retains its large dress after translation', () => {
	const footprint = [
		[-40, -25],
		[40, -25],
		[40, 25],
		[-40, 25]
	] as const;
	const signatures = (
		[
			[0, 0],
			[523.4, 746.98]
		] as const
	).map((at) => {
		const { house, context } = prepare({
			typology: 'row',
			width: 80,
			style: 'memphis',
			site: { kind: 'polygon', footprint, at, rotate: 0.1 }
		});
		const { areaM2 } = readBodySite(house, context);
		expect(areaM2).toBe(4000);
		expect(readHouseScale(areaM2)).toBe('large');
		const { dress } = buildHouse(house, context).geometry;
		expect(dress.roofs.map(({ shape }) => shape)).toEqual(['wedge']);
		expect(dress.openings.length).toBeGreaterThan(0);
		return dress.openings.length;
	});
	expect(signatures[1]).toBe(signatures[0]);
});

test('gross floor area sums the actual three row story outlines', () => {
	const result = build({ typology: 'row', width: 12, height: 10.5 }, [], 7);
	expect(result.figures.footprintAreaM2).toBe(144);
	expect(result.figures.grossFloorAreaM2).toBeCloseTo(381.12);
});

test('an unhosted rooftop box carries the same load as a named attachment', () => {
	for (const structure of houseStructures) {
		const settings = { typology: 'row', height: 3.5, structure } as const;
		const options = { type: 'box', role: 'annex', width: 2, depth: 2, stories: 1 } as const;
		const rooftop = build(settings, [{ kind: 'mass', options: { ...options, elevationM: 3.5 } }]);
		const attached = build(settings, [{ kind: 'mass', options: { ...options, on: 'base-1' } }]);
		expect(rooftop.checks.unsupportedBodies).toEqual([]);
		expect(rooftop.checks.forceBalance).toEqual(attached.checks.forceBalance);
		expect(rooftop.checks.forceBalance.reactedKN).toBe(518);
		expect(rooftop.checks.forceBalance.appliedKN).toBe(518);
		const floating = build(settings, [{ kind: 'mass', options: { ...options, elevationM: 3.51 } }]);
		expect(floating.checks.unsupportedBodies).toEqual(['box-1']);
		expect(floating.checks.forceBalance.reactedKN).toBe(504);
	}
});

test('a box moved onto a roof has the same seat forces as a box built there', () => {
	const footprint = [
		[-12, -12],
		[12, -12],
		[12, 12],
		[-12, 12]
	] as const;
	for (const structure of houseStructures) {
		const settings = {
			typology: 'row',
			height: 3.5,
			structure,
			site: { kind: 'polygon', footprint }
		} as const;
		const options = { type: 'box', role: 'annex', width: 2, depth: 2, stories: 1 } as const;
		const readForces = (parts: readonly PartSpec[]) => {
			const { house, context } = prepare(settings, parts);
			const result = buildHouse(house, context);
			expect(result.parts.every(({ status }) => status === 'applied')).toBe(true);
			const phase = runHouseBodyPhase(house, context, createHouseStream(house));
			const { loadCase, layout, site } = readHouseBearings(house, context, phase);
			const { members, reactions } = readLoadedStructure(loadCase, layout, site).gravity;
			return { bodies: result.geometry.bodies, checks: result.checks, members, reactions };
		};
		const direct = readForces([
			{ kind: 'mass', options: { ...options, offsetM: [0, 0], elevationM: 3.5 } }
		]);
		const posed = readForces([
			{ kind: 'mass', options: { ...options, offsetM: [8, 0] } },
			{ kind: 'pose', options: { type: 'turn', on: 'box-1', offset: [-8, 0, 3.5] } }
		]);
		expect(direct.checks.forceBalance.reactedKN).toBe(518);
		expect(posed).toEqual(direct);
		const ground = readForces([{ kind: 'mass', options: { ...options, offsetM: [8, 0] } }]);
		const lowered = readForces([
			{ kind: 'mass', options: { ...options, offsetM: [0, 0], elevationM: 3.5 } },
			{ kind: 'pose', options: { type: 'turn', on: 'box-1', offset: [8, 0, -3.5] } }
		]);
		expect(lowered).toEqual(ground);
	}
});

test('a cut roof ring carries the tower shaft and crown in both structures', () => {
	const balances = houseStructures.map((structure) => {
		const tower = build({ typology: 'tower', height: 14, structure }, [
			{ kind: 'cut', options: { type: 'well', on: 'base-1.top' } }
		]);
		expect(tower.parts.at(-1)?.status).toBe('applied');
		expect(tower.checks.unsupportedBodies).toEqual([]);
		expect(tower.checks.forceBalance.conserved).toBe(true);
		expect(tower.checks.forceBalance.reactedKN).toBeCloseTo(tower.checks.forceBalance.appliedKN);
		return tower.checks.forceBalance.reactedKN;
	});
	expect(balances[0]).toBeCloseTo(balances[1]);
});

test('shell weight reaches the ground and only Frame rejects a shell crossing its lattice', () => {
	for (const structure of houseStructures) {
		const settings = { typology: 'row', height: 3.5, structure } as const;
		const bare = build(settings).checks.forceBalance.reactedKN;
		const band = build(settings, [{ kind: 'shell', options: { type: 'band', bandCount: 1 } }]);
		if (structure === 'frame') {
			expect(band.parts.at(-1)).toMatchObject({ status: 'skipped', reason: 'collision' });
			expect(band.geometry.shells).toEqual([]);
			expect(band.checks.forceBalance.reactedKN).toBe(bare);
		} else {
			expect(band.parts.at(-1)?.status).toBe('applied');
			expect(band.checks.forceBalance.reactedKN).toBeGreaterThan(bare);
		}
		const [thin, thick] = [0.2, 0.5].map((thicknessM) => {
			const result = build(settings, [{ kind: 'shell', options: { type: 'plate', thicknessM } }]);
			const { appliedKN, reactedKN } = result.checks.forceBalance;
			expect(result.parts.at(-1)?.status).toBe('applied');
			expect(result.checks.unsupportedBodies).toEqual([]);
			expect(reactedKN).toBeCloseTo(appliedKN);
			return reactedKN;
		});
		expect(thin).toBeGreaterThan(bare);
		expect(thick).toBeGreaterThan(thin);
	}
});

test('visible frame bay pitch and perimeter offset move their bars', () => {
	for (const structure of houseStructures) {
		const settings = { typology: 'row', height: 3.5, structure } as const;
		const bare = build(settings).checks.forceBalance;
		const grid = (bayM: number) =>
			build(settings, [{ kind: 'frame', options: { type: 'grid', bayM } }]);
		const perimeter = (offsetM: number) =>
			build(settings, [{ kind: 'frame', options: { type: 'exoskeleton', offsetM } }]);
		const narrow = grid(3);
		const columns = narrow.geometry.frameBars.filter(({ role }) => role === 'column');
		expect(columns.some(({ from }) => from[0] === -3 && from[1] === -6)).toBe(true);
		expect(narrow.geometry.frameBars.length).toBeGreaterThan(grid(6).geometry.frameBars.length);
		expect(narrow.checks.forceBalance).toEqual(bare);
		const furthestEast = (offsetM: number) =>
			Math.max(
				...perimeter(offsetM).geometry.frameBars.flatMap(({ from, to }) => [from[0], to[0]])
			);
		expect(furthestEast(2) - furthestEast(1)).toBeCloseTo(Math.SQRT1_2);
		expect(perimeter(2).checks.forceBalance).toEqual(bare);
		const oversized = build(settings, [
			{ kind: 'frame', options: { type: 'exoskeleton', offsetM: 1e9, bayM: 0.1 } },
			{ kind: 'frame', options: { type: 'grid', bayM: 3 } }
		]);
		expect(oversized.parts.at(-2)).toMatchObject({ status: 'skipped', reason: 'no-fit' });
		expect(oversized.geometry.frameBars).toEqual(narrow.geometry.frameBars);
		expect(oversized.checks.forceBalance).toEqual(bare);
	}
});

test('a raised row has no bearing in either structure', () => {
	const footprint = [
		[-20, -20],
		[20, -20],
		[20, 20],
		[-20, 20]
	] as const;
	for (const structure of houseStructures) {
		const result = build(
			{ typology: 'row', width: 12, height: 3.5, structure, site: { kind: 'polygon', footprint } },
			[{ kind: 'pose', options: { type: 'turn', on: 'base-1', offset: [0, 0, 0.25] } }]
		);
		expect(result.geometry.bodies[0].elevationM).toBe(0.25);
		expect(result.checks.unsupportedBodies).toEqual(['base-1']);
		expect(result.checks.forceBalance.reactedKN).toBe(0);
	}
});

test('gross floor area counts a through-core footprint once in either structure', () => {
	for (const structure of houseStructures) {
		const result = build({ typology: 'row', width: 12, height: 3.5, structure }, [
			{
				kind: 'mass',
				options: { type: 'box', role: 'core', through: ['base-1'], width: 2, depth: 2 }
			}
		]);
		expect(result.parts.at(-1)?.status).toBe('applied');
		expect(result.figures.grossFloorAreaM2).toBe(144);
	}
});

test('a one-story tower request builds only its base', () => {
	const result = build({ typology: 'tower', height: 3.5 });
	expect(result.geometry.bodies.map(({ id }) => id)).toEqual(['base-1']);
	expect(result.figures.stories).toBe(1);
});

test.each(['courtyard', 'row', 'hall'] as const)(
	'%s complexity changes the built plan',
	(typology) => {
		const settings = { typology, width: 12, height: 10.5 };
		const simple = build({ ...settings, complexity: 0 });
		const articulated = build({ ...settings, complexity: 1 });
		expect(articulated.parts.every(({ status }) => status === 'applied')).toBe(true);
		expect(articulated.figures.grossFloorAreaM2).not.toBe(simple.figures.grossFloorAreaM2);
	}
);
