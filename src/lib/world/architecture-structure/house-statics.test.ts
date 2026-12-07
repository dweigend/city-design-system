import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import {
	bodyPlacementDefaults,
	buildFreeBody,
	buildSinkInsertion,
	fitModuleBody,
	readFacing,
	readPortRef,
	worldBodyFrame
} from '../../domain/module-body';
import {
	frameBarTypes,
	readFrameBars,
	readLoadedStructure,
	readLoadPath,
	readStructuralChecks,
	structuralSystems,
	readSupplementedLoadCase
} from './index';
import { squareSite, structureSite } from './example';

function groundBody() {
	const site = squareSite('box');
	const ground = required(
		site.space.cells.find(({ level }) => level === 0),
		'ground cell'
	);
	return structureSite(site, new Map([[ground.id, 'base-1']]));
}

test('Frame seats an altered floor on the lattice and reports a floor clear of its seat', () => {
	const site = groundBody();
	const [base] = site.bodies;
	const placement = { ...bodyPlacementDefaults, body: base.id, fill: [0.7, 0.8, 1] } as const;
	const fitted = fitModuleBody(base, placement);
	const unsupported = fitModuleBody(
		base,
		{ ...placement, frame: 'raised' },
		{ frame: 'raised', originM: [0, 0, 0.5], yawRad: 0 }
	);
	const fittedPath = readLoadPath('frame', { ...site, bodies: [fitted] }, []);
	expect(fittedPath.gravity.reactedKN).toBeCloseTo(fittedPath.gravity.appliedKN);
	expect(fittedPath.graph.joints.some(({ id }) => id === 'body/base-1')).toBe(true);
	const raisedPath = readLoadPath('frame', { ...site, bodies: [unsupported] }, []);
	expect([...raisedPath.unsupported]).toEqual(['base-1']);
	expect(raisedPath.gravity.reactedKN).toBe(0);
});

test('an inserted guest carries its full load through the carved host’s pocket floor', () => {
	const site = squareSite('box');
	const [hostCell, guestCell] = site.space.cells.filter(({ level }) => level === 0);
	const input = structureSite(
		site,
		new Map([
			[hostCell.id, 'host'],
			[guestCell.id, 'guest']
		])
	);
	const [guest, host] = input.bodies;
	const narrowed = fitModuleBody(guest, {
		...bodyPlacementDefaults,
		body: guest.id,
		fill: [0.5, 0.5, 0.5]
	});
	const roof = required(
		host.patches.find(({ normal }) => readFacing(normal) === 'roof'),
		'host roof'
	);
	const face = { body: host.id, face: roof.id };
	const insertion = buildSinkInsertion(
		narrowed,
		[{ body: host, frame: worldBodyFrame, face }],
		face,
		0.5,
		{
			mode: 'sink',
			clearanceM: 0.05,
			cut: 'pocket'
		}
	);
	expect(insertion.bodies[0].carved).toBe(true);
	expect(insertion.bodies[1].inserted).toBe(true);
	const path = readLoadPath('frame', { ...input, bodies: insertion.bodies }, []);
	expect(path.gravity.reactedKN).toBeCloseTo(path.gravity.appliedKN);
	const guestLoad = required(
		path.loads.find(({ joint }) => joint === 'body/guest'),
		'guest load'
	);
	const pocketTransfer = required(
		path.graph.members.find(
			({ from, to }) =>
				(from === 'body/host' || to === 'body/host') &&
				[from, to].some((joint) => joint.includes('seat') && joint.includes('guest'))
		),
		'guest to pocket to host'
	);
	expect(path.gravity.members.find(({ id }) => id === pocketTransfer.id)?.verticalKN).toBeCloseTo(
		guestLoad.forceKN
	);
});

