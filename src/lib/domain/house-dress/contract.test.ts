import { expect, test } from 'bun:test';
import type { BodyFace } from '../module-body';
import {
	buildDressField,
	type DressFieldPatch,
	buildFigureOpenings,
	buildRoofFaces,
	buildWindowBand,
	createShapedOutline,
	houseDressRoleNames,
	houseDressStyleIds,
	houseDressStyles,
	readBodyDressPatch,
	readDressDeadLoads,
	readWallFrame
} from './index';
import { example, courtyardOutline } from './example';

test('style rows expose all ordered body roles with immutable shared defaults', () => {
	for (const styleId of houseDressStyleIds) {
		const { roles } = houseDressStyles[styleId];
		expect(Object.keys(roles)).toEqual([...houseDressRoleNames]);
		expect(Object.isFrozen(roles.base.fill.types)).toBe(true);
		for (const role of houseDressRoleNames) expect(roles[role]).toBe(roles.base);
	}
	expect(houseDressStyles.memphis.roles.crown.roof.shapes).toEqual([
		'flat',
		'wedge',
		'cone',
		'dome',
		'flat'
	]);
	expect(houseDressStyles.neutral.roles.core.fill.types).toEqual(['box']);
	expect(houseDressStyles.memphis.roles.core.fill.types).toEqual([
		'box',
		'round',
		'box',
		'chamfer'
	]);
	expect(houseDressStyles.archigram.roles.core.fill.types).toEqual(['capsule']);
	expect(houseDressStyles.organic.roles.core.fill.types).toEqual(['pod']);
});

test('roofs retain edge zero, vertex mean and ordered solid faces', () => {
	const { wedge, dome } = example();
	expect(wedge[1][0]).toEqual([0, 0, 6.24]);
	expect(wedge[1][2]).toEqual([12, 8, 8]);
	expect(dome).toHaveLength(17);
	expect(dome.at(-1)?.at(-1)).toEqual([6, 4, 8]);
	expect(buildRoofFaces('flat', courtyardOutline, 6, 2)).toEqual([]);
	expect(createShapedOutline('capsule', courtyardOutline, 1, 0.72).length).toBeGreaterThan(4);
});

test('pods round the corners of their inset outline', () => {
	const podOutline = createShapedOutline('pod', courtyardOutline, 1, 0.72);
	const boxOutline = createShapedOutline('box', courtyardOutline, 1, 0.72);
	expect(podOutline.length).toBeGreaterThan(boxOutline.length);
	expect(podOutline).toEqual(createShapedOutline('round', courtyardOutline, 1, 0.72));
});

test('window bands use resolved metric intervals and figure reads stay in pane order', () => {
	const wall = readWallFrame(courtyardOutline, 0);
	const windows = buildWindowBand(wall, { elevationM: 3, heightM: 2, ground: false, scale: 1 });
	expect(windows.map(({ rect }) => rect)).toEqual([
		[2.25, 3.9, 3.75, 5],
		[8.25, 3.9, 9.75, 5]
	]);
	const decisions: number[] = [];
	const figures = buildFigureOpenings(wall, {
		centerElevationM: 4,
		heightM: 3,
		gapM: 0.5,
		flat: true,
		pitchM: 3,
		sizeM: 0.5,
		collar: true,
		visible: { rectangles: [[0, 3, 6, 5]], toleranceM: 0 },
		readShape: (index) => {
			decisions.push(index);
			return 'round';
		}
	});
	expect(decisions).toEqual([0, 1, 2, 3]);
	expect(figures.panes).toHaveLength(2);
	expect(figures.collars).toHaveLength(2);
	expect(figures.panes[0]()[0].length).toBeGreaterThan(4);
	const zeroFigures = buildFigureOpenings(wall, {
		centerElevationM: 4,
		heightM: 3,
		gapM: 0.5,
		flat: false,
		pitchM: 3,
		sizeM: 0,
		collar: true,
		readShape: () => 'round'
	});
	expect([zeroFigures.panes.length, zeroFigures.collars.length]).toEqual([1, 1]);
});

