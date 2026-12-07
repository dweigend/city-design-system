import { expect, mock, test } from 'bun:test';
import * as randomModule from '../../core/random';
import { Random } from '../../core/random';
import { readLoopAreaVector } from '../../core/geometry';
import { required } from '../../core/invariant';
import { encodeKey } from '../../core/ref';
import { listTestHouseFixtures } from './test-support-houses';
import {
	buildHouse,
	createEditedScene,
	createHouseBuildContext,
	createSceneDocument,
	createTypologyPart,
	readHouse,
	validateHouse,
	houseStructures,
	styleIds,
	typologyIds,
	type HouseDocument,
	type HouseResult,
	type HouseSettings,
	type PartId,
	type PartSpec,
	type SceneDocument,
	type Typology
} from './index';

// Accepted build examples of the house engine at world level (house-engine.md "Contract
// examples"). They need no facade: they run against the world functions of `world/house`.
// The remaining examples are enabled as the typologies meet their fixture contracts.

const memphisCourtyardSettings: HouseSettings = {
	typology: 'courtyard',
	style: 'memphis',
	width: 12,
	height: 10.5,
	complexity: 0.4
};

/** A scene (seed 7 unless given) with one house `house-1` carrying the given user parts. */
function createSceneWithHouse(
	settings: HouseSettings,
	parts: readonly PartSpec[] = [],
	sceneSeed = 7
) {
	const sceneWithHouse = createEditedScene(createSceneDocument({ seed: sceneSeed }), {
		action: 'add-house',
		source: settings
	});
	return parts.reduce(
		(scene, part) =>
			createEditedScene(scene, {
				action: 'edit-house',
				houseId: 'house-1',
				edit: { action: 'add-part', part }
			}),
		sceneWithHouse
	);
}

/** Builds `house-1` of a scene in its scene context and reads it. */
function readFirstHouseResult(scene: SceneDocument): HouseResult {
	const [firstHouse] = scene.houses;
	if (firstHouse === undefined) throw new RangeError('The scene has no house');
	return readHouse(buildHouse(firstHouse, createHouseBuildContext(scene, firstHouse.id)));
}

/** The reading of one user part. */
const findUserReading = (result: HouseResult, partId: PartId) =>
	result.parts.find(({ part }) => 'id' in part && part.id === partId);

/** Wraps a stream so every draw logs its stream key; `derive` extends the key with `/<key>`. */
function countDraws(random: Random, drawLog: string[], streamKey: string): Random {
	return {
		algorithm: random.algorithm,
		get seed() {
			return random.seed;
		},
		get state() {
			return random.state;
		},
		set state(restoredState) {
			random.state = restoredState;
		},
		number(options) {
			drawLog.push(streamKey);
			return random.number(options);
		},
		sample<T>(source: readonly T[]): T[] {
			drawLog.push(streamKey);
			return random.sample(source);
		},
		copy: () => countDraws(random.copy(), drawLog, streamKey),
		derive: (key) => countDraws(random.derive(key), drawLog, `${streamKey}/${key}`)
	};
}

/** Runs `run` while every stream of `core/random` logs its draws; restores the module after.
 * Each caller uses its own scene seed, so no cached build from another example can hide draws. */
function runWithDrawLog(run: (drawLog: string[]) => void) {
	const drawLog: string[] = [];
	const originalRandomModule = { ...randomModule };
	const createRandom = originalRandomModule.Random.create;
	mock.module('../../core/random', () => ({
		...originalRandomModule,
		Random: Object.freeze({
			create: (options?: Parameters<typeof createRandom>[0]) =>
				countDraws(createRandom(options), drawLog, 'house')
		})
	}));
	try {
		run(drawLog);
	} finally {
		mock.module('../../core/random', () => originalRandomModule);
	}
}

