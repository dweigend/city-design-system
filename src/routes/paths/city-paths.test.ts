import { expect, test } from 'bun:test';
import { required } from '../../lib/core/invariant';
import { projectFocus } from '../../lib/scene/stage';
import { readBaseCity } from '../_base-city/base-city';
import { presentCityPaths, readCityPaths } from './city-paths';

const viewport = { width: 600, metersPerPixel: 0.6, center: [0, 0, 0] as const };
const base = readBaseCity();
const paths = readCityPaths(base);

test('opens every house of the base city onto a lane of the network', () => {
	expect(paths.counts.lane).toBeGreaterThan(0);
	for (const { portalId } of base.houses) {
		const nodeId = paths.movement.portalNodeIds.get(portalId);
		expect(nodeId && paths.movement.network.readNode(nodeId)).toBeDefined();
	}
});

test('lands every station on the lanes and walks from a door to a platform', () => {
	expect(paths.counts.station).toBeGreaterThan(0);
	expect(paths.counts.stair).toBeGreaterThanOrEqual(paths.counts.station);
	expect(paths.route?.nodes.at(-1)).toStartWith('station/');
	expect(paths.highlight.length).toBeGreaterThan(0);
});

test('runs a supported viaduct between buildings near the ground', () => {
	const rail = required(paths.rail, 'default city viaduct');
	const [[, , height]] = rail.points;
	expect(height).toBeLessThan(Math.max(...base.houses.map(({ roofZ }) => roofZ)));
	expect(rail.piers.length).toBeGreaterThan(2);
	for (const { top, base: foundation } of rail.piers) {
		expect(top[2] - foundation[2]).toBeGreaterThan(0);
		expect(top[2] - foundation[2]).toBeLessThan(32);
		expect(base.site.sampleGround(foundation[0], foundation[1]).waterKind).toBeNull();
	}
});

test('connects the city to the opposite bank even without a built landing parcel', () => {
	const { network, portalNodeIds } = paths.movement;
	const bridge = required(
		network.edges.find(({ kind }) => kind === 'bridge'),
		'public bridge'
	);
	const [a, b] = bridge.nodeIds.map((id) => required(network.readNode(id), 'landing').position);
	expect(base.site.sampleGround(a[0], a[1]).waterKind).toBeNull();
	expect(base.site.sampleGround(b[0], b[1]).waterKind).toBeNull();
	expect(base.site.sampleGround((a[0] + b[0]) / 2, (a[1] + b[1]) / 2).waterKind).toBe('river');
	expect(
		[...portalNodeIds.values()].some((door) =>
			bridge.nodeIds.some((id) =>
				network.readRoute(door, id)?.edges.some(({ kind }) => kind === 'bridge')
			)
		)
	).toBe(true);
	expect(paths.walkways.some(({ id }) => id === 'path-bridges')).toBe(true);
});

test('renders a reachable skywalk with two committed openings', () => {
	const { spans, openings, movement } = paths.skywalks;
	expect(spans.length).toBeGreaterThan(0);
	expect(openings).toHaveLength(spans.length * 2);
	for (const {
		id,
		ports: [a, b]
	} of spans) {
		expect(a.object.owner).not.toBe(b.object.owner);
		expect(movement.readRoute(a.id, b.id)?.edges.map((edge) => edge.id)).toEqual([id]);
		expect(paths.walkways.some((part) => part.id === id + '/roof')).toBe(true);
	}
});

test('frames rail ends and platforms in the local starting view', () => {
	const rail = paths.rail;
	if (!rail) throw new Error('Expected the default city to have rail');
	const { width, depth } = base.terrain.footprint;
	expect(paths.landmarks.length).toBeGreaterThanOrEqual(rail.stations.length + 2);
	for (const [x, y] of paths.landmarks) {
		expect(Math.abs(x)).toBeLessThanOrEqual(width / 2 + 0.000001);
		expect(Math.abs(y)).toBeLessThanOrEqual(depth / 2 + 0.000001);
	}
	for (const { position } of rail.stations)
		expect(paths.landmarks).toContainEqual(base.toLocal(position));
	const fit = base.readFit('iso', paths.landmarks);
	const subject = required(fit.subject, 'framed city subject');
	for (const point of paths.landmarks) {
		const offset = required(
			projectFocus('iso', fit, [subject.center, point]),
			'landmark projection'
		);
		expect(2 * offset.halfWidth).toBeLessThanOrEqual(subject.halfWidth + 0.000001);
		expect(2 * offset.halfHeight).toBeLessThanOrEqual(subject.halfHeight + 0.000001);
	}
});

test('shows the paths in front of see-through houses and hides the walk until asked', () => {
	const network = presentCityPaths(base, paths, undefined, 'iso', false);
	expect(network.focus.active).toBe('paths');
	expect(network.focus.readLevel('center')).toBe('transparent');
	expect(network.drawables.length).toBe(
		base.ground.length + paths.tiles.length + paths.walkways.length + paths.transit.length
	);
	const walk = presentCityPaths(base, paths, undefined, 'iso', true);
	expect(walk.drawables.length).toBe(network.drawables.length + paths.highlight.length);
	expect(presentCityPaths(base, paths, undefined, 'plan', false).focus.active).toBe('plan');
});

test('styles the layered picture without changing its geometry', () => {
	for (const showRoute of [false, true]) {
		const { drawables, presentation } = presentCityPaths(base, paths, 'all', 'iso', showRoute);
		expect(presentation(viewport).map(({ shape }) => shape)).toEqual(
			drawables.map(({ shape }) => shape)
		);
	}
});