const faceId = { body: 'hall', face: 'front' };
const rotatedFace: BodyFace = {
	id: faceId,
	source: faceId,
	frame: 'world',
	parent: 'hall',
	slot: 'wall',
	role: 'exterior',
	opening: null,
	outerM: [
		[2, 1, 0],
		[2, 7, 0],
		[2, 7, 4],
		[2, 1, 4]
	],
	holesM: [
		[
			[2, 2, 1],
			[2, 2, 3],
			[2, 4, 3],
			[2, 4, 1]
		],
		[
			[2, 3, 2],
			[2, 3, 3],
			[2, 5, 3],
			[2, 5, 2]
		]
	]
};

test('fields cut the union of rectangular holes on a rotated body face', () => {
	const patch = readBodyDressPatch(rotatedFace);
	expect(patch.origin).toEqual([2, 1, 0]);
	expect(patch.across).toEqual([0, 1, 0]);
	expect(patch.openings).toEqual([
		[1, 1, 3, 3],
		[2, 2, 4, 3]
	]);
	const { areaM2, surface } = buildDressField(patch, 'stripe');
	expect(areaM2).toBe(19);
	expect(surface.triangles).toBeGreaterThan(0);
	const reduced = buildDressField({ ...patch, budget: 0 }, 'stripe');
	expect(reduced.areaM2).toBe(19);
	expect(reduced.surface.triangles).toBe(0);
});

test('body dress patches require finite nonnegative thickness in meters', () => {
	expect(readBodyDressPatch(rotatedFace).thickness).toBe(0);
	expect(readBodyDressPatch(rotatedFace, 0.2).thickness).toBe(0.2);
	for (const thicknessM of [-0.2, Number.POSITIVE_INFINITY, Number.NaN]) {
		expect(() => readBodyDressPatch(rotatedFace, thicknessM)).toThrow(RangeError);
	}
});

test('fields reject polygonal holes and concave outlines explicitly', () => {
	expect(() =>
		readBodyDressPatch({
			...rotatedFace,
			holesM: [
				[
					[2, 2, 1],
					[2, 4, 3],
					[2, 4, 1]
				]
			]
		})
	).toThrow(/rectangular/i);
	expect(() =>
		readBodyDressPatch({
			...rotatedFace,
			holesM: [],
			outerM: [
				[2, 1, 0],
				[2, 7, 0],
				[2, 4, 2],
				[2, 7, 4],
				[2, 1, 4]
			]
		})
	).toThrow(/convex/i);
	const patch = readBodyDressPatch(rotatedFace);
	const polygonalOpening = [
		[1, 1],
		[1, 3],
		[3, 3]
	];
	expect(() =>
		buildDressField(
			{ ...patch, openings: [polygonalOpening] } as unknown as DressFieldPatch,
			'stripe'
		)
	).toThrow(/rectangular/i);
});

test('dress loads retain item and host order and use supplied physical units', () => {
	expect(
		readDressDeadLoads([
			{ id: 'field', host: 'base', load: { kind: 'area', areaM2: 12, densityKNPerM2: 0.5 } },
			{ id: 'rim', host: 'base', load: { kind: 'volume', volumeM3: 0.5, densityKNPerM3: 18 } },
			{ id: 'tree', host: 'court', load: { kind: 'point', forceKN: 2 } },
			{ id: 'cap', host: 'base', skipped: true, load: { kind: 'point', forceKN: 3 } },
			{ id: 'opening', host: 'base' }
		])
	).toEqual([
		{ id: 'field', host: 'base', forceKN: 6 },
		{ id: 'rim', host: 'base', forceKN: 9 },
		{ id: 'tree', host: 'court', forceKN: 2 },
		{ id: 'cap', host: 'base', forceKN: 0 },
		{ id: 'opening', host: 'base', forceKN: 0 }
	]);
});