test('HE4: the tower typology names its bodies per role and draws only on demand', () => {
	const tower: Typology = ({ width, stories, random }) => [
		createTypologyPart('mass', { type: 'box', role: 'base', width, stories: 2 }),
		createTypologyPart('mass', { type: 'box', role: 'shaft', on: 'base-1', stories: stories - 3 }),
		createTypologyPart('pose', {
			type: 'twist',
			on: 'shaft-1',
			angle: () => random.derive('shaft-1/twist-angle').number({ min: 0, max: 0.4 })
		}),
		createTypologyPart('mass', { type: 'round', role: 'crown', on: 'shaft-1', stories: 1 }),
		createTypologyPart('mass', {
			type: 'box',
			role: 'core',
			through: ['base-1', 'shaft-1', 'crown-1']
		})
	];
	const drawLog: string[] = [];
	const typologyStream = Random.create({ seed: 7 }).derive('typology/tower/0');
	const towerParts = tower({
		width: 8,
		depth: 8,
		offsetM: [0, 0],
		height: 21,
		complexity: 0.5,
		stories: 7,
		random: countDraws(typologyStream, drawLog, 'typology/tower/0')
	});
	expect(drawLog).toEqual([]);
	expect(towerParts.map(({ options }) => options.on)).toEqual([
		undefined,
		'base-1',
		'shaft-1',
		'shaft-1',
		undefined
	]);
	const twistAngle = towerParts[2]?.kind === 'pose' ? towerParts[2].options.angle : undefined;
	if (typeof twistAngle === 'function') twistAngle();
	expect(drawLog).toEqual(['typology/tower/0/shaft-1/twist-angle']);

	const towerScene = createSceneWithHouse({ typology: 'tower', height: 21 });
	const [towerDocument] = towerScene.houses;
	const { parts } = readFirstHouseResult(towerScene);
	expect(parts.map(({ part }) => part.kind)).toEqual(['mass', 'mass', 'mass', 'mass', 'pose']);
	expect(parts.every(({ status }) => status === 'applied')).toBe(true);
	expect(parts.flatMap(({ body }) => (body === undefined ? [] : [body]))).toEqual([
		'base-1',
		'shaft-1',
		'crown-1',
		'core-1'
	]);
	const twistReading = parts.find(({ part }) => part.kind === 'pose');
	const builtTwistAngle =
		twistReading?.part.kind === 'pose' ? twistReading.part.options.angle : undefined;
	const documentedTwistAngle = Random.create({ seed: towerDocument?.seed })
		.derive(`typology/tower/${towerDocument?.variation}`)
		.derive('shaft-1/twist-angle')
		.number({ min: 0, max: 0.4 });
	expect(builtTwistAngle).toBe(documentedTwistAngle);
});

test('HE4: a twist on a missing body causes no draw and shifts no other draw', () => {
	runWithDrawLog((drawLog) => {
		const tallTowerSettings: HouseSettings = { typology: 'tower', height: 21 };
		const twistSceneSeed = 31;
		const untouchedTower = readFirstHouseResult(
			createSceneWithHouse(tallTowerSettings, [], twistSceneSeed)
		);
		const untouchedDraws = [...drawLog];
		expect(untouchedDraws.length).toBeGreaterThan(0);
		expect(untouchedDraws).toContain('house/typology/tower/0/shaft-1/twist-angle');
		drawLog.length = 0;
		const twistedTower = readFirstHouseResult(
			createSceneWithHouse(
				tallTowerSettings,
				[{ kind: 'pose', options: { type: 'twist', on: 'wing-9' } }],
				twistSceneSeed
			)
		);
		expect(drawLog).toEqual(untouchedDraws);
		expect(findUserReading(twistedTower, 'twist-1')).toMatchObject({
			status: 'skipped',
			reason: 'missing-target',
			bodies: [{ body: 'wing-9', status: 'skipped', reason: 'missing-target' }]
		});
		expect(twistedTower.parts.filter(({ part }) => !('id' in part))).toEqual([
			...untouchedTower.parts
		]);
		const expectedFigures = { ...untouchedTower.figures };
		expectedFigures.partCount++;
		expectedFigures.skippedPartCount++;
		expect(twistedTower.figures).toEqual(expectedFigures);
	});
});

