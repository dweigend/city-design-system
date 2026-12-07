import { expect, test } from 'bun:test';
import {
	houseRoles,
	houseStructures,
	partKinds,
	skipReasons,
	styleIds,
	typologyIds,
	type HouseDocument,
	type PartOptions,
	type PartTarget
} from './index';

// The vocabulary is an owner decision (house-engine.md, decisions 7 and 8): one list, no synonyms.
// Expectations are copied from the decision table, not derived from the module.

test('the seven kinds apply in pipeline order with their stages and types', () => {
	expect(partKinds.map(({ kind, stage, types }) => [kind, stage, types])).toEqual([
		['mass', 'body', ['box', 'round', 'chamfer', 'capsule', 'pod', 'ribbon', 'basement']],
		['pose', 'body', ['turn', 'polar', 'twist', 'setback', 'cantilever', 'hang']],
		['cut', 'body', ['court', 'shaft', 'passage', 'arch', 'recess', 'loggia', 'sink', 'pierce']],
		['shell', 'body', ['plate', 'perforated', 'band', 'tensile-sail']],
		['span', 'body', ['deck', 'stair', 'ramp', 'tube']],
		['frame', 'structure', ['box', 'braced', 'diagrid', 'exoskeleton', 'mast', 'fanned-truss']],
		['dress', 'dress', ['roof', 'opening', 'field', 'planting', 'asset']]
	]);
});

test('roles, typologies, styles, load paths and skip reasons are one closed list each', () => {
	expect(houseRoles).toEqual(['base', 'core', 'wing', 'shaft', 'crown', 'annex']);
	expect(typologyIds).toEqual(['courtyard', 'row', 'tower', 'hall']);
	expect(styleIds).toEqual(['neutral', 'memphis', 'archigram', 'organic']);
	expect(houseStructures).toEqual(['stack', 'frame']);
	expect(skipReasons).toEqual(['missing-target', 'skipped-target', 'no-fit', 'collision']);
});

test('a type belongs to its kind and a target names a role or a port', () => {
	const loggia: PartOptions<'cut'> = { type: 'loggia', on: 'wing-1', story: 2 };
	// @ts-expect-error A frame type is not a cut type.
	const mast: PartOptions<'cut'> = { type: 'mast' };
	const port: PartTarget = 'wing-1.east';
	// @ts-expect-error `facade` is neither a role nor a port.
	const facade: PartTarget = 'facade';
	expect<unknown>([loggia.type, mast.type, port, facade]).toEqual([
		'loggia',
		'mast',
		'wing-1.east',
		'facade'
	]);
});

test('a document stores only user parts and the part counter', () => {
	const document: HouseDocument = {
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
		nextPart: 2,
		parts: [{ id: 'part-1', kind: 'mass', options: { type: 'box', role: 'wing' } }]
	};
	expect(JSON.parse(JSON.stringify(document))).toEqual(document);
});
