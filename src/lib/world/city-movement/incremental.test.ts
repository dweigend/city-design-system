import { expect, test } from 'bun:test';
import type { Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { createCitySite, readCityGrid, readCityParcels } from '../city-site';
import { cityMovementExample } from './example';
import {
	createCityMovement,
	createCityMovementSession,
	type CityMovement,
	type CityMovementBounds,
	type CityMovementHoldings
} from './index';

function fingerprint({ network, portalNodeIds }: CityMovement) {
	const entries = [...portalNodeIds];
	const from = entries[0][1];
	const to = entries[Math.floor(entries.length / 2)][1];
	const data = [network.nodes, network.edges, entries, network.readRoute(from, to)];
	return new Bun.CryptoHasher('sha256')
		.update(JSON.stringify(data, (_, value: unknown) => (Object.is(value, -0) ? '-0' : value)))
		.digest('hex');
}

function square([x, y]: readonly number[], half: number): readonly Vec2[] {
	return [
		[x - half, y - half],
		[x + half, y - half],
		[x + half, y + half],
		[x - half, y + half]
	];
}

function editFrontages(holdings: CityMovementHoldings, share: number): CityMovementHoldings {
	const count = Math.floor(holdings.lanes.length * share);
	const portalLanes = new Set(holdings.portals.map(({ laneId }) => laneId));
	const laneIds = new Set(
		holdings.lanes
			.filter(({ id }) => portalLanes.has(id))
			.slice(0, count)
			.map(({ id }) => id)
	);
	return {
		...holdings,
		portals: holdings.portals.map((portal) => {
			if (!laneIds.has(portal.laneId)) return portal;
			const [a, b] = portal.points;
			const dx = (b[0] - a[0]) / 16;
			const dy = (b[1] - a[1]) / 16;
			return {
				...portal,
				points: [
					[a[0] + dx, a[1] + dy],
					[b[0] + dx, b[1] + dy]
				]
			};
		})
	};
}

test('moving only the portals on 1% and 10% of lanes updates their routes', () => {
	const site = createCitySite(undefined, { seed: 1201 });
	const layout = readCityGrid(site, 1800);
	const holdings = readCityParcels(site, layout);
	const input = { site, layout, columns: [] };
	const session = createCityMovementSession();
	const original = session.read(input);
	const originalHash = fingerprint(original);
	const firstEdit = editFrontages(holdings, 0.01);
	const portal = required(
		holdings.portals.find(
			(portal, i) =>
				firstEdit.portals[i] !== portal && original.portalNodeIds.get(portal.id) === portal.id
		),
		'connected portal in the edited lanes'
	);
	const lane = holdings.lanes.find(({ id }) => id === portal.laneId);
	const from = 'ground/' + required(lane, 'portal lane').nodeIds[0];
	const [[x, y], [u, v]] = portal.points;
	const expectedX = (7 * x + 9 * u) / 16;
	const expectedY = (7 * y + 9 * v) / 16;
	expect(original.recomputedLaneCount).toBe(holdings.lanes.length);
	let previousCount = 0;
	for (const share of [0.01, 0.1, 0.01]) {
		const edited = { ...input, holdings: editFrontages(holdings, share) };
		const result = session.read(edited);
		const count = Math.floor(holdings.lanes.length * share);
		expect(fingerprint(result)).toBe(fingerprint(createCityMovement(edited)));
		expect(result.recomputedLaneCount).toBe(Math.abs(count - previousCount));
		expect(result.portalNodeIds.get(portal.id)).toBe(portal.id);
		const route = required(result.network.readRoute(from, portal.id), 'edited frontage route');
		const access = required(route.edges.at(-1), 'edited access edge');
		expect(access.id).toBe('access/' + portal.id);
		const [entryX, entryY] = required(access.points.at(-1), 'edited portal position');
		expect(entryX).toBeCloseTo(expectedX, 10);
		expect(entryY).toBeCloseTo(expectedY, 10);
		previousCount = count;
	}
	expect(fingerprint(original)).toBe(originalHash);
	expect(fingerprint(session.read(input))).toBe(originalHash);
	expect(session.read(input).recomputedLaneCount).toBe(0);
}, 20_000);

test('a different parcel can block and reopen a cached frontage without changing its portal', () => {
	const site = createCitySite(undefined, { seed: 1201 });
	const layout = readCityGrid(site, 1800);
	const holdings = readCityParcels(site, layout);
	const input = { site, layout, holdings, columns: [] };
	const session = createCityMovementSession();
	const initial = session.read(input);
	const access = required(
		initial.network.edges.find(({ id, lengthM }) => id.startsWith('access/') && lengthM > 3),
		'frontage segment'
	);
	const portal = required(
		holdings.portals.find(({ id }) => 'access/' + id === access.id),
		'covered portal'
	);
	const [a, b] = [access.points[0], required(access.points.at(-1), 'frontage end')];
	const x = (a[0] + b[0]) / 2;
	const y = (a[1] + b[1]) / 2;
	const outline = square([x, y], 1);
	const neighbor = required(
		holdings.parcels.find(({ id }) => id !== portal.parcelId),
		'neighboring parcel'
	);
	const blocked = {
		...input,
		holdings: {
			...holdings,
			parcels: holdings.parcels.map((parcel) =>
				parcel === neighbor ? { ...parcel, outline } : parcel
			)
		}
	};
	const result = session.read(blocked);
	expect(result.portalNodeIds.has(portal.id)).toBe(false);
	expect(fingerprint(result)).toBe(fingerprint(createCityMovement(blocked)));
	expect(result.recomputedLaneCount).toBeGreaterThan(0);
	expect(result.recomputedLaneCount).toBeLessThan(holdings.lanes.length / 100);
	const reopened = session.read(input);
	expect(reopened.portalNodeIds.has(portal.id)).toBe(true);
	expect(fingerprint(reopened)).toBe(fingerprint(initial));
}, 20_000);

test('bounded terrain edits near bridge and rail approaches match a fresh network', () => {
	const { site, layout, columns, rail, heads } = cityMovementExample();
	const holdings = readCityParcels(site, layout);
	const input = { site, layout, columns, rail, holdings };
	const session = createCityMovementSession();
	const initial = session.read(input);
	const station = required(rail, 'rail').stations[0];
	const approach = required(initial.network.readNode(station.approachId), 'station approach');
	const anchors = [initial.network.readNode('ground/' + heads[0]), approach];
	const boundFor = ([x, y]: readonly number[]): CityMovementBounds => ({
		min: [x - 10, y - 10],
		max: [x + 10, y + 10]
	});
	const bounds = anchors.map((node) =>
		boundFor(required(node, 'infrastructure approach').position)
	);
	const edited = {
		...input,
		site: {
			...site,
			sampleGround(x: number, y: number) {
				const ground = site.sampleGround(x, y);
				return bounds.some(
					({ min, max }) => x >= min[0] && y >= min[1] && x <= max[0] && y <= max[1]
				)
					? { ...ground, height: ground.height - 0.01 }
					: ground;
			}
		}
	};
	const result = session.read(edited, bounds);
	expect(fingerprint(result)).toBe(fingerprint(createCityMovement(edited)));
	expect(fingerprint(result)).not.toBe(fingerprint(initial));
	expect(result.recomputedLaneCount).toBeGreaterThan(0);
	expect(result.recomputedLaneCount).toBeLessThanOrEqual(holdings.lanes.length / 100);
	const blocked = {
		...edited,
		holdings: {
			...holdings,
			parcels: holdings.parcels.map((parcel, i) =>
				i === 0 ? { ...parcel, outline: square(approach.position, 1) } : parcel
			)
		}
	};
	const stationId = 'station/' + station.id;
	const obstructed = session.read(blocked);
	expect(initial.network.readNode(stationId)).toBeDefined();
	expect(obstructed.network.readNode(stationId)).toBeUndefined();
	expect(fingerprint(obstructed)).toBe(fingerprint(createCityMovement(blocked)));
	expect(session.read(input).recomputedLaneCount).toBe(holdings.lanes.length);
}, 20_000);

test('invalid local input leaves the last successful lane cache intact', () => {
	const site = createCitySite();
	const layout = readCityGrid(site, 500);
	const input = { site, layout, columns: [] };
	const session = createCityMovementSession();
	const initial = session.read(input);
	expect(() => session.read(input, [{ min: [0, 0], max: [-1, 1] }])).toThrow(RangeError);
	const unchanged = session.read(input);
	expect(unchanged.recomputedLaneCount).toBe(0);
	expect(fingerprint(unchanged)).toBe(fingerprint(initial));
});