test('HE4: draws are keyed per body: a skipped wing never draws, a colliding wing may', () => {
	runWithDrawLog((drawLog) => {
		// box-1 is a wing on a missing base, so it is skipped; the annex box-3 keeps box-2 from turning.
		const towerResult = readFirstHouseResult(
			createSceneWithHouse(
				{ typology: 'tower', height: 21 },
				[
					{ kind: 'mass', options: { type: 'box', role: 'wing', on: 'base-9' } },
					{ kind: 'mass', options: { type: 'box', role: 'wing', on: 'base-1.east' } },
					{ kind: 'mass', options: { type: 'box', role: 'annex', on: 'box-2.east' } },
					{ kind: 'pose', options: { type: 'turn', on: 'wing', yaw: 0.3 } }
				],
				37
			)
		);
		expect(findUserReading(towerResult, 'turn-1')).toMatchObject({
			status: 'skipped',
			reason: 'skipped-target',
			bodies: [
				{ body: 'box-1', status: 'skipped', reason: 'skipped-target' },
				{ body: 'box-2', status: 'skipped', reason: 'collision' }
			]
		});
		// Draws keyed with box-2 are allowed: it was evaluated for fit.
		expect(drawLog.filter((streamKey) => streamKey.startsWith('house/part/turn-1/box-1/'))).toEqual(
			[]
		);
	});
});

test('HE4: a turn on every wing applies on wing-1 and collides on wing-2', () => {
	// The annex on the east side of wing-2 leaves wing-2 no room to turn.
	const courtyardResult = readFirstHouseResult(
		createSceneWithHouse(memphisCourtyardSettings, [
			{ kind: 'mass', options: { type: 'box', role: 'annex', on: 'wing-2.east' } },
			{ kind: 'pose', options: { type: 'turn', on: 'wing', yaw: 0.3 } }
		])
	);
	const turnReading = findUserReading(courtyardResult, 'turn-1');
	expect(turnReading?.status).toBe('applied');
	expect(turnReading?.bodies).toContainEqual({ body: 'wing-1', status: 'applied' });
	expect(turnReading?.bodies).toContainEqual({
		body: 'wing-2',
		status: 'skipped',
		reason: 'collision'
	});
});

test('HE4: a part that fails on every body takes the reason of the first body', () => {
	// Two user wings on a tower: box-1 stands on a missing base, box-2 has one story only and is
	// attached at the east side of base-1, clear of shaft-1.
	const towerResult = readFirstHouseResult(
		createSceneWithHouse({ typology: 'tower' }, [
			{ kind: 'mass', options: { type: 'box', role: 'wing', on: 'base-9' } },
			{ kind: 'mass', options: { type: 'box', role: 'wing', on: 'base-1.east', stories: 1 } },
			{ kind: 'cut', options: { type: 'loggia', on: 'wing', story: 4 } }
		])
	);
	expect(findUserReading(towerResult, 'loggia-1')).toMatchObject({
		status: 'skipped',
		reason: 'skipped-target',
		bodies: [
			{ body: 'box-1', status: 'skipped', reason: 'skipped-target' },
			{ body: 'box-2', status: 'skipped', reason: 'no-fit' }
		]
	});
});

test('HE4: a stair to a missing port is skipped and lists both port bodies', () => {
	const courtyardResult = readFirstHouseResult(
		createSceneWithHouse(memphisCourtyardSettings, [
			{ kind: 'span', options: { type: 'stair', from: 'wing-1.east', to: 'wing-9.west' } }
		])
	);
	expect(findUserReading(courtyardResult, 'stair-1')).toMatchObject({
		status: 'skipped',
		reason: 'missing-target',
		bodies: [
			{ body: 'wing-1', status: 'skipped', reason: 'missing-target' },
			{ body: 'wing-9', status: 'skipped', reason: 'missing-target' }
		]
	});
});