test('a free prism transfers its weight through ground contact or a named tie', () => {
	const site = squareSite('box');
	const prism = buildFreeBody({
		body: 'box-1',
		frame: 'world',
		originM: [1, 1, 0],
		sizeM: [1, 1, 2],
		bearing: 'ground'
	});
	const founded = groundBody();
	const roof = required(
		founded.bodies[0].ports.find(({ role }) => role.facing === 'roof'),
		'host roof port'
	);
	const [roofEast, roofNorth] = roof.frame.origin;
	const suspended = buildFreeBody({
		body: 'pod-1',
		frame: 'world',
		originM: [roofEast + 3, roofNorth, 1],
		sizeM: [1, 1, 1],
		bearing: 'attached'
	});
	const eye = required(
		suspended.ports.find(({ role }) => role.facing === 'roof'),
		'tie seat'
	);
	const suspension = {
		...founded,
		bodies: [...founded.bodies, suspended],
		physicalBearings: [
			{
				id: 'hang-1',
				mode: 'tie',
				seat: readPortRef(eye),
				bearing: readPortRef(roof),
				contacts: [eye.frame.origin, roof.frame.origin]
			}
		]
	} as const;
	for (const system of ['frame', 'stack']) {
		const loadPath = readLoadPath(
			system,
			{ ...structureSite(site, new Map()), bodies: [prism] },
			[]
		);
		expect(loadPath.gravity.appliedKN).toBeGreaterThan(0);
		expect(loadPath.gravity.reactedKN).toBeCloseTo(loadPath.gravity.appliedKN);
		expect(loadPath.graph.joints.some(({ support }) => support === 'pinned')).toBe(true);
		const held = readLoadPath(system, suspension, []);
		expect(held.gravity.reactedKN).toBeCloseTo(held.gravity.appliedKN);
		expect(held.gravity.members.find(({ id }) => id === 'hang-1')?.axialKN).toBeLessThan(0);
	}
});

test('one visible bar generator distinguishes the six frame parts and keeps bearing bars first', () => {
	const site = groundBody();
	const [base] = site.bodies;
	const bearing = readLoadPath('frame', site, []).graph;
	const barsByType = frameBarTypes.map((type) =>
		readFrameBars([{ id: `${type}-1`, type, body: base }])
	);
	expect(barsByType.every((bars) => bars.length > 0)).toBe(true);
	expect(
		new Set(barsByType.map((bars) => JSON.stringify(bars.map(({ from, to }) => [from, to])))).size
	).toBe(frameBarTypes.length);
	expect(readFrameBars([{ id: 'grid-1', type: 'grid', body: base }], bearing)).toEqual([]);
	const braced = { id: 'braced-1', type: 'braced', body: base } as const;
	const additions = readFrameBars([braced], bearing);
	expect(additions.length).toBeGreaterThan(0);
	expect(readFrameBars([braced, { ...braced, id: 'braced-2' }], bearing)).toEqual(additions);
});

test('body and roof dead loads reach the supports and a floating roof fails conservation', () => {
	const site = groundBody();
	const [base] = site.bodies;
	const roof = required(
		base.patches.find(({ normal }) => readFacing(normal) === 'roof'),
		'roof'
	);
	const deadLoads = [
		{ body: base.id, forceKN: 10 },
		{ body: base.id, face: roof.id, forceKN: 12 }
	];
	for (const system of ['frame', 'stack']) {
		const bare = readLoadPath(system, site, []);
		const loaded = readLoadPath(system, site, [], deadLoads);
		const layout = structuralSystems.layoutBearings(system, site);
		const loadCase = structuralSystems.resolveStructure(system, layout, [], site);
		const bearing = readSupplementedLoadCase(site, layout, loadCase);
		if (!bearing.ok) throw new RangeError(bearing.message);
		expect(readLoadedStructure(bearing.value.loadCase, layout, site, deadLoads)).toEqual({
			graph: loaded.graph,
			loads: loaded.loads,
			gravity: loaded.gravity,
			unsupported: loaded.unsupported
		});
		const force = bare.gravity.appliedKN + 22;
		expect(readStructuralChecks(loaded)).toEqual({
			unsupportedBodies: [],
			forceBalance: { appliedKN: force, reactedKN: force, differenceKN: 0, conserved: true }
		});
		expect(() =>
			readLoadPath(system, site, [], [{ body: base.id, face: 'missing', forceKN: 1 }])
		).toThrow(RangeError);
	}
	const upper = required(
		site.site.space.cells.find(({ level }) => level === 1),
		'upper cell'
	);
	const floating = structureSite(site.site, new Map([[upper.id, 'wing-1']]));
	const loose = readLoadPath('stack', floating, [], [{ body: 'wing-1', forceKN: 12 }]);
	expect(loose.gravity.balanced).toBe(true);
	expect(readStructuralChecks(loose)).toMatchObject({
		unsupportedBodies: ['wing-1'],
		forceBalance: { reactedKN: 0, conserved: false }
	});
});
