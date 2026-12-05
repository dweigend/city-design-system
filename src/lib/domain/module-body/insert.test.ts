import { expect, test } from 'bun:test';
import { bounds, measurePolygon, type Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { fixture } from './example';
import {
	buildSinkInsertion,
	readModuleBodies,
	readPorts,
	readSinkFaces,
	readSinkSolids,
	worldBodyFrame,
	type BodyInsertParameters
} from './index';

function setup() {
	const bodies = readModuleBodies(
		fixture(),
		new Map([
			['west', 'host'],
			['seam', 'guest'],
			['east', 'other']
		])
	);
	const body = (id: string) =>
		required(
			bodies.find((body) => body.id === id),
			id
		);
	const host = (id: string) => ({
		body: body(id),
		frame: worldBodyFrame,
		face: {
			body: id,
			face: required(
				body(id).patches.find(({ normal }) => normal[2] > 0),
				'roof'
			).id
		}
	});
	return { guest: body('guest'), host: host('host'), other: host('other') };
}

function smallGuest(guest: ReturnType<typeof setup>['guest']) {
	// Narrow across both roof axes to leave a hole entirely inside the host roof.
	const ratio = 0.5;
	return {
		...guest,
		ports: [],
		patches: guest.patches.map((patch) => ({
			...patch,
			inset: patch.inset.map(([x, y, z]) => [x, y * ratio, z * ratio] as const)
		}))
	};
}

test('sink preserves the whole uncut ports and identifies the same remnants across metric edits', () => {
	const { guest, host } = setup();
	const solve = (depthM: number) =>
		buildSinkInsertion(smallGuest(guest), [host], host.face, depthM, {
			mode: 'sink',
			clearanceM: 0.15,
			cut: 'roof-pocket'
		});
	const first = solve(0.5);
	const second = solve(0.65);
	const faces = first.materials.flatMap((material) => readSinkFaces(material, first.materials));
	const roof = required(
		faces.find(
			({ role, source, holesM }) =>
				role === 'exterior' && source.face === host.face.face && holesM.length > 0
		),
		'roof rim'
	);
	const horizontalArea = (ring: (typeof roof)['outerM']) =>
		measurePolygon(ring.map(([x, y]): Vec2 => [x, y])).area;
	expect(horizontalArea(roof.outerM)).toBeGreaterThan(0);
	expect(horizontalArea(roof.holesM[0])).toBeLessThan(0);
	expect(first.cutPorts).toContainEqual({
		source: { module: 'host', socket: host.face.face },
		sourceFace: host.face,
		status: 'rejected',
		cut: 'roof-pocket'
	});
	expect(first.bodies[0].ports.map(({ socket }) => socket)).toEqual(
		host.body.ports.filter(({ socket }) => socket !== host.face.face).map(({ socket }) => socket)
	);
	expect(
		second.materials
			.flatMap((material) => readSinkFaces(material, second.materials))
			.map(({ id }) => id)
	).toEqual(faces.map(({ id }) => id));
	const guestBounds = required(
		bounds(
			first.materials
				.slice(1)
				.flatMap(readSinkSolids)
				.flatMap(({ facesM }) => facesM.flat())
		),
		'guest extent'
	);
	expect(guestBounds.min[2]).toBeCloseTo(roof.outerM[0][2] - 0.5, 6);
	expect(host.body.ports.some(({ socket }) => socket === host.face.face)).toBe(true);
});

test('one failed host rolls back the complete cut in sink and pierce mode', () => {
	const { guest, host, other } = setup();
	const snapshot = JSON.stringify([guest, host, other]);
	const reject = (mode: BodyInsertParameters['mode']) =>
		buildSinkInsertion(smallGuest(guest), [host, other], host.face, 0.5, {
			mode,
			clearanceM: 0,
			cut: 'test-cut'
		});
	expect(() => reject('sink')).toThrow('misses the named face of host other');
	expect(() => reject('pierce')).toThrow('misses the named face of host other');
	expect(JSON.stringify([guest, host, other])).toBe(snapshot);
	expect(() =>
		buildSinkInsertion(smallGuest(guest), [host], host.face, 2.4, {
			mode: 'sink',
			clearanceM: 0,
			cut: 'test-cut'
		})
	).toThrow('back wall');
});

test('a smaller authored aperture keeps its socket only when its required clearance also fits', () => {
	const { guest, host } = setup();
	const aperture = required(
		host.body.ports.find(({ socket }) => socket === host.face.face),
		'roof socket'
	);
	const frame = { ...aperture.frame, origin: [0.75, 0.75, aperture.frame.origin[2]] as const };
	const opening: readonly Vec2[] = [
		[-0.15, -0.15],
		[0.15, -0.15],
		[0.15, 0.15],
		[-0.15, 0.15]
	];
	const solve = (clearanceM: number) =>
		buildSinkInsertion(
			smallGuest(guest),
			[
				{
					...host,
					body: { ...host.body, ports: [{ ...aperture, frame, aperture: opening, clearanceM }] }
				}
			],
			host.face,
			0.55,
			{ mode: 'sink', clearanceM: 0.1, cut: 'rim-cut' }
		);
	const kept = solve(0.1);
	expect(kept.cutPorts[0]).toMatchObject({
		status: 'kept',
		source: { module: 'host', socket: aperture.socket }
	});
	expect(kept.bodies[0].ports[0].socket).toBe(aperture.socket);
	expect(solve(0.5).cutPorts[0]).toMatchObject({ status: 'rejected' });
});

test('the buried leading aperture is rejected even with a positive tangential joint', () => {
	const { guest, host } = setup();
	const small = smallGuest(guest);
	const resized = { ...small, ports: readPorts(small) };
	const leading = required(
		resized.ports.find(({ frame }) => frame.normal[0] > 0),
		'leading socket'
	);
	const result = buildSinkInsertion(resized, [host], host.face, 0.55, {
		mode: 'sink',
		clearanceM: 0.15,
		cut: 'seat'
	});
	expect(result.cutPorts).toContainEqual({
		source: { module: guest.id, socket: leading.socket },
		sourceFace: { body: guest.id, face: leading.socket },
		cut: 'seat',
		status: 'rejected'
	});
	const moved = required(
		result.bodies.find(({ id }) => id === guest.id),
		'moved guest'
	);
	expect(moved.ports.some(({ socket }) => socket === leading.socket)).toBe(false);
	const visible = result.materials.flatMap((body) => readSinkFaces(body, result.materials));
	for (const record of result.cutPorts)
		if (record.status === 'kept') {
			expect(
				visible.some(({ id }) => id.body === record.face.body && id.face === record.face.face)
			).toBe(true);
		}
});