test('HE4: a mass through a skipped body is skipped and lists every target body', () => {
	// box-1 stands on a missing base, so it is skipped; box-2 is attached at base-1 and runs
	// through box-1.
	const towerResult = readFirstHouseResult(
		createSceneWithHouse({ typology: 'tower' }, [
			{ kind: 'mass', options: { type: 'box', role: 'annex', on: 'base-9' } },
			{
				kind: 'mass',
				options: { type: 'box', role: 'annex', on: 'base-1.east', through: ['box-1'] }
			}
		])
	);
	expect(findUserReading(towerResult, 'box-2')).toMatchObject({
		status: 'skipped',
		reason: 'skipped-target',
		body: 'box-2',
		bodies: [
			{ body: 'base-1', status: 'skipped', reason: 'skipped-target' },
			{ body: 'box-1', status: 'skipped', reason: 'skipped-target' }
		]
	});
});

test('HE4: a mass needs all its targets; resolved bodies take the first failure', () => {
	const towerResult = readFirstHouseResult(
		createSceneWithHouse({ typology: 'tower', height: 21 }, [
			{
				kind: 'mass',
				options: { type: 'box', role: 'core', on: 'base-1', through: ['shaft-1', 'wing-9'] }
			}
		])
	);
	expect(findUserReading(towerResult, 'box-1')).toMatchObject({
		status: 'skipped',
		reason: 'missing-target',
		body: 'box-1',
		bodies: [
			{ body: 'base-1', status: 'skipped', reason: 'missing-target' },
			{ body: 'shaft-1', status: 'skipped', reason: 'missing-target' },
			{ body: 'wing-9', status: 'skipped', reason: 'missing-target' }
		]
	});
});

test('HE4: a part without on acts on every body; a mass without on stands on the site', () => {
	const courtyardResult = readFirstHouseResult(
		createSceneWithHouse(memphisCourtyardSettings, [
			{ kind: 'mass', options: { type: 'box', role: 'annex' } },
			{ kind: 'dress', options: { type: 'opening' } }
		])
	);
	const typologyBodies = courtyardResult.parts.flatMap(({ part, body }) =>
		'id' in part || body === undefined ? [] : [body]
	);
	expect(findUserReading(courtyardResult, 'box-1')).toMatchObject({
		status: 'applied',
		body: 'box-1',
		bodies: []
	});
	const openingReading = findUserReading(courtyardResult, 'opening-1');
	expect(openingReading?.bodies.map(({ body }) => body)).toEqual([...typologyBodies, 'box-1']);
});

for (const typology of typologyIds)
	for (const structure of houseStructures)
		test(`HE4: typology ${typology} builds on structure ${structure} in every style`, () => {
			for (const style of styleIds) {
				const { parts } = readFirstHouseResult(
					createSceneWithHouse({ typology, structure, style })
				);
				expect(parts.some(({ part }) => !('id' in part) && part.kind === 'mass')).toBe(true);
				expect(parts.every(({ status }) => status === 'applied')).toBe(true);
			}
		});

test('HE4: dressing a roof adds the same applied and reacted force', () => {
	const bareScene = createSceneWithHouse({ ...memphisCourtyardSettings, style: 'neutral' });
	const dressedScene = createEditedScene(bareScene, {
		action: 'edit-house',
		houseId: 'house-1',
		edit: { action: 'add-part', part: { kind: 'dress', options: { type: 'roof', shape: 'dome' } } }
	});
	const bareHouse = readFirstHouseResult(bareScene);
	const dressedHouse = readFirstHouseResult(dressedScene);
	expect(findUserReading(dressedHouse, 'roof-1')?.status).toBe('applied');
	expect(dressedHouse.checks.unsupportedBodies).toEqual([]);
	expect(bareHouse.checks.forceBalance.conserved).toBe(true);
	expect(dressedHouse.checks.forceBalance.conserved).toBe(true);
	const appliedIncreaseKN =
		dressedHouse.checks.forceBalance.appliedKN - bareHouse.checks.forceBalance.appliedKN;
	const reactedIncreaseKN =
		dressedHouse.checks.forceBalance.reactedKN - bareHouse.checks.forceBalance.reactedKN;
	expect(appliedIncreaseKN).toBeGreaterThan(0);
	expect(reactedIncreaseKN).toBeCloseTo(appliedIncreaseKN);
});

