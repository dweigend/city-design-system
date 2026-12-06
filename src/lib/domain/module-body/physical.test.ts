import { expect, test } from 'bun:test';
import { distance, measureOffsetDot, type Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import {
	buildFreeBody,
	buildPrismInsertion,
	buildPrismCut,
	readPhysicalVolume,
	type PrismCutParameters
} from './index';
import { physicalBodyExample } from './physical-example';

const totalVolume = (body: ReturnType<typeof buildFreeBody>) =>
	body.physical?.pieces.reduce((sum, faces) => sum + readPhysicalVolume(faces), 0) ?? 0;

test('a convex non-box host preserves its oriented domain topology through an angled cut', () => {
	const { host, shaft } = physicalBodyExample();
	expect(host.cells).toEqual([]);
	expect(host.ports.every(({ role }) => role.cell === null)).toBe(true);
	expect(shaft.body.patches.map(({ holes }) => holes?.length ?? 0).filter(Boolean)).toEqual([1, 1]);
	expect(shaft.cutPorts.map(({ status }) => status)).toEqual(['rejected', 'rejected']);
	expect(shaft.openings.map(({ socket }) => socket)).toEqual(
		['entry', 'exit'].map((side) => encodeKey([encodeKey(['shaft', host.id, 'top']), side]))
	);
	expect(totalVolume(shaft.body) + readPhysicalVolume(shaft.voidFaces)).toBeCloseTo(
		totalVolume(host),
		8
	);
	for (const { rimM, face, socket } of shaft.openings) {
		const port = shaft.body.ports.find((port) => port.socket === socket);
		expect(port?.aperture).toHaveLength(rimM.length);
		const original = host.patches.find(({ id }) => id === face);
		expect(original).toBeDefined();
		if (!original) throw new RangeError('Missing source face');
		expect(
			rimM.every(
				(point) => Math.abs(measureOffsetDot(original.normal, original.inset[0], point)) < 1e-8
			)
		).toBe(true);
	}
});

test('blind cut retains a ceiling or back face and rejects invalid candidates without mutation', () => {
	const { host } = physicalBodyExample();
	const sink = {
		face: 'top',
		rimM: [
			[2, 2, 4],
			[4, 2, 4],
			[3, 4, 4]
		],
		mode: 'sink',
		depthM: 1
	} satisfies PrismCutParameters;
	const result = buildPrismCut(host, sink, 'recess');
	expect(result.openings).toHaveLength(1);
	expect(result.body.patches.filter(({ physical }) => physical?.pocket)).toHaveLength(4);
	const before = JSON.stringify(result.body);
	expect(() => buildPrismCut(result.body, { ...sink, depthM: 4 }, 'breakout')).toThrow(
		'remaining web'
	);
	expect(() => buildPrismCut(result.body, sink, 'overlap')).toThrow('web between');
	expect(() => buildPrismCut(result.body, sink, 'recess')).toThrow('Duplicate authored cut');
	expect(JSON.stringify(result.body)).toEqual(before);
	const offsetRim = sink.rimM.map(([x, y, z]): Vec3 => [x + 0.25, y, z]);
	const moved = buildPrismCut(host, { ...sink, rimM: offsetRim }, 'recess');
	expect(moved.body.patches.map(({ id }) => id)).toEqual(result.body.patches.map(({ id }) => id));
});

test('a prism guest poses once and cuts a polygonal pocket or an addressed exit', () => {
	const { host } = physicalBodyExample();
	const guest = buildFreeBody({
		body: 'pod',
		frame: 'world',
		originM: [-6, -6, 0],
		sizeM: [1, 1, 7],
		bearing: 'attached',
		profile: [
			[0, 0],
			[1, 0],
			[0.5, 1]
		]
	});
	const face = { body: host.id, face: 'top' };
	const targets = [{ body: host, face, exit: 'base' }];
	const common = { guest: guest.id, hosts: [face] as const, clearanceM: 0.05 };
	const sink = buildPrismInsertion(guest, targets, { ...common, mode: 'sink', depthM: 1 }, 'sink');
	expect(sink.cuts[0].openings[0].rimM).toHaveLength(3);
	const pierce = buildPrismInsertion(
		guest,
		targets,
		{ ...common, mode: 'pierce', depthM: 5 },
		'pierce'
	);
	expect(pierce.cuts[0].openings).toHaveLength(2);
	expect(pierce.guest.insertHosts).toEqual([host.id]);
	expect(() =>
		buildPrismInsertion(guest, targets, { ...common, mode: 'pierce', depthM: 3 }, 'short')
	).toThrow();
});

test('ribbon stock shares mitered edges and has no interior joint surfaces', () => {
	const { ribbon } = physicalBodyExample();
	const material = ribbon.physical?.pieces ?? [];
	expect(material).toHaveLength(4);
	expect(ribbon.patches).toHaveLength(18);
	for (const [i, part] of material.slice(1).entries()) {
		const shared = part[5].every((point) =>
			material[i][3].some((other) => distance(point, other) < 1e-8)
		);
		expect(shared).toBe(true);
	}
	expect(totalVolume(ribbon)).toBeGreaterThan(0);
});
