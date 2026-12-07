import { expect, test } from 'bun:test';
import { createArchitectureSite } from '../architecture-site';
import { runBodyPhase } from './body-phase';
import { spanStock } from '../../domain/module-connection';
import { readLoadedStructure, readStructuralChecks } from '../architecture-structure';
import { runBearPhase } from './bear-phase';
import { readOccupiedBody, readSiteCellSections } from './body-cells';
import { buildBodies, wing } from './body-test-fixture';
import {
	buildHouse,
	createEditedHouse,
	createHouseBuildContext,
	createHouseDocument,
	createTypologyPart,
	type PartSpec
} from './index';
import { houseTypologies } from './typologies';
import { Random } from '../../core/random';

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
	expect(stack.geometry.structureBars).toEqual([]);
	expect(frame.geometry.structureBars.length).toBeGreaterThan(0);
	const segment = ({ from, to }: (typeof frame.geometry.structureBars)[number]) =>
		JSON.stringify(
			[from, to].map((point) => point.map((coordinate) => Math.round(coordinate * 1e6))).sort()
		);
	const bearingSegments = new Set(frame.geometry.structureBars.map(segment));
	expect(stack.geometry.frameBars.every((bar) => bearingSegments.has(segment(bar)))).toBe(true);
	expect(frame.parts.at(-1)?.status).toBe('applied');
	expect(frame.checks.unsupportedBodies).toEqual([]);
	expect(frame.checks.forceBalance).toEqual(stack.checks.forceBalance);
});

test('a one-story row carries weight through lattice columns', () => {
	const document = createHouseDocument({
		settings: { typology: 'row', structure: 'frame', height: 3.5 }
	});
	const starter = houseTypologies.row({
		...document.inputs,
		stories: 1,
		depth: 12,
		offsetM: [0, 0],
		random: Random.create({ seed: 1 })
	});
	const context = createHouseBuildContext(
		{ version: 'scene/1', seed: 1, highestHouseNumber: 1, houses: [document] },
		document.id
	);
	const phase = runBodyPhase(document, context, starter, Random.create({ seed: 1 }));
	const { site, layout, loadCase } = runBearPhase(document, context, phase);
	const loaded = readLoadedStructure(loadCase, layout, site);
	const latticeColumns = new Set(context.lattice.edges.map(({ id }) => id));
	expect(
		loaded.gravity.members.some(
			({ id, axialKN }) => latticeColumns.has(id) && axialKN !== null && axialKN > 0
		)
	).toBe(true);
	expect(loaded.gravity.reactedKN).toBeCloseTo(loaded.gravity.appliedKN);
});

test('an upper setback leaves an adjacent cell empty at that story', () => {
	const phase = buildBodies([
		createTypologyPart('mass', { type: 'box', role: 'base', width: 12, stories: 3 }),
		createTypologyPart('pose', { type: 'setback', on: 'base-1', stepM: 0.621 })
	]);
	const [base] = phase.bodies;
	const neighbor = createArchitectureSite(
		{
			kind: 'polygon',
			levels: 2,
			polygons: [
				{
					id: 'east',
					ring: [
						[5.8, -1],
						[6.8, -1],
						[6.8, 1],
						[5.8, 1]
					]
				}
			]
		},
		'box',
		{ datumZ: 0, levelHeightM: 3.5 }
	);
	if (!neighbor.ok) throw new RangeError(neighbor.message);
	const sections = readSiteCellSections(neighbor.value.space.cells);
	expect(readOccupiedBody(base, sections).cells).toEqual(['east/level/0']);
});