function buildStudy(document: HouseDocument) {
	const scene = { version: 'scene/1', seed: 7, highestHouseNumber: 1, houses: [document] } as const;
	return buildHouse(document, createHouseBuildContext(scene, document.id));
}

const testHouseFixtures = listTestHouseFixtures();
for (const { id, document } of testHouseFixtures) {
	test(`HE4: test house ${id} builds as a typology fixture`, () => {
		const built = buildStudy(document);
		const restored = validateHouse(JSON.parse(JSON.stringify(document)));
		expect(buildStudy(restored)).toEqual(built);
		const { checks, geometry, parts } = built;
		const baseParts = parts.filter(({ part }) => !('id' in part));
		expect(baseParts.length).toBeGreaterThan(0);
		expect(baseParts.filter(({ status }) => status !== 'applied')).toEqual([]);
		expect(parts.filter(({ status }) => status !== 'applied')).toEqual([]);
		expect(checks.unsupportedBodies).toEqual([]);
		expect(checks.forceBalance.appliedKN).toBeGreaterThan(0);
		expect(checks.forceBalance.conserved).toBe(true);

		expect(geometry.bodies.length).toBeGreaterThan(0);
		const surfaces = [
			...geometry.bodies,
			...geometry.bodies.flatMap(({ faces }) => faces),
			...geometry.shells,
			...geometry.spans,
			...Object.values(geometry.dress).flat()
		];
		expect(surfaces.every(({ slot }) => /^[a-z][a-z0-9-]*$/.test(slot))).toBe(true);
		expect(
			geometry.bodies.every(
				({ polygonalFaces }) =>
					polygonalFaces.length > 0 && polygonalFaces.flat(2).every(Number.isFinite)
			)
		).toBe(true);
	});
}

