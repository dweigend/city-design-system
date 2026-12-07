import { expect, test } from 'bun:test';
import {
	houseRoles,
	houseStructures,
	partKinds,
	portSides,
	skipReasons,
	styleIds,
	typologyIds,
	type HouseBuildContext,
	type HouseDocument,
	type HouseFunctions,
	type HouseSettings,
	type Part,
	type PartId,
	type PartOptions,
	type PartSettings,
	type PartTarget,
	type Typology
} from './index';

// The vocabulary is an owner decision (house-engine.md, decisions 7 and 8): one list, no synonyms.
// Expectations are copied from the decision table, not derived from the module.

test('the seven kinds apply in pipeline order with their stages and types', () => {
	expect(partKinds.map(({ kind, stage, types }) => [kind, stage, types])).toEqual([
		['mass', 'body', ['box', 'round', 'chamfer', 'capsule', 'pod', 'ribbon', 'basement']],
		['pose', 'body', ['turn', 'polar', 'twist', 'setback', 'cantilever', 'hang']],
		['cut', 'body', ['court', 'well', 'passage', 'arch', 'recess', 'loggia', 'sink', 'pierce']],
		['shell', 'body', ['plate', 'perforated', 'band', 'tensile-sail']],
		['span', 'body', ['deck', 'stair', 'ramp', 'tube']],
		['frame', 'structure', ['grid', 'braced', 'diagrid', 'exoskeleton', 'mast', 'fanned-truss']],
		['dress', 'dress', ['roof', 'opening', 'field', 'planting', 'asset']]
	]);
});

test('roles, typologies, styles, load paths and skip reasons are one closed list each', () => {
	expect(houseRoles).toEqual(['base', 'core', 'wing', 'shaft', 'crown', 'annex']);
	expect(typologyIds).toEqual(['courtyard', 'row', 'tower', 'hall']);
	expect(styleIds).toEqual(['neutral', 'memphis', 'archigram', 'organic']);
	expect(houseStructures).toEqual(['stack', 'frame']);
	expect(portSides).toEqual(['north', 'east', 'south', 'west', 'top', 'bottom']);
	expect(skipReasons).toEqual(['missing-target', 'skipped-target', 'no-fit', 'collision']);
});

test('no type name equals a role or a type of another kind', () => {
	const roleNames: readonly string[] = houseRoles;
	const kindsByType = new Map<string, string[]>();
	for (const { kind, types } of partKinds)
		for (const type of types) kindsByType.set(type, [...(kindsByType.get(type) ?? []), kind]);
	const ambiguousTypes = [...kindsByType].filter(
		([type, kinds]) => kinds.length > 1 || roleNames.includes(type)
	);
	expect(ambiguousTypes).toEqual([]);
});

test('a type belongs to its kind and a target names a role, a body or a port', () => {
	const loggiaOptions: PartOptions<'cut'> = { type: 'loggia', on: 'wing-1', story: 2 };
	const portholeOptions: PartOptions<'dress'> = { type: 'asset', on: 'core-1', asset: 'porthole' };
	const stairOptions: PartOptions<'span'> = {
		type: 'stair',
		from: 'wing-1.west',
		to: 'capsule-1.east'
	};
	// @ts-expect-error A frame type is not a cut type.
	const mastAsCutOptions: PartOptions<'cut'> = { type: 'mast' };
	// @ts-expect-error A span names both ports.
	const openStairOptions: PartOptions<'span'> = { type: 'stair', from: 'wing-1.west' };
	const validTargets: PartTarget[] = [
		'wing',
		'wing-1',
		'capsule-1',
		'wing-1.east',
		'capsule-1.top'
	];
	// @ts-expect-error `facade` is neither a role, a body nor a port.
	const facadeTarget: PartTarget = 'facade';
	// @ts-expect-error A port belongs to one body, not to a bare role.
	const portOnBareRole: PartTarget = 'wing.east';
	// @ts-expect-error A port sits on one of the six sides.
	const portOnUnknownSide: PartTarget = 'wing-1.front';
	// @ts-expect-error A user body is named by its mass part; a loggia makes no body.
	const loggiaAsBody: PartTarget = 'loggia-1';
	const writtenValues: unknown[] = [
		loggiaOptions.type,
		portholeOptions.asset,
		stairOptions.to,
		mastAsCutOptions.type,
		openStairOptions.from,
		validTargets.length,
		facadeTarget,
		portOnBareRole,
		portOnUnknownSide,
		loggiaAsBody
	];
	expect(writtenValues).toEqual([
		'loggia',
		'porthole',
		'capsule-1.east',
		'mast',
		'wing-1.west',
		5,
		'facade',
		'wing.east',
		'wing-1.front',
		'loggia-1'
	]);
});

