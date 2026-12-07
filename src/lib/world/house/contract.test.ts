import { expect, test } from 'bun:test';
import {
	houseRoles,
	houseStructures,
	partKinds,
	portSides,
	skipReasons,
	styleIds,
	typologyIds,
	type HouseDocument,
	type PartId,
	type PartOptions,
	type PartSettings,
	type PartTarget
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
	// @ts-expect-error A frame type is not a cut type.
	const mastAsCutOptions: PartOptions<'cut'> = { type: 'mast' };
	const validTargets: PartTarget[] = ['wing', 'wing-1', 'wing-1.east', 'core-1.top'];
	// @ts-expect-error `facade` is neither a role, a body nor a port.
	const facadeTarget: PartTarget = 'facade';
	// @ts-expect-error A port belongs to one numbered body.
	const portOnBareRole: PartTarget = 'wing.east';
	// @ts-expect-error A port sits on one of the six sides.
	const portOnUnknownSide: PartTarget = 'wing-1.front';
	const writtenValues: unknown[] = [
		loggiaOptions.type,
		portholeOptions.asset,
		mastAsCutOptions.type,
		validTargets,
		facadeTarget,
		portOnBareRole,
		portOnUnknownSide
	];
	expect(writtenValues).toEqual([
		'loggia',
		'porthole',
		'mast',
		['wing', 'wing-1', 'wing-1.east', 'core-1.top'],
		'facade',
		'wing.east',
		'wing-1.front'
	]);
});

test('part settings change options but never the type', () => {
	const tallerWingSettings: PartSettings<'mass'> = { stories: 3 };
	// @ts-expect-error The type is fixed when the part is added; delete it and add a new part.
	const retypedWingSettings: PartSettings<'mass'> = { type: 'capsule' };
	expect<unknown[]>([tallerWingSettings, retypedWingSettings]).toEqual([
		{ stories: 3 },
		{ type: 'capsule' }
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
			{ id: 'loggia-2', kind: 'cut', options: { type: 'loggia', on: 'wing-1', story: 2 } }
		]
	};
	// @ts-expect-error A part id names a part type.
	const opaquePartId: PartId = 'p1';
	expect<unknown>(opaquePartId).toBe('p1');
	expect(JSON.parse(JSON.stringify(courtyardDocument))).toEqual(courtyardDocument);
});