test('HE4: the 27 study fixtures keep distinct forms and defining tectonics', () => {
	const studyCount = 27;
	const expectedIds = Array.from(
		{ length: studyCount },
		(_, index) => `th-${String(index + 1).padStart(2, '0')}`
	);
	expect(testHouseFixtures.map(({ id }) => id)).toEqual(expectedIds);
	const builds = new Map(testHouseFixtures.map(({ id, document }) => [id, buildStudy(document)]));
	const signatures = new Set(
		[...builds.values()].map(({ geometry }) =>
			JSON.stringify([
				geometry.bodies.map(({ polygonalFaces }) => polygonalFaces),
				geometry.shells.map(({ faces }) => faces),
				geometry.spans.map(({ faces }) => faces)
			])
		)
	);
	expect(signatures.size).toBe(studyCount);

	const stepped = required(builds.get('th-01'), 'stepped study');
	const terraceAreaM2 = stepped.geometry.bodies[0].faces
		.filter(({ id }) => id.face.startsWith('story/1/top/exposed'))
		.reduce((area, face) => area + Math.abs(readLoopAreaVector(face.outerM)[2]) / 2, 0);
	expect(terraceAreaM2).toBeCloseTo(40.193, 2);
	expect(stepped.figures.grossFloorAreaM2).toBeCloseTo(351.613, 2);

	const scaffold = required(builds.get('th-10'), 'capsule study');
	const capsules = scaffold.geometry.bodies.filter(({ type }) => type === 'capsule');
	expect(capsules.map(({ id }) => id)).toEqual(['base-1', 'capsule-1', 'capsule-2']);
	expect(capsules.every(({ footprintM }) => footprintM.length > 4)).toBe(true);
	expect(scaffold.geometry.frameBars.some(({ role }) => role === 'column')).toBe(true);

	const nested = required(builds.get('th-15'), 'nested study');
	const [outer] = nested.geometry.bodies;
	const inner = required(
		nested.geometry.bodies.find(({ id }) => id === 'box-1'),
		'inner house'
	);
	expect(outer.faces.filter(({ holesM }) => holesM.length > 0)).toHaveLength(2);
	expect(inner.elevationM).toBe(outer.elevationM);
	expect(inner.heightM).toBe(outer.heightM);
	expect(findUserReading(readHouse(nested), 'box-1')?.part.options).toMatchObject({
		through: ['base-1']
	});

	const throughArch = required(builds.get('th-19'), 'through-arch study');
	const archMouths = throughArch.geometry.bodies[0].faces.flatMap(({ holesM }) => holesM);
	expect(archMouths).toHaveLength(2);
	expect(archMouths.every((ring) => ring.length > 4)).toBe(true);

	const ribbon = required(
		required(builds.get('th-21'), 'ribbon study').geometry.bodies.find(
			({ type }) => type === 'ribbon'
		),
		'inhabited ribbon'
	);
	const skins = ['floor', 'ramp', 'wall', 'roof'].map((use, segment) =>
		required(
			ribbon.faces.find(({ id }) => id.face === encodeKey(['ribbon', String(segment), use, '2'])),
			`ribbon ${use} skin`
		)
	);
	const [, , wall] = skins;
	expect(readLoopAreaVector(wall.outerM)[2]).toBe(0);
	expect(ribbon.heightM).toBeCloseTo(10.5);

	const basin = required(builds.get('th-23'), 'basin study').geometry.bodies[0];
	expect(
		basin.infrastructurePorts.map(({ service: { id, direction } }) => [id, direction])
	).toEqual([
		['runoff', 'in'],
		['drain', 'out']
	]);
	expect(basin.waterStorage).toHaveLength(1);
	expect(basin.waterStorage[0].capacityM3).toBeCloseTo(9);
	expect(basin.waterStorage[0].inlets.map(({ service }) => service.id)).toEqual(['runoff']);
	expect(basin.waterStorage[0].outlets.map(({ service }) => service.id)).toEqual(['drain']);
	const [rim] = basin.faces.flatMap(({ holesM }) => holesM);
	const bottom = basin.faces.find(
		({ role, outerM }) => role === 'pocket' && outerM.every((point) => point[2] === outerM[0][2])
	);
	const depthM = basin.bounds.max[2] - required(bottom, 'basin floor').outerM[0][2];
	expect(depthM).toBeCloseTo(0.6);
	expect((Math.abs(readLoopAreaVector(rim)[2]) / 2) * depthM).toBeCloseTo(9);

	const spindle = required(builds.get('th-24'), 'spindle study');
	expect(spindle.geometry.spans.map(({ type, from, to }) => [type, from, to])).toEqual([
		['stair', 'box-2.east', 'box-3.west'],
		['stair', 'box-3.north', 'box-4.south'],
		['stair', 'box-4.west', 'box-5.east']
	]);
	expect(
		spindle.geometry.bodies
			.filter(({ id }) => ['box-2', 'box-3', 'box-4', 'box-5'].includes(id))
			.map(({ elevationM }) => elevationM)
	).toEqual([3.5, 7, 10.5, 14]);

	const folded = required(builds.get('th-27'), 'folded plate study').geometry.shells[0];
	expect(folded).toMatchObject({ type: 'plate', thicknessM: 0.35 });
	expect(folded.faces.some((face) => Math.abs(readLoopAreaVector(face)[2]) > 0)).toBe(true);
	expect(folded.faces.some((face) => readLoopAreaVector(face)[2] === 0)).toBe(true);
});
