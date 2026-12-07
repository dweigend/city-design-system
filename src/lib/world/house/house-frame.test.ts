import { expect, test } from 'bun:test';
import { spanStock } from '../../domain/module-connection';
import { readLoadedStructure, readStructuralChecks } from '../architecture-structure';
import { runBearPhase } from './bear-phase';
import { buildBodies, wing } from './body-test-fixture';
import {
	buildHouse,
	createEditedHouse,
	createHouseBuildContext,
	createHouseDocument,
	createTypologyPart,
	type PartSpec
} from './index';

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
	const build = (structure: 'stack' | 'frame') => {
		const house = createEditedHouse(
			createHouseDocument({ settings: { structure, typology: 'row', height: 3.5 } }),
			{ action: 'add-part', part: { kind: 'frame', options: { type: 'grid', on: 'base-1' } } }
		);
		const context = createHouseBuildContext(
			{ version: 'scene/1', seed: 1, highestHouseNumber: 1, houses: [house] },
			house.id
		);
		return buildHouse(house, context);
	};
	const stack = build('stack');
	const frame = build('frame');
	expect(stack.geometry.frameBars.length).toBeGreaterThan(0);
	expect(frame.geometry.frameBars).toEqual([]);
	expect(frame.parts.at(-1)?.status).toBe('applied');
	expect(frame.checks.unsupportedBodies).toEqual([]);
	expect(frame.checks.forceBalance).toEqual(stack.checks.forceBalance);
});
