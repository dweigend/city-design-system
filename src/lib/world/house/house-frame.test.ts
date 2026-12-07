import { expect, test } from 'bun:test';
import { readModuleBodies } from '../../domain/module-body';
import { spanStock } from '../../domain/module-connection';
import { readLoadedStructure, readStructuralChecks } from '../architecture-structure';
import { runBearPhase } from './bear-phase';
import { buildBodies, wing } from './body-test-fixture';
import { createHouseDocument, createTypologyPart, type PartSpec } from './index';

test.each(['stack', 'frame'] as const)(
	'visible frame ownership and spans preserve the %s load path',
	(structure) => {
		const sheet = [
			wing(-4),
			wing(4),
			createTypologyPart('span', {
				type: 'deck',
				from: 'wing-1.east',
				to: 'wing-2.west',
				clearanceM: 1.9
			})
		];
		const parts: PartSpec[] = [
			{ kind: 'frame', options: { type: 'grid', on: 'wing' } },
			{ kind: 'frame', options: { type: 'braced', on: 'wing-2.west' } },
			{ kind: 'frame', options: { type: 'diagrid', on: 'wing-9' } }
		];
		const document = createHouseDocument({ settings: { structure } });
		const phase = buildBodies(sheet, parts);
		const {
			site,
			layout,
			loadCase,
			frameBars,
			parts: readings
		} = runBearPhase(document, phase.context, phase);
		expect(readings.map(({ status }) => status)).toEqual(['applied', 'applied', 'skipped']);
		expect(
			frameBars.filter(({ id }) => id.includes('braced-1')).every(({ role }) => role === 'brace')
		).toBe(true);
		expect(frameBars.some(({ id }) => id.includes('grid-1'))).toBe(true);
		const loaded = readStructuralChecks(readLoadedStructure(loadCase, layout, site));
		const withoutSpan = runBearPhase(
			document,
			phase.context,
			buildBodies(sheet.slice(0, 2), parts)
		);
		const bare = readStructuralChecks(
			readLoadedStructure(withoutSpan.loadCase, withoutSpan.layout, withoutSpan.site)
		);
		expect(loaded.forceBalance.appliedKN - bare.forceBalance.appliedKN).toBeCloseTo(
			2 * spanStock.supportLoadKN
		);
		expect(loaded.forceBalance.conserved).toBe(true);
		expect(loaded.unsupportedBodies).toEqual([]);
		expect(
			loadCase.graph.joints
				.filter(({ id }) => id.includes('/seat/'))
				.map(({ position }) => position)
		).toEqual([...phase.spanContacts[0].seats]);
	}
);

test('the bearing frame claims coincident visible edges while the stack leaves them to grid', () => {
	const phase = buildBodies(
		[wing(0)],
		[{ kind: 'frame', options: { type: 'grid', on: 'wing-1' } }]
	);
	const { addressSpace: space, siteCells } = phase.context;
	const occupancy = new Map([[siteCells[0], 'wing-1']]);
	const [module] = readModuleBodies({ space, rights: [] }, occupancy);
	const body = { ...phase.bodies[0], module };
	const entries = new Map(phase.entries).set(body.id, { role: body.role, placed: body });
	const occupied = { ...phase, entries, bodies: [body] };
	const stack = runBearPhase(
		createHouseDocument({ settings: { structure: 'stack' } }),
		phase.context,
		occupied
	);
	const frame = runBearPhase(
		createHouseDocument({ settings: { structure: 'frame' } }),
		phase.context,
		occupied
	);
	expect(stack.frameBars.length).toBeGreaterThan(0);
	expect(frame.frameBars).toEqual([]);
	expect(frame.parts[0]?.status).toBe('applied');
});