test('part settings change options but never kind, type or a mass role', () => {
	const tallerWingSettings: PartSettings<'mass'> = { stories: 3 };
	const secondStorySettings: PartSettings = { story: 2 };
	// @ts-expect-error The type is fixed at add; delete the part and add a new one.
	const retypedWingSettings: PartSettings<'mass'> = { type: 'capsule' };
	// @ts-expect-error The role of a mass part is fixed at add.
	const recastWingSettings: PartSettings<'mass'> = { role: 'annex' };
	const capsulePatch = { type: 'capsule' as const, stories: 3 };
	// @ts-expect-error A variable that carries `type` is rejected too.
	const patchedWingSettings: PartSettings<'mass'> = capsulePatch;
	// @ts-expect-error Unparameterized settings keep each kind's option types.
	const wordStorySettings: PartSettings = { story: 'second' };
	const writtenValues: unknown[] = [
		tallerWingSettings,
		secondStorySettings,
		retypedWingSettings,
		recastWingSettings,
		patchedWingSettings,
		wordStorySettings
	];
	expect(writtenValues).toHaveLength(6);
});

test('a stored part agrees in kind, type and id prefix', () => {
	const loggiaPart: Part = { id: 'loggia-2', kind: 'cut', options: { type: 'loggia', story: 2 } };
	// @ts-expect-error A roof id cannot name a loggia cut.
	const mislabeledPart: Part = { id: 'roof-1', kind: 'cut', options: { type: 'loggia' } };
	// @ts-expect-error A part id names a part type.
	const opaquePartId: PartId = 'p1';
	expect<unknown[]>([loggiaPart.id, mislabeledPart.id, opaquePartId]).toEqual([
		'loggia-2',
		'roof-1',
		'p1'
	]);
});

test('a document stores only user parts and counts every part ever added per type', () => {
	const courtyardDocument: HouseDocument = {
		version: 'house/1',
		id: 'house-1',
		seed: 7,
		variation: 0,
		site: {},
		typology: 'courtyard',
		style: 'memphis',
		structure: 'stack',
		inputs: { width: 12, height: 10.5, complexity: 0.4 },
		slots: {},
		addedPartCountsByType: { box: 1, loggia: 2 },
		parts: [
			{ id: 'box-1', kind: 'mass', options: { type: 'box', role: 'wing' } },
			{ id: 'loggia-2', kind: 'cut', options: { type: 'loggia', on: 'box-1', story: 2 } }
		]
	};
	const siteAndSlotSettings: HouseSettings = { site: {}, slots: {}, height: 14 };
	expect(siteAndSlotSettings.height).toBe(14);
	expect(JSON.parse(JSON.stringify(courtyardDocument))).toEqual(courtyardDocument);
});

// World functions of HE4 (house-engine.md "World functions"). HE4 replaces these declarations
// with imports from './index' and turns each `test.todo` into `test`.
declare const createHouseDocument: HouseFunctions['createHouseDocument'];
declare const createEditedHouse: HouseFunctions['createEditedHouse'];
declare const createSceneDocument: HouseFunctions['createSceneDocument'];
declare const createEditedScene: HouseFunctions['createEditedScene'];
declare const listHouseVariants: HouseFunctions['listHouseVariants'];
declare const buildHouse: HouseFunctions['buildHouse'];
declare const readHouse: HouseFunctions['readHouse'];
declare const createPart: HouseFunctions['createPart'];
/** A fixed parcel context; HE3 provides it as a fixture. */
declare const parcelBuildContext: HouseBuildContext;

/** A memphis courtyard on a fixed parcel with the target-syntax loggia. */
function createMemphisCourtyard() {
	const courtyardDocument = createHouseDocument({
		id: 'house-1',
		sceneSeed: 7,
		settings: { typology: 'courtyard', style: 'memphis', width: 12, height: 10.5, complexity: 0.4 }
	});
	return createEditedHouse(courtyardDocument, {
		action: 'add-part',
		part: { kind: 'cut', options: { type: 'loggia', on: 'wing-1', story: 2 } }
	});
}

test.todo(
	'HE4: buildHouse is pure: equal arguments give equal builds and the document stays',
	() => {
		const courtyardDocument = createMemphisCourtyard();
		const documentBeforeBuild = structuredClone(courtyardDocument);
		const firstBuild = buildHouse(courtyardDocument, parcelBuildContext);
		const secondBuild = buildHouse(courtyardDocument, parcelBuildContext);
		expect(secondBuild).toEqual(firstBuild);
		expect(courtyardDocument).toEqual(documentBeforeBuild);
		expect(readHouse(firstBuild).parts.length).toBeGreaterThan(0);
	}
);

