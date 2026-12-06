import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import type { Vec3 } from '../../core/geometry';
import { buildFreeBody, buildPrismCut, buildPrismInsertion, modulePorts } from './index';

const host = buildFreeBody({
	body: 'host',
	frame: 'world',
	originM: [0, 0, 0],
	sizeM: [8, 8, 4],
	bearing: 'ground'
});
const guest = buildFreeBody({
	body: 'guest',
	frame: 'world',
	originM: [0, 0, 0],
	sizeM: [1, 1, 7],
	bearing: 'attached'
});

const square = (x: number): Vec3[] => [
	[x, 2, 4],
	[x + 1, 2, 4],
	[x + 1, 3, 4],
	[x, 3, 4]
];
const cut = (x: number) =>
	({ mode: 'pierce', face: 'top', exit: 'base', rimM: square(x) }) as const;

test('a guest cap touching the final pocket floor has no exposed port', () => {
	const face = { body: host.id, face: 'top' };
	const result = buildPrismInsertion(
		guest,
		[{ body: host, face }],
		{ guest: guest.id, hosts: [face], mode: 'sink', depthM: 1, clearanceM: 0.05 },
		'pocket'
	);
	expect(result.guest.ports.map(({ socket }) => socket)).not.toContain('top');
	expect(modulePorts.definePort(result.guest, 'top')).toBeUndefined();
	expect(result.guest.ports.map(({ socket }) => socket)).toContain('base');
	expect(result.guest.ports).toHaveLength(5);
	expect(result.cuts[0].openings).toHaveLength(1);
});

test('definePort rejects a full-face aperture spanning a hole on a remnant', () => {
	const shaft = buildPrismCut(host, cut(2), 'shaft');
	const remnant = required(
		shaft.body.patches.find(({ physical }) => physical?.source === 'top'),
		'roof remnant'
	);
	expect(remnant.holes).toHaveLength(1);
	expect(modulePorts.definePort(shaft.body, remnant.id)).toBeUndefined();
	expect(modulePorts.definePort(shaft.body, host.patches[2].id)).toBeDefined();
});

test('two disjoint cuts keep both sets of opening face references resolvable', () => {
	const first = buildPrismCut(host, cut(2), 'first');
	const second = buildPrismCut(first.body, cut(5), 'second');
	const remnant = second.body.patches.find(({ physical }) => physical?.source === 'top');
	expect(remnant?.holes).toHaveLength(2);
	for (const { id, face } of [...first.openings, ...second.openings]) {
		expect(
			second.body.patches.some((patch) => patch.id === face || patch.physical?.source === face)
		).toBe(true);
		expect(second.body.ports.some(({ socket }) => socket === id)).toBe(true);
	}
});

test('a zero-clearance oblique entry stops every floor corner at the guest cap', () => {
	const oblique = buildFreeBody({
		body: 'oblique',
		frame: 'world',
		originM: [-3.5, 0, 0],
		sizeM: [12, 8, 4],
		profile: [
			[0, 0],
			[1, 0],
			[1, 1],
			[2 / 3, 1]
		],
		bearing: 'ground'
	});
	const hosts = [host, oblique].map((body) => ({
		body,
		face: { body: body.id, face: body.patches[5].id }
	}));
	const result = buildPrismInsertion(
		guest,
		hosts,
		{
			guest: guest.id,
			hosts: [hosts[0].face, hosts[1].face],
			mode: 'sink',
			depthM: 2,
			clearanceM: 0
		},
		'oblique-pocket'
	);
	const floor = required(result.cuts[1].body.patches.at(-1), 'pocket floor');
	expect(floor.physical?.pocket).toBe(true);
	expect(floor.inset).toHaveLength(4);
	for (const [x] of floor.inset) expect(x).toBeCloseTo(2, 8);
});
