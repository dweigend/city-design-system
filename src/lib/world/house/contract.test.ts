import { expect, expectTypeOf, test } from 'bun:test';
import { Random } from '../../core/random';
import {
	houseDressStyleIds,
	houseDressRoleNames,
	houseDressStyles
} from '../../domain/house-dress';
import {
	buildHouse,
	readHouse,
	houseRoles,
	houseStructures,
	createHouseBuildContext,
	createHouseDocument,
	createEditedHouse,
	createSceneDocument,
	createEditedScene,
	createTypologyPart,
	listHouseVariants,
	listStyles,
	listTypologies,
	validateHouse,
	validateScene,
	partKinds,
	portSides,
	skipReasons,
	styleIds,
	typologyIds,
	type HouseAlignment,
	type HouseDocument,
	type HouseEdit,
	type HouseSettings,
	type Part,
	type PartId,
	type PartOptions,
	type PartReading,
	type PartSettings,
	type PartSpec,
	type PartTarget,
	type SceneDocument,
	type SceneEdit,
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

// The build examples activate when the engine exports these functions.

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

test('HE4: buildHouse is pure: equal arguments give equal builds and nothing changes', () => {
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

test('HE4: switching style or typology and back restores the document and the build', () => {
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

test('HE4: part ids are minted per type and never reused', () => {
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

test('HE4: house ids are minted per scene; adopting a taken id mints the next', () => {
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

test('HE4: adopting a free house-3 raises the counter, so later ids follow it', () => {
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

test('HE4: world owns the scene seed, house id and house seed defaults', () => {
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

test('HE4: variants are detached documents with the next variations', () => {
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

test('HE4: edits fail with TypeError for bad shapes and RangeError for bad ids or counts', () => {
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
});

test('default house inputs and template switches preserve existing settings and parts', () => {
	const defaultHouse = createHouseDocument();
	expect(defaultHouse).toMatchObject({
		typology: 'courtyard',
		style: 'neutral',
		structure: 'stack',
		site: { kind: 'polygon' },
		inputs: { width: 12, height: 15, complexity: 0.5 },
		slots: {},
		parts: [],
		addedPartCountsByType: {}
	});
	const courtyardHouse = createEditedHouse(defaultHouse, { action: 'add-part', part: wingLoggia });
	const towerHouse = createEditedHouse(courtyardHouse, {
		action: 'set',
		settings: { typology: 'tower', style: 'organic' }
	});
	expect(towerHouse).toEqual({ ...courtyardHouse, typology: 'tower', style: 'organic' });
	expect(
		createEditedHouse(towerHouse, {
			action: 'set',
			settings: { typology: 'courtyard', style: 'neutral' }
		})
	).toEqual(courtyardHouse);
});

test('scene validation rejects duplicate ids and stale counters and detaches nested house data', () => {
	const sourceScene = createEditedScene(createSceneDocument(), {
		action: 'add-house',
		source: { site: { kind: 'polygon', at: [3, 5] }, slots: { wall: { color: 'chalk' } } }
	});
	const sourceHouse = readFirstHouseDocument(sourceScene);
	const validatedScene = validateScene(sourceScene);
	const validatedHouse = readFirstHouseDocument(validatedScene);
	expect(validatedScene).toEqual(sourceScene);
	expect(validatedHouse.site).not.toBe(sourceHouse.site);
	expect(validatedHouse.slots.wall).not.toBe(sourceHouse.slots.wall);
	expect(() => validateScene({ ...sourceScene, houses: [sourceHouse, sourceHouse] })).toThrow(
		RangeError
	);
	expect(() => validateScene({ ...sourceScene, highestHouseNumber: 0 })).toThrow(RangeError);
	expect(() => validateScene({ ...sourceScene, highestHouseNumber: 1.5 })).toThrow(RangeError);
	expect(() => validateScene({ ...sourceScene, seed: Infinity })).toThrow(RangeError);
	expect(() => validateScene({ ...sourceScene, houses: {} })).toThrow(TypeError);
	expect(() => validateScene({ ...sourceScene, version: 'scene/2' })).toThrow(TypeError);
});

test('house validation checks identity, numeric inputs, parcel selection, part options and counters', () => {
	const sourceHouse = createEditedHouse(createHouseDocument(), {
		action: 'add-part',
		part: wingLoggia
	});
	const [loggiaPart] = sourceHouse.parts;
	expect(() => validateHouse({ ...sourceHouse, id: 'house-01' })).toThrow(RangeError);
	expect(() => validateHouse({ ...sourceHouse, variation: -1 })).toThrow(RangeError);
	expect(() =>
		validateHouse({ ...sourceHouse, inputs: { ...sourceHouse.inputs, width: 0 } })
	).toThrow(RangeError);
	expect(() =>
		validateHouse({ ...sourceHouse, inputs: { ...sourceHouse.inputs, height: NaN } })
	).toThrow(RangeError);
	expect(() =>
		validateHouse({ ...sourceHouse, inputs: { ...sourceHouse.inputs, complexity: 1.01 } })
	).toThrow(RangeError);
	expect(() => validateHouse({ ...sourceHouse, typology: 'castle' })).toThrow(TypeError);
	expect(() =>
		validateHouse({ ...sourceHouse, site: { kind: 'polygon', at: [1, 'north'] } })
	).toThrow(TypeError);
	expect(() => validateHouse({ ...sourceHouse, parts: [{ ...loggiaPart, id: 'arch-1' }] })).toThrow(
		RangeError
	);
	expect(() => validateHouse({ ...sourceHouse, parts: [loggiaPart, loggiaPart] })).toThrow(
		RangeError
	);
	expect(() => validateHouse({ ...sourceHouse, addedPartCountsByType: { loggia: 0 } })).toThrow(
		RangeError
	);
	expect(() =>
		validateHouse({ ...sourceHouse, parts: [{ ...loggiaPart, options: { type: 'turn' } }] })
	).toThrow(TypeError);
	expect(() => listHouseVariants(sourceHouse, '1' as unknown as number)).toThrow(TypeError);
	expect(() => listHouseVariants(sourceHouse, Infinity)).toThrow(RangeError);
	expect(() => listHouseVariants(sourceHouse, 1.5)).toThrow(RangeError);
	for (const cells of [[], ['west', 'west']]) {
		const site = { kind: 'parcel', cells } as const;
		const edit = { action: 'set', settings: { site } } as const;
		expect(() => validateHouse({ ...sourceHouse, site })).toThrow(RangeError);
		expect(() => createEditedHouse(sourceHouse, edit)).toThrow(RangeError);
	}
	for (const type of ['opening', 'roof'] as const) {
		const part = { id: `${type}-1`, kind: 'dress', options: { type, forceKN: 5 } };
		const loaded = { ...sourceHouse, parts: [part], addedPartCountsByType: { [type]: 1 } };
		expect(() => validateHouse(loaded)).toThrow(/force/i);
	}
});

test('set-part preserves identity, role and counters and detaches through targets', () => {
	const firstHouse = createEditedHouse(createHouseDocument(), {
		action: 'add-part',
		part: { kind: 'mass', options: { type: 'box', role: 'annex', stories: 1 } }
	});
	const throughTargets = ['core-1'] as const;
	const editedHouse = createEditedHouse(firstHouse, {
		action: 'set-part',
		kind: 'mass',
		partId: 'box-1',
		settings: { stories: 2, through: throughTargets }
	});
	expect(firstHouse.parts[0]).toEqual({
		id: 'box-1',
		kind: 'mass',
		options: { type: 'box', role: 'annex', stories: 1 }
	});
	expect(editedHouse.parts[0]).toEqual({
		id: 'box-1',
		kind: 'mass',
		options: { type: 'box', role: 'annex', stories: 2, through: ['core-1'] }
	});
	expect(editedHouse.parts[0]?.options).not.toBe(firstHouse.parts[0]?.options);
	expect(
		Object.is(
			editedHouse.parts[0]?.kind === 'mass' && editedHouse.parts[0].options.through,
			throughTargets
		)
	).toBe(false);
	expect(editedHouse.addedPartCountsByType).toEqual({ box: 1 });
	for (const settings of [{ type: 'box' }, { role: 'annex' }, { from: 'core-1.top' }]) {
		expect(() =>
			createEditedHouse(firstHouse, {
				action: 'set-part',
				kind: 'mass',
				partId: 'box-1',
				settings
			} as unknown as HouseEdit)
		).toThrow(TypeError);
	}
	expect(() =>
		createEditedHouse(firstHouse, {
			action: 'set-part',
			kind: 'mass',
			partId: 'box-0',
			settings: {}
		})
	).toThrow(RangeError);
});

test('adoption into a scene preserves seeds on a collision or when filling a free lower id', () => {
	const adoptedSource = createHouseDocument({ id: 'house-2', seed: 33 });
	const originalScene = createEditedScene(createSceneDocument({ seed: 17 }), {
		action: 'add-house',
		source: createHouseDocument({ id: 'house-7', seed: 22 })
	});
	const adoptedScene = createEditedScene(originalScene, {
		action: 'add-house',
		source: adoptedSource
	});
	expect(adoptedScene.highestHouseNumber).toBe(7);
	expect(adoptedScene.houses[1]).toEqual(adoptedSource);
	expect(adoptedScene.houses[1]?.inputs).not.toBe(adoptedSource.inputs);
	const collisionScene = createEditedScene(adoptedScene, {
		action: 'add-house',
		source: adoptedSource
	});
	expect(collisionScene.highestHouseNumber).toBe(8);
	expect(collisionScene.houses[2]).toEqual({ ...adoptedSource, id: 'house-8' });
	const newScene = createEditedScene(collisionScene, {
		action: 'add-house',
		source: { style: 'memphis' }
	});
	expect(newScene.houses[3]).toMatchObject({
		id: 'house-9',
		style: 'memphis',
		seed: Random.create({ seed: 17 }).derive('house/house-9').seed
	});
	expect(() =>
		createEditedScene(originalScene, {
			action: 'add-house',
			source: { version: undefined }
		} as unknown as SceneEdit)
	).toThrow(TypeError);
});

test('typology parts keep lazy numbers and detach target lists', () => {
	let drawCount = 0;
	const readWidth = () => {
		drawCount += 1;
		return 4;
	};
	const throughTargets = ['base-1'] as const;
	const typologyPart = createTypologyPart('mass', {
		type: 'box',
		role: 'core',
		through: throughTargets,
		width: readWidth
	});
	expect(typologyPart).toEqual({
		kind: 'mass',
		options: { type: 'box', role: 'core', through: ['base-1'], width: readWidth }
	});
	expect(drawCount).toBe(0);
	expect(
		Object.is(typologyPart.kind === 'mass' && typologyPart.options.through, throughTargets)
	).toBe(false);
	expect(() =>
		createTypologyPart('cut', {
			type: 'loggia',
			stories: readWidth
		} as unknown as TypologyPartOptions<'cut'>)
	).toThrow(TypeError);
});

test('typology and style lists use contract order and are detached', () => {
	expect(listTypologies()).toEqual(['courtyard', 'row', 'tower', 'hall']);
	expect(listStyles()).toEqual(['neutral', 'memphis', 'archigram', 'organic']);
	expect(listTypologies()).not.toBe(typologyIds);
	expect(listStyles()).not.toBe(styleIds);
});

test('validation rejects non-JSON slots, out-of-order part numbers, kind mismatches and bad scenes', () => {
	const scene = createSceneWithHouse(memphisCourtyardSettings, [wingLoggia, wingLoggia]);
	const document = readFirstHouseDocument(scene);
	expect(() =>
		createEditedHouse(document, {
			action: 'set',
			settings: { slots: { wall: new SharedArrayBuffer(8) } }
		})
	).toThrow(TypeError);
	expect(() =>
		createEditedHouse(document, {
			action: 'set',
			settings: { slots: { wall: BigInt(1) } }
		})
	).toThrow(TypeError);
	const mismatchedKindEdit = JSON.parse(
		'{"action":"set-part","kind":"mass","partId":"loggia-1","settings":{"stories":3}}'
	) as HouseEdit;
	expect(() => createEditedHouse(document, mismatchedKindEdit)).toThrow(TypeError);
	expect(() => validateHouse({ ...document, id: 1 })).toThrow(RangeError);
	expect(() => validateHouse({ ...document, parts: [...document.parts].reverse() })).toThrow(
		RangeError
	);
	expect(() => createHouseBuildContext({ ...scene, highestHouseNumber: 0 }, 'house-1')).toThrow(
		RangeError
	);
});

test('HE2/HE4: domain/house-dress keys its rows by the style and role names of world/house', () => {
	expect(houseDressStyleIds).toEqual([...styleIds]);
	expect(houseDressRoleNames).toEqual([...houseRoles]);
	for (const { roles } of Object.values(houseDressStyles))
		expect(Object.keys(roles)).toEqual([...houseRoles]);
});
