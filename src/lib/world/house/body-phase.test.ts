import { expect, test } from 'bun:test';
import { buildBodies, wing } from './body-test-fixture';
import {
	readLoadedStructure,
	readStructuralChecks,
	readSupplementedLoadCase,
	structuralSystems
} from '../architecture-structure';
import { createTypologyPart } from './index';

test('application order, role matching and lazy draws include skipped mass identities', () => {
	let draws = 0;
	const result = buildBodies(
		[
			createTypologyPart('pose', { type: 'turn', angle: () => ++draws, on: 'wing-9' }),
			createTypologyPart('mass', { type: 'box', role: 'wing', width: () => 0 }),
			wing(-5),
			wing(5),
			createTypologyPart('pose', { type: 'turn', on: 'wing', yaw: () => ++draws * 0.1 })
		],
		[
			{ kind: 'shell', options: { type: 'plate', on: 'annex' } },
			{ kind: 'mass', options: { type: 'box', role: 'annex' } },
			{ kind: 'cut', options: { type: 'loggia', on: 'shaft' } }
		]
	);
	expect(result.parts.map(({ part }) => part.kind)).toEqual([
		'mass',
		'mass',
		'mass',
		'mass',
		'pose',
		'pose',
		'cut',
		'shell'
	]);
	expect(result.parts.map(({ body }) => body).slice(0, 4)).toEqual([
		'wing-1',
		'wing-2',
		'wing-3',
		'box-1'
	]);
	expect(result.parts[3]).toMatchObject({ status: 'applied', bodies: [] });
	expect(result.parts[4]).toMatchObject({
		status: 'skipped',
		reason: 'missing-target',
		part: { options: { type: 'turn', on: 'wing-9' } }
	});
	expect(result.parts[5]).toMatchObject({
		status: 'applied',
		part: { options: { yaw: 0.1 } },
		bodies: [
			{ body: 'wing-1', status: 'skipped', reason: 'skipped-target' },
			{ body: 'wing-2', status: 'applied' },
			{ body: 'wing-3', status: 'applied' }
		]
	});
	expect(result.parts[6]).toMatchObject({
		status: 'skipped',
		reason: 'missing-target',
		bodies: []
	});
	expect(draws).toBe(1);
});

test('a flush side attachment applies and obstructs the host rotation', () => {
	const result = buildBodies(
		[wing(-5), wing(5)],
		[
			{ kind: 'mass', options: { type: 'box', role: 'annex', on: 'wing-2.east' } },
			{ kind: 'pose', options: { type: 'turn', on: 'wing', yaw: 0.3 } },
			{ kind: 'cut', options: { type: 'loggia', story: 3 } }
		]
	);
	expect(result.parts[2]?.status).toBe('applied');
	expect(result.parts[3]).toMatchObject({
		status: 'applied',
		bodies: [
			{ body: 'wing-1', status: 'applied' },
			{ body: 'wing-2', status: 'skipped', reason: 'collision' }
		]
	});
	expect(result.parts[4]).toMatchObject({ status: 'skipped', reason: 'no-fit' });
});

test('a through mass needs every target and a missing target prevents draws', () => {
	let draws = 0;
	const result = buildBodies([
		wing(0),
		createTypologyPart('mass', { type: 'box', role: 'wing', width: () => 0 }),
		createTypologyPart('mass', {
			type: 'box',
			role: 'core',
			on: 'wing-1',
			through: ['wing-2', 'shaft-9'],
			width: () => ++draws
		}),
		createTypologyPart('mass', { type: 'box', role: 'shaft', width: 2, through: ['wing-1'] })
	]);
	expect(result.parts[2]).toMatchObject({
		body: 'core-1',
		reason: 'skipped-target',
		bodies: [
			{ body: 'wing-1', status: 'skipped', reason: 'skipped-target' },
			{ body: 'wing-2', status: 'skipped', reason: 'skipped-target' },
			{ body: 'shaft-9', status: 'skipped', reason: 'missing-target' }
		]
	});
	expect(result.parts[3]?.status).toBe('applied');
	expect(result.geometry.bodies[1]?.bounds).toMatchObject({ min: [-1, -1, 0], max: [1, 1, 7] });
	expect(draws).toBe(0);
});

