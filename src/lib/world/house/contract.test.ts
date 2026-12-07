import { expect, expectTypeOf, test } from 'bun:test';
import { Random } from '../../core/random';
import {
	houseDressStyleIds,
	houseDressRoleNames,
	houseDressStyles
} from '../../domain/house-dress';
import {
	houseRoles,
	houseStructures,
	createHouseBuildContext,
	partKinds,
	portSides,
	skipReasons,
	styleIds,
	typologyIds,
	type HouseAlignment,
	type HouseDocument,
	type HouseEdit,
	type HouseFunctions,
	type HouseSettings,
	type Part,
	type PartId,
	type PartOptions,
	type PartReading,
	type PartSettings,
	type PartSpec,
	type PartTarget,
	type SceneDocument,
	type TypologyPartOptions
} from './index';

// The vocabulary is an owner decision (house-engine.md, decisions 7 and 8): one list, no synonyms.
// Expectations are copied from the decision table, not derived from the module.

test('the seven kinds apply in pipeline order with their phases and types', () => {
	expect(partKinds.map(({ kind, phase, types }) => [kind, phase, types])).toEqual([
		['mass', 'body', ['box', 'round', 'chamfer', 'capsule', 'pod', 'ribbon', 'basement']],
		['pose', 'body', ['turn', 'polar', 'twist', 'setback', 'cantilever', 'hang']],
		['cut', 'body', ['court', 'well', 'passage', 'arch', 'recess', 'loggia', 'sink', 'pierce']],
		['shell', 'body', ['plate', 'perforated', 'band', 'tensile-sail']],
		['span', 'body', ['deck', 'stair', 'ramp', 'tube']],
		['frame', 'structure', ['grid', 'braced', 'diagrid', 'exoskeleton', 'mast', 'fanned-truss']],
		['dress', 'dress', ['roof', 'opening', 'field', 'planting', 'asset']]
	]);
});

test('site alignment controls neighbor faces', () => {
	expectTypeOf<HouseAlignment>().toEqualTypeOf<false | Readonly<{ neighbors?: boolean }>>();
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
	const stairOnBodyOptions: PartOptions<'span'> = {
		type: 'stair',
		// @ts-expect-error A span connects its two ports and takes no single target.
		on: 'wing-1',
		from: 'wing-1.west',
		to: 'capsule-1.east'
	};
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
		stairOnBodyOptions.on,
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
		'wing-1',
		5,
		'facade',
		'wing.east',
		'wing-1.front',
		'loggia-1'
	]);
});

