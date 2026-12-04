import { expect, test } from 'bun:test';
import { displacement, dotProduct, type Vec3 } from '../../core/geometry';
import { hasDockAperture } from '../face-dock';
import { example, fixture } from './example';
import { collar, connectionTypes, fitConnection, gangway, moduleConnections } from './index';

const { matchPorts, checkClearance, pruneConnections, placeConnection } = moduleConnections;

test('catalog order, contact and free-span connections expose distinct roles and geometry', () => {
	expect(connectionTypes.rows).toEqual([collar, gangway]);
	expect(gangway.role).toBe('passage');
	const site = fixture();
	expect(matchPorts(site).map(({ kind, source }) => [kind, source])).toEqual([
		['collar', 'suggested'],
		['gangway', 'suggested']
	]);
	expect(example()).toMatchObject([
		{ fits: true, role: 'load' },
		{
			fits: true,
			role: 'passage',
			from: [
				[3.65, 1.3, 0.35],
				[3.65, 2.7, 0.35],
				[3.65, 2.7, 0.09999999999999998],
				[3.65, 1.3, 0.09999999999999998]
			]
		}
	]);
});

test('a narrow aperture or a reserved gap rejects the same gangway for placement and suggestion', () => {
	const open = fixture();
	const [a, b] = [
		{ module: 'm1', socket: 'west-gap' },
		{ module: 'm2', socket: 'east-gap' }
	] as const;
	const placed = placeConnection(open, a, b);
	if (!placed) throw new Error('Expected a placeable gangway');
	expect(placed).toMatchObject({ kind: 'gangway', source: 'placed' });
	expect(checkClearance(placed, open)).toEqual({ clear: true });
	const narrow = fixture(0.5);
	expect(checkClearance(placed, narrow)).toEqual({
		clear: false,
		reason: 'deck misses an opening'
	});
	expect(matchPorts(narrow).map(({ kind }) => kind)).toEqual(['collar']);
	const blocked = { ...open, occupancy: new Map(open.occupancy).set('gap', 'm4') };
	expect(fitConnection(placed, blocked)).toMatchObject({
		fits: false,
		reason: 'no shared empty gap'
	});
	expect(placeConnection(blocked, a, b)).toBeUndefined();
	const kept = pruneConnections(blocked, [placed]);
	expect(kept).toEqual([]);
	expect(pruneConnections(open, kept)).toEqual([]);
	const withoutLeft = new Map(open.occupancy);
	withoutLeft.delete('left');
	expect(pruneConnections({ ...open, occupancy: withoutLeft }, [placed])).toEqual([]);
});

test('collar clearance and placement reject a tiny opening in either port order', () => {
	const open = fixture();
	const spec = matchPorts(open).find(({ kind }) => kind === 'collar');
	if (!spec) throw new Error('Expected the shared cap collar');
	const [a, b] = spec.ends;
	const narrow = {
		...open,
		bodies: open.bodies.map((body) => ({
			...body,
			ports: body.ports.map((port) =>
				port.owner === b.module && port.socket === b.socket
					? { ...port, aperture: port.aperture.map(([u, v]) => [u / 100, v / 100] as const) }
					: port
			)
		}))
	};
	for (const ends of [
		[a, b],
		[b, a]
	] as const) {
		expect(checkClearance({ ...spec, ends }, narrow).clear).toBe(false);
		expect(placeConnection(narrow, ...ends)).toBeUndefined();
	}
	expect(matchPorts(narrow).map(({ kind }) => kind)).toEqual(['gangway']);
});

test('a rotated gangway trims both deck ends to their port planes and checks the trimmed opening', () => {
	const open = fixture();
	const [spec] = matchPorts(open).filter(({ kind }) => kind === 'gangway');
	const [source] = open.bodies[0].ports;
	const targetFrame = {
		...open.bodies[1].ports[0].frame,
		normal: [-0.8, 0.6, 0] as Vec3,
		u: [-0.6, -0.8, 0] as Vec3
	};
	const rotate = (halfWidth: number) => {
		const [left, right, above] = open.bodies;
		const target = {
			...right.ports[0],
			frame: targetFrame,
			aperture: right.ports[0].aperture.map(([u, v]) => [Math.sign(u) * halfWidth, v] as const)
		};
		return { site: { ...open, bodies: [left, { ...right, ports: [target] }, above] }, target };
	};
	const { site, target } = rotate(1.65);
	const fit = fitConnection(spec, site);
	if (!fit.fits) throw new Error(fit.reason);
	for (const [port, vertices] of [
		[source, fit.from],
		[target, fit.to]
	] as const) {
		const local = vertices.map((point) => displacement(port.frame.origin, point));
		for (const point of local)
			expect(Math.abs(dotProduct(point, port.frame.normal))).toBeLessThan(1e-9);
		for (const point of local.slice(0, 2)) {
			expect(
				hasDockAperture(port.aperture, [
					dotProduct(point, port.frame.u),
					dotProduct(point, port.frame.v)
				])
			).toBe(true);
		}
	}
	// Projecting the untrimmed endpoint reads 0.56 m of half-width; the intersection needs 0.875 m.
	expect(fitConnection(spec, rotate(0.65).site)).toMatchObject({
		fits: false,
		reason: 'deck misses an opening'
	});
});