test('a cut updates material surfaces and every shell type publishes face loops', () => {
	const result = buildBodies([
		wing(0),
		createTypologyPart('cut', { type: 'pierce', on: 'wing-1.east' }),
		...(['plate', 'perforated', 'band', 'tensile-sail'] as const).map((type) =>
			createTypologyPart('shell', { type, on: 'wing-1' })
		)
	]);
	expect(result.parts.map(({ status }) => status)).toEqual(Array(6).fill('applied'));
	expect(result.openings).toHaveLength(2);
	expect(result.voidFaces.length).toBeGreaterThan(0);
	expect(result.geometry.bodies[0]?.faces.some(({ holesM }) => holesM.length > 0)).toBe(true);
	expect(result.geometry.shells.map(({ type }) => type)).toEqual([
		'plate',
		'perforated',
		'band',
		'tensile-sail'
	]);
	for (const { faces } of result.geometry.shells) expect(faces.length).toBeGreaterThan(0);
});

test('spans resolve ports in order, deduplicate a shared body and reject solid crossings', () => {
	const link = createTypologyPart('span', { type: 'deck', from: 'wing-1.east', to: 'wing-2.west' });
	const clear = buildBodies([wing(-5), wing(5), link, link]);
	expect(clear.parts[2]?.status).toBe('applied');
	expect(clear.geometry.spans[0]?.faces).toHaveLength(6);
	expect(clear.spanContacts[0]).toMatchObject({ from: 'wing-1', to: 'wing-2' });
	expect(clear.spanContacts[0]?.seats.length).toBeGreaterThan(0);
	expect(clear.parts[3]).toMatchObject({ status: 'skipped', reason: 'collision' });
	const shared = buildBodies([
		wing(0),
		createTypologyPart('span', {
			type: 'deck',
			from: 'wing-1.east',
			to: 'wing-1.west'
		})
	]);
	expect(shared.parts[1]).toMatchObject({
		reason: 'no-fit',
		bodies: [{ body: 'wing-1', status: 'skipped', reason: 'no-fit' }]
	});
	const blocked = buildBodies([wing(-5), wing(5), wing(0), link]);
	expect(blocked.parts[3]).toMatchObject({
		reason: 'collision',
		bodies: [
			{ body: 'wing-1', status: 'skipped', reason: 'collision' },
			{ body: 'wing-2', status: 'skipped', reason: 'collision' }
		]
	});
});

test('an on-and-through core starts at the host roof and the stack carries every body', () => {
	const result = buildBodies([
		createTypologyPart('mass', { type: 'box', role: 'base', width: 8 }),
		createTypologyPart('mass', { type: 'box', role: 'shaft', width: 4, on: 'base-1' }),
		createTypologyPart('mass', {
			type: 'box',
			role: 'core',
			width: 2,
			on: 'base-1',
			through: ['shaft-1']
		})
	]);
	expect(result.geometry.bodies[2]?.elevationM).toBe(3.5);
	expect(result.geometry.bodies[2]?.heightM).toBe(3.5);
	const structureSite = {
		site: { space: result.context.addressSpace, lattice: result.context.lattice, rights: [] },
		occupancy: new Map(),
		bodies: result.bodies.map(({ module }) => module),
		physicalBearings: result.physicalBearings
	};
	const layout = structuralSystems.layoutBearings('stack', structureSite);
	const base = structuralSystems.resolveStructure('stack', layout, [], structureSite);
	const supplemented = readSupplementedLoadCase(structureSite, layout, base);
	expect(supplemented.ok).toBe(true);
	if (!supplemented.ok) throw new Error(supplemented.message);
	const checks = readStructuralChecks(
		readLoadedStructure(supplemented.value.loadCase, layout, structureSite)
	);
	expect(checks.forceBalance.conserved).toBe(true);
	expect(checks.unsupportedBodies).toEqual([]);
});

test('automatic user masses occupy free space within the site or skip when full', () => {
	const annex = { kind: 'mass', options: { type: 'box', role: 'annex', width: 3 } } as const;
	const fitting = buildBodies([wing(0)], [annex]);
	expect(fitting.parts[1]?.status).toBe('applied');
	expect(fitting.geometry.bodies[1]?.footprintM.flat().every((value) => Math.abs(value) <= 6)).toBe(
		true
	);
	const full = buildBodies([createTypologyPart('mass', { type: 'box', role: 'base' })], [annex]);
	expect(full.parts[1]).toMatchObject({ status: 'skipped', reason: 'collision' });
});
