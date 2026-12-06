import { expect, test } from 'bun:test';
import type { Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { createCitySite, readCityGrid, readCityParcels } from '../city-site';
import {
	createCityMovement,
	createCityMovementSession,
	createLocalCityRailSurvey,
	type CityMovement
} from './index';

function expectGraph(actual: CityMovement, expected: CityMovement) {
	expect(actual.network.nodes).toEqual(expected.network.nodes);
	expect(actual.network.edges).toEqual(expected.network.edges);
	expect([...actual.portalNodeIds]).toEqual([...expected.portalNodeIds]);
}

test('a mutable revision tuple refreshes cached lane elevations', () => {
	const base = createCitySite();
	const layout = readCityGrid(base, 500);
	const holdings = readCityParcels(base, layout);
	const revision = [0];
	const site = {
		...base,
		terrainRevision: () => revision,
		sampleGround(x: number, y: number) {
			const ground = base.sampleGround(x, y);
			return { ...ground, height: ground.height - revision[0] };
		}
	};
	const input = { site, layout, holdings, columns: [] };
	const session = createCityMovementSession();
	const initial = session.read(input);
	const [portalId] = required(
		initial.portalNodeIds.entries().find(([id, nodeId]) => id === nodeId),
		'frontage portal'
	);
	const entry = required(initial.network.readNode(portalId), 'original portal node');
	const [x, y, z] = entry.position;
	revision[0] = 1;
	const updated = session.read(input, []);
	expect(updated.network.readNode(portalId)?.position).toEqual([x, y, z - 1]);
	expect(updated.recomputedLaneCount).toBe(holdings.lanes.length);
	expectGraph(updated, createCityMovement(input));
});

test('a mutable revision tuple invalidates a bridge obstructed in isolation', () => {
	const base = createCitySite(undefined, { seed: 1201 });
	const layout = readCityGrid(base, 1800);
	const holdings = readCityParcels(base, layout);
	const { readSpanUpperM } = createLocalCityRailSurvey(base, layout);
	const revision = [0];
	const obstruction: { crest?: Vec2 } = {};
	const site = {
		...base,
		terrainRevision: () => revision,
		sampleGround(x: number, y: number) {
			const ground = base.sampleGround(x, y);
			const { crest } = obstruction;
			return crest?.[0] === x && crest[1] === y ? { ...ground, height: 100 } : ground;
		},
		readSurfaceUpperM(a: Vec2, b: Vec2, half = 0) {
			const { crest } = obstruction;
			const padX = a[0] === b[0] ? half : 0;
			const padY = a[1] === b[1] ? half : 0;
			if (
				crest &&
				crest[0] >= Math.min(a[0], b[0]) - padX &&
				crest[0] <= Math.max(a[0], b[0]) + padX &&
				crest[1] >= Math.min(a[1], b[1]) - padY &&
				crest[1] <= Math.max(a[1], b[1]) + padY
			)
				return 100;
			return readSpanUpperM(a, b, half);
		}
	};
	const input = { site, layout, holdings, columns: [] };
	const session = createCityMovementSession();
	const initial = session.read(input);
	const bridge = required(
		initial.network.edges.find(({ kind }) => kind === 'bridge'),
		'open bridge'
	);
	const [from, to] = bridge.nodeIds;
	expect(initial.network.readRoute(from, to)?.edges.map(({ id }) => id)).toEqual([bridge.id]);
	const middle = Math.floor(bridge.points.length / 2);
	const [x, y] = bridge.points[middle - 1];
	const [u, v] = bridge.points[middle];
	obstruction.crest = [(x + u) / 2, (y + v) / 2];
	revision[0] = 1;
	const blocked = session.read(input);
	expect(blocked.network.edges.some(({ id }) => id === bridge.id)).toBe(false);
	expect(blocked.recomputedLaneCount).toBe(holdings.lanes.length);
	const detour = blocked.network.readRoute(from, to);
	expect(detour?.edges.some(({ id }) => id === bridge.id) ?? false).toBe(false);
	expect(detour?.lengthM ?? Infinity).toBeGreaterThan(bridge.lengthM);
	expect(blocked.network.edges.filter(({ kind }) => kind === 'lane')).toEqual(
		initial.network.edges.filter(({ kind }) => kind === 'lane')
	);
	const full = createCityMovement(input);
	expect(detour).toEqual(full.network.readRoute(from, to));
	expectGraph(blocked, full);
}, 20_000);

test('fresh equal revision tuples reuse lanes and bridges', () => {
	const base = createCitySite(undefined, { seed: 1201 });
	const layout = readCityGrid(base, 1800);
	const { readSpanUpperM } = createLocalCityRailSurvey(base, layout);
	let revisionReads = 0;
	let boundReads = 0;
	const site = {
		...base,
		terrainRevision() {
			revisionReads++;
			return [1];
		},
		readSurfaceUpperM(a: Vec2, b: Vec2, half?: number) {
			boundReads++;
			return readSpanUpperM(a, b, half);
		}
	};
	const input = { site, layout, columns: [] };
	const session = createCityMovementSession();
	const initial = session.read(input);
	expect(boundReads).toBeGreaterThan(0);
	const initialRevisionReads = revisionReads;
	boundReads = 0;
	const unchanged = session.read(input);
	expect(unchanged.recomputedLaneCount).toBe(0);
	expect(boundReads).toBe(0);
	expect(initialRevisionReads).toBe(1);
	expect(revisionReads).toBe(2);
	expectGraph(unchanged, initial);
}, 20_000);