test('a mass stands on one body or port and runs through named bodies only', () => {
	const annexOnWingOptions: PartOptions<'mass'> = { type: 'box', role: 'annex', on: 'wing-1.east' };
	const coreThroughOptions: PartOptions<'mass'> = {
		type: 'box',
		role: 'core',
		through: ['base-1', 'box-2']
	};
	// @ts-expect-error A mass stands on one body or port, never on every body of a role.
	const annexOnEveryWingOptions: PartOptions<'mass'> = { type: 'box', role: 'annex', on: 'wing' };
	const coreThroughRoleOptions: PartOptions<'mass'> = {
		type: 'box',
		role: 'core',
		// @ts-expect-error `through` names bodies, not roles.
		through: ['base']
	};
	expect<unknown[]>([
		annexOnWingOptions.on,
		coreThroughOptions.through,
		annexOnEveryWingOptions.on,
		coreThroughRoleOptions.through
	]).toEqual(['wing-1.east', ['base-1', 'box-2'], 'wing', ['base']]);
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

test('a part edit names its kind, so settings of another kind do not compile', () => {
	const tallerAnnexEdit: HouseEdit = {
		action: 'set-part',
		kind: 'mass',
		partId: 'box-1',
		settings: { stories: 3 }
	};
	const storyOnBoxEdit: HouseEdit = {
		action: 'set-part',
		kind: 'mass',
		partId: 'box-1',
		// @ts-expect-error A mass part has no `story` option.
		settings: { story: 2 }
	};
	const loggiaAsMassEdit: HouseEdit = {
		action: 'set-part',
		kind: 'mass',
		// @ts-expect-error A loggia id names a cut part, not a mass part.
		partId: 'loggia-1',
		settings: { stories: 3 }
	};
	const loggiaStorySettings: PartSettings<'cut'> = { story: 3 };
	const cutSettingsOnMassEdit: HouseEdit = {
		action: 'set-part',
		kind: 'mass',
		partId: 'box-1',
		// @ts-expect-error Settings typed for a cut never pass as mass settings.
		settings: loggiaStorySettings
	};
	expect<unknown[]>([
		tallerAnnexEdit,
		storyOnBoxEdit,
		loggiaAsMassEdit,
		cutSettingsOnMassEdit
	]).toHaveLength(4);
});

test('a mass reading names the body it creates; no other reading names a body', () => {
	const annexPart = { id: 'box-1', kind: 'mass', options: { type: 'box', role: 'annex' } } as const;
	const loggiaPart = {
		id: 'loggia-1',
		kind: 'cut',
		options: { type: 'loggia', on: 'wing-1' }
	} as const;
	const appliedOnWing = [{ body: 'wing-1', status: 'applied' }] as const;
	const annexReading: PartReading = {
		status: 'applied',
		bodies: [],
		part: annexPart,
		body: 'box-1'
	};
	// @ts-expect-error A mass reading names the body it creates.
	const bodilessAnnexReading: PartReading = { status: 'applied', bodies: [], part: annexPart };
	const loggiaReading: PartReading = { status: 'applied', bodies: appliedOnWing, part: loggiaPart };
	// @ts-expect-error Only a mass creates a body.
	const loggiaWithBodyReading: PartReading = {
		status: 'applied',
		bodies: appliedOnWing,
		part: loggiaPart,
		body: 'wing-1'
	};
	expect<unknown[]>([
		annexReading.body,
		bodilessAnnexReading.part.kind,
		loggiaReading.body,
		loggiaWithBodyReading.part.kind
	]).toEqual(['box-1', 'mass', undefined, 'cut']);
});

test('a typology never draws an option that must stay absent', () => {
	const drawnStoryLoggia: TypologyPartOptions<'cut'> = { type: 'loggia', story: () => 2 };
	const drawnTargetStair: TypologyPartOptions<'span'> = {
		type: 'stair',
		from: 'wing-1.west',
		to: 'wing-1.east',
		// @ts-expect-error A span takes no target, not even a drawn one.
		on: () => 1
	};
	expect<unknown[]>([typeof drawnStoryLoggia.story, drawnTargetStair.type]).toEqual([
		'function',
		'stair'
	]);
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
		site: { kind: 'polygon' },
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
	const siteAndSlotSettings: HouseSettings = { site: { kind: 'polygon' }, slots: {}, height: 14 };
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
declare const validateHouse: HouseFunctions['validateHouse'];

const memphisCourtyardSettings: HouseSettings = {
	typology: 'courtyard',
	style: 'memphis',
	width: 12,
	height: 10.5,
	complexity: 0.4
};
const wingLoggia: PartSpec = { kind: 'cut', options: { type: 'loggia', on: 'wing-1', story: 2 } };

/** A scene with seed 7 and one house `house-1` carrying the given user parts. */
function createSceneWithHouse(settings: HouseSettings, parts: readonly PartSpec[] = []) {
	const sceneWithHouse = createEditedScene(createSceneDocument({ seed: 7 }), {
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

/** The document of `house-1`. */
function readFirstHouseDocument(scene: SceneDocument): HouseDocument {
	const [firstHouse] = scene.houses;
	if (firstHouse === undefined) throw new RangeError('The scene has no house');
	return firstHouse;
}

test.todo('HE4: buildHouse is pure: equal arguments give equal builds and nothing changes', () => {
	const courtyardScene = createSceneWithHouse(memphisCourtyardSettings, [wingLoggia]);
	const courtyardDocument = readFirstHouseDocument(courtyardScene);
	const courtyardContext = createHouseBuildContext(courtyardScene, 'house-1');
	const sceneBeforeBuild = structuredClone(courtyardScene);
	const firstBuild = buildHouse(courtyardDocument, courtyardContext);
	const secondBuild = buildHouse(
		courtyardDocument,
		createHouseBuildContext(courtyardScene, 'house-1')
	);
	expect(secondBuild).toEqual(firstBuild);
	expect(courtyardScene).toEqual(sceneBeforeBuild);
	expect(readHouse(firstBuild).parts.length).toBeGreaterThan(0);
});

test.todo('HE4: switching style or typology and back restores the document and the build', () => {
	const courtyardScene = createSceneWithHouse(memphisCourtyardSettings, [wingLoggia]);
	const courtyardDocument = readFirstHouseDocument(courtyardScene);
	const courtyardContext = createHouseBuildContext(courtyardScene, 'house-1');
	const courtyardResult = readHouse(buildHouse(courtyardDocument, courtyardContext));
	for (const settings of [{ style: 'archigram' }, { typology: 'tower' }] as const) {
		const switchedDocument = createEditedHouse(courtyardDocument, { action: 'set', settings });
		expect(switchedDocument).not.toEqual(courtyardDocument);
		expect(switchedDocument.parts).toEqual(courtyardDocument.parts);
		const switchedResult = readHouse(buildHouse(switchedDocument, courtyardContext));
		expect(switchedResult).not.toEqual(courtyardResult);
		const restoredDocument = createEditedHouse(switchedDocument, {
			action: 'set',
			settings: { style: 'memphis', typology: 'courtyard' }
		});
		expect(restoredDocument).toEqual(courtyardDocument);
		expect(readHouse(buildHouse(restoredDocument, courtyardContext))).toEqual(courtyardResult);
	}
});

test.todo('HE4: part ids are minted per type and never reused', () => {
	const courtyardDocument = readFirstHouseDocument(
		createSceneWithHouse(memphisCourtyardSettings, [wingLoggia, wingLoggia])
	);
	const withoutFirstLoggia = createEditedHouse(courtyardDocument, {
		action: 'delete-part',
		partId: 'loggia-1'
	});
	const withThirdLoggia = createEditedHouse(withoutFirstLoggia, {
		action: 'add-part',
		part: wingLoggia
	});
	expect(withThirdLoggia.parts.map(({ id }) => id)).toEqual(['loggia-2', 'loggia-3']);
	expect(withThirdLoggia.addedPartCountsByType).toEqual({ loggia: 3 });
});

test.todo('HE4: house ids are minted per scene; adopting a taken id mints the next', () => {
	const twoHouseScene = createEditedScene(createSceneWithHouse({}), { action: 'add-house' });
	const afterDeletion = createEditedScene(twoHouseScene, {
		action: 'delete-house',
		houseId: 'house-1'
	});
	const afterMinting = createEditedScene(afterDeletion, { action: 'add-house' });
	const afterAdoption = createEditedScene(afterMinting, {
		action: 'add-house',
		source: readFirstHouseDocument(afterMinting)
	});
	expect(afterAdoption.houses.map(({ id }) => id)).toEqual(['house-2', 'house-3', 'house-4']);
	expect(afterAdoption.highestHouseNumber).toBe(4);
});

test.todo('HE4: adopting a free house-3 raises the counter, so later ids follow it', () => {
	const thirdHouseDocument = createHouseDocument({ id: 'house-3', seed: 11 });
	const adoptingScene = createEditedScene(createSceneDocument({ seed: 7 }), {
		action: 'add-house',
		source: thirdHouseDocument
	});
	expect(adoptingScene.houses.map(({ id }) => id)).toEqual(['house-3']);
	expect(adoptingScene.highestHouseNumber).toBe(3);
	const emptiedScene = createEditedScene(adoptingScene, {
		action: 'delete-house',
		houseId: 'house-3'
	});
	const refilledScene = createEditedScene(
		createEditedScene(emptiedScene, { action: 'add-house' }),
		{
			action: 'add-house'
		}
	);
	expect(refilledScene.houses.map(({ id }) => id)).toEqual(['house-4', 'house-5']);
	expect(refilledScene.highestHouseNumber).toBe(5);
});

test.todo('HE4: world owns the scene seed, house id and house seed defaults', () => {
	expect(createSceneDocument()).toEqual({
		version: 'scene/1',
		seed: 1,
		highestHouseNumber: 0,
		houses: []
	});
	const defaultHouse = createHouseDocument();
	expect(defaultHouse.id).toBe('house-1');
	expect(defaultHouse.variation).toBe(0);
	expect(defaultHouse.seed).toBe(Random.create().derive('house/house-1').seed);
	const [sceneHouse] = createEditedScene(createSceneDocument({ seed: 7 }), {
		action: 'add-house'
	}).houses;
	expect(sceneHouse).toEqual(
		createHouseDocument({
			id: 'house-1',
			seed: Random.create({ seed: 7 }).derive('house/house-1').seed
		})
	);
});

test.todo('HE4: variants are detached documents with the next variations', () => {
	const courtyardDocument = createEditedHouse(
		readFirstHouseDocument(createSceneWithHouse(memphisCourtyardSettings, [wingLoggia])),
		{ action: 'reroll' }
	);
	const documentBeforeVariants = structuredClone(courtyardDocument);
	const courtyardVariants = listHouseVariants(courtyardDocument, 3);
	expect(courtyardVariants.map(({ variation }) => variation)).toEqual([
		courtyardDocument.variation + 1,
		courtyardDocument.variation + 2,
		courtyardDocument.variation + 3
	]);
	for (const courtyardVariant of courtyardVariants)
		expect({ ...courtyardVariant, variation: courtyardDocument.variation }).toEqual(
			courtyardDocument
		);
	expect(courtyardDocument).toEqual(documentBeforeVariants);
	const [firstVariant, secondVariant] = courtyardVariants;
	for (const otherDocument of [courtyardDocument, secondVariant]) {
		expect(firstVariant?.parts).not.toBe(otherDocument?.parts);
		expect(firstVariant?.parts[0]?.options).not.toBe(otherDocument?.parts[0]?.options);
	}
});

test.todo(
	'HE4: edits fail with TypeError for bad shapes and RangeError for bad ids or counts',
	() => {
		const courtyardScene = createSceneWithHouse(memphisCourtyardSettings, [wingLoggia]);
		const courtyardDocument = readFirstHouseDocument(courtyardScene);
		const decodedCrossKindEdit = JSON.parse(
			'{"action":"set-part","kind":"cut","partId":"loggia-1","settings":{"stories":3}}'
		) as HouseEdit;
		expect(() => createEditedHouse(courtyardDocument, decodedCrossKindEdit)).toThrow(TypeError);
		expect(() =>
			createEditedHouse(courtyardDocument, { action: 'delete-part', partId: 'loggia-9' })
		).toThrow(RangeError);
		expect(() =>
			createEditedScene(courtyardScene, { action: 'delete-house', houseId: 'house-9' })
		).toThrow(RangeError);
		expect(() => listHouseVariants(courtyardDocument, 0)).toThrow(RangeError);
		expect(() => listHouseVariants(courtyardDocument, -2)).toThrow(RangeError);
		expect(() => validateHouse({ ...courtyardDocument, id: 'home-1' })).toThrow(RangeError);
		expect(() => validateHouse({ ...courtyardDocument, parts: 'loggia-1' })).toThrow(TypeError);
	}
);

test('HE2/HE4: domain/house-dress keys its rows by the style and role names of world/house', () => {
	expect(houseDressStyleIds).toEqual([...styleIds]);
	expect(houseDressRoleNames).toEqual([...houseRoles]);
	for (const { roles } of Object.values(houseDressStyles))
		expect(Object.keys(roles)).toEqual([...houseRoles]);
});
