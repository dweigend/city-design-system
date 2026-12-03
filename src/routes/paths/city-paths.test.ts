import { expect, test } from 'bun:test';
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

test('keeps the rail above every roof it crosses', () => {
	const top = Math.max(...base.houses.map(({ roofZ }) => roofZ));
	for (const { position } of paths.rail?.stations ?? []) expect(position[2]).toBeGreaterThan(top);
});

test('frames rail ends and platforms in the local starting view', () => {
	const rail = paths.rail;
	if (!rail) throw new Error('Expected the default city to have rail');
	const { width, depth } = base.terrain.footprint;
	expect(paths.landmarks.length).toBe(rail.stations.length + 2);
	for (const [x, y] of paths.landmarks) {
		expect(Math.abs(x)).toBeLessThanOrEqual(width / 2 + 0.000001);
		expect(Math.abs(y)).toBeLessThanOrEqual(depth / 2 + 0.000001);
	}
	for (const { position } of rail.stations)
		expect(paths.landmarks).toContainEqual(base.toLocal(position));
	const wide = base.readFit('iso', paths.landmarks).subject;
	const bare = base.readFit('iso').subject;
	expect(wide?.halfHeight ?? 0).toBeGreaterThan(bare?.halfHeight ?? 0);
});

test('shows the paths in front of see-through houses and hides the walk until asked', () => {
	const network = presentCityPaths(base, paths, undefined, 'iso', false);
	expect(network.focus.active).toBe('paths');
	expect(network.focus.readLevel('center')).toBe('transparent');
	expect(network.drawables.length).toBe(
		base.drawables.length + paths.walkways.length + paths.transit.length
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