test.todo('HE4: switching style or typology and back restores the document and the build', () => {
	const courtyardDocument = createMemphisCourtyard();
	const courtyardResult = readHouse(buildHouse(courtyardDocument, parcelBuildContext));
	for (const settings of [{ style: 'archigram' }, { typology: 'tower' }] as const) {
		const switchedDocument = createEditedHouse(courtyardDocument, { action: 'set', settings });
		expect(switchedDocument).not.toEqual(courtyardDocument);
		expect(switchedDocument.parts).toEqual(courtyardDocument.parts);
		const switchedResult = readHouse(buildHouse(switchedDocument, parcelBuildContext));
		expect(switchedResult).not.toEqual(courtyardResult);
		const restoredDocument = createEditedHouse(switchedDocument, {
			action: 'set',
			settings: { style: 'memphis', typology: 'courtyard' }
		});
		expect(restoredDocument).toEqual(courtyardDocument);
		expect(readHouse(buildHouse(restoredDocument, parcelBuildContext))).toEqual(courtyardResult);
	}
});

test.todo('HE4: part ids are minted per type and house ids per scene, never reused', () => {
	const courtyardDocument = createMemphisCourtyard();
	const loggiaPart = { kind: 'cut', options: { type: 'loggia', on: 'wing-1', story: 3 } } as const;
	const withSecondLoggia = createEditedHouse(courtyardDocument, {
		action: 'add-part',
		part: loggiaPart
	});
	const withoutFirstLoggia = createEditedHouse(withSecondLoggia, {
		action: 'delete-part',
		partId: 'loggia-1'
	});
	const withThirdLoggia = createEditedHouse(withoutFirstLoggia, {
		action: 'add-part',
		part: loggiaPart
	});
	expect(withThirdLoggia.parts.map(({ id }) => id)).toEqual(['loggia-2', 'loggia-3']);
	expect(withThirdLoggia.addedPartCountsByType).toEqual({ loggia: 3 });

	const emptyScene = createSceneDocument({ seed: 7 });
	const twoHouseScene = createEditedScene(createEditedScene(emptyScene, { action: 'add-house' }), {
		action: 'add-house'
	});
	const afterDeletion = createEditedScene(twoHouseScene, {
		action: 'delete-house',
		houseId: 'house-1'
	});
	const afterMinting = createEditedScene(afterDeletion, { action: 'add-house' });
	const takenDocument = afterMinting.houses[0];
	const afterAdoption = createEditedScene(afterMinting, {
		action: 'add-house',
		source: takenDocument
	});
	expect(afterAdoption.houses.map(({ id }) => id)).toEqual(['house-2', 'house-3', 'house-4']);
	expect(afterAdoption.addedHouseCount).toBe(4);
});

test.todo('HE4: variants are detached documents with the next variations', () => {
	const courtyardDocument = createEditedHouse(createMemphisCourtyard(), { action: 'reroll' });
	const documentBeforeVariants = structuredClone(courtyardDocument);
	const courtyardVariants = listHouseVariants(courtyardDocument, 3);
	expect(courtyardVariants.map(({ variation }) => variation)).toEqual([2, 3, 4]);
	for (const courtyardVariant of courtyardVariants)
		expect({ ...courtyardVariant, variation: 1 }).toEqual(courtyardDocument);
	expect(courtyardDocument).toEqual(documentBeforeVariants);
});

test.todo('HE4: a skipped typology twist never draws its angle', () => {
	const lowTowerDocument = createHouseDocument({
		id: 'house-1',
		sceneSeed: 7,
		settings: { typology: 'tower', width: 8, height: 3.5 }
	});
	const twistReading = readHouse(buildHouse(lowTowerDocument, parcelBuildContext)).parts.find(
		({ part }) => part.kind === 'pose' && part.options.type === 'twist'
	);
	expect(twistReading?.status).toBe('skipped');
	expect(twistReading?.part.options).not.toHaveProperty('angle');
});

test.todo('HE4: the tower typology names its bodies per role and draws per body', () => {
	const tower: Typology = ({ width, stories, random }) => [
		createPart('mass', { type: 'box', role: 'base', width, stories: 2 }),
		createPart('mass', { type: 'box', role: 'shaft', on: 'base-1', stories: stories - 3 }),
		createPart('pose', {
			type: 'twist',
			on: 'shaft-1',
			angle: () => random.derive('shaft-1/twist-angle').number({ min: 0, max: 0.4 })
		}),
		createPart('mass', { type: 'round', role: 'crown', on: 'shaft-1', stories: 1 }),
		createPart('mass', { type: 'box', role: 'core', through: ['base-1', 'shaft-1', 'crown-1'] })
	];
	const towerDocument = createHouseDocument({
		id: 'house-1',
		sceneSeed: 7,
		settings: { typology: 'tower', width: 8, height: 21 }
	});
	const towerReadings = readHouse(buildHouse(towerDocument, parcelBuildContext)).parts;
	expect(towerReadings.map(({ part }) => part.kind)).toEqual([
		'mass',
		'mass',
		'mass',
		'mass',
		'pose'
	]);
	expect(tower).toBeFunction();
});
