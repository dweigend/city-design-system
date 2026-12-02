import { expect, test } from 'bun:test';
import { createObjectPort } from '../../core/object';
import type { Vec2, Vec3 } from '../../core/geometry';
import {
	createVerticalCity,
	createVerticalMatches,
	readConnectedBuildings,
	readEntranceApproach,
	readVisibleVerticalLinks,
	type VerticalRole
} from './index';
import { createCitySite, type CitySite } from '../city-site';
import { fixtureApproach, fixtureGround, placedHouse, verticalExample } from './example';

test('occupied faces open atomically and connect walking and directed service graphs', () => {
	const { city, start, end } = verticalExample();
	expect(new Set(city.spans.map(({ role }) => role))).toEqual(
		new Set(['people', 'water', 'energy'])
	);
	expect(city.openings).toHaveLength(city.spans.length * 2);
	const route = city.movement.readRoute(start, end);
	expect(route?.edges.map(({ kind }) => kind)).toEqual([
		'lane',
		'interior',
		'skywalk',
		'interior',
		'lane'
	]);
	expect(new Set(city.services.edges.map(({ role }) => role))).toEqual(
		new Set(['water', 'energy'])
	);
	for (const edge of city.services.edges) {
		const from = city.services.terminals.find(({ id }) => id === edge.from);
		const to = city.services.terminals.find(({ id }) => id === edge.to);
		expect(from?.access).toMatchObject({ kind: 'service', direction: 'out' });
		expect(to?.access).toMatchObject({ kind: 'service', direction: 'in' });
		expect(city.movement.readNode(edge.from)).toBeUndefined();
	}
	const shells = readConnectedBuildings(city.stock, city.spans, city.openings);
	expect(shells.size).toBe(2);
	expect([...shells.values()].every((parts) => parts.some(({ id }) => id.includes('stairs')))).toBe(
		true
	);
});

test('invalid apertures, opposite directions, disconnected cores and swept obstructions leave no openings', () => {
	const { city } = verticalExample();
	const span = city.spans.find(({ role }) => role === 'people');
	if (!span) throw new Error('Missing fixture skywalk');
	const [a, b] = span.ports;
	const owners = new Set([a.object.owner, b.object.owner]);
	const input = { owners, ports: [a, b], obstacles: [], terrainUpperM: () => 0 };
	expect(createVerticalMatches(input).spans).toHaveLength(1);
	const tiny: readonly Vec2[] = [
		[-0.1, -0.1],
		[0.1, -0.1],
		[0.1, 0.1],
		[-0.1, 0.1]
	];
	const blocked = { ...a, state: 'blocked' as const };
	const inputAperture = { ...a, object: createObjectPort({ ...a.object, aperture: tiny }) };
	const frame = { ...a.object.frame, u: b.object.frame.u, normal: b.object.frame.normal };
	const backward = { ...a, object: createObjectPort({ ...a.object, frame }) };
	for (const bad of [blocked, inputAperture, backward]) {
		expect(createVerticalMatches({ ...input, ports: [bad, b] }).openings).toHaveLength(0);
	}
	const outline: readonly Vec2[] = [
		[23, 0],
		[24, 0],
		[24, 20],
		[23, 20]
	];
	const obstacles = [{ id: 'middle', outline, bottom: 0, top: 12 }];
	expect(createVerticalMatches({ ...input, obstacles }).openings).toHaveLength(0);
	expect(createVerticalMatches({ ...input, terrainUpperM: () => 12 }).openings).toHaveLength(0);
	expect(createVerticalMatches({ ...input, ports: [b, a] }).spans).toEqual(
		createVerticalMatches(input).spans
	);
	const service = city.spans.find(({ role }) => role === 'water');
	if (!service) throw new Error('Missing fixture water terminal');
	const [source, sink] = service.ports;
	if (sink.access.kind !== 'service') throw new Error('Expected service access');
	const wrongDirection = { ...sink, access: { ...sink.access, direction: 'out' as const } };
	const missingRiser = { ...sink, access: { ...sink.access, riser: [] } };
	for (const terminal of [wrongDirection, missingRiser])
		expect(createVerticalMatches({ ...input, ports: [source, terminal] }).spans).toEqual([]);
});

test('a fresh snapshot removes ownerless spans and matches identically after input reordering', () => {
	const { read, buildings, city } = verticalExample();
	expect(read(buildings.toReversed()).spans).toEqual(city.spans);
	expect(read(buildings.slice(1)).openings).toEqual([]);
	const partial = buildings.map((building) => ({
		...building,
		house: {
			...building.house,
			storeys: 1,
			cells: building.house.cells.map((cell) => ({ ...cell, toStorey: Math.min(cell.toStorey, 1) }))
		}
	}));
	expect(read(partial).openings).toEqual([]);
});

const allRoles: VerticalRole[] = ['energy', 'people', 'water'];
type FixtureHouse = ReturnType<typeof placedHouse>;

function rematch(buildings: readonly FixtureHouse[]) {
	return createVerticalCity('flat', buildings, fixtureGround(buildings), () => 0, fixtureApproach);
}

function links(snapshot: ReturnType<typeof rematch>) {
	return { spans: snapshot.spans, openings: snapshot.openings, services: snapshot.services.edges };
}

test('moving entire occupied buildings preserves role-specific pair IDs and translates every span', () => {
	const initial = rematch([placedHouse('west', 0, 3, 0), placedHouse('east', 28, 4, 0)]);
	const buildings = [placedHouse('east', 108, 4, 0), placedHouse('west', 80, 3, 0)];
	const moved = rematch(buildings);
	expect(links(moved)).toEqual(links(rematch(buildings.toReversed())));
	expect([...new Set(moved.spans.map(({ role }) => role))].sort()).toEqual(allRoles);
	expect(moved.spans.map(({ id }) => id)).toEqual(initial.spans.map(({ id }) => id));
	for (const [i, span] of moved.spans.entries()) {
		const [from, to] = initial.spans[i].centerline;
		const translate = ([x, y, z]: Vec3): Vec3 => [x + 80, y, z];
		expect(span.centerline).toEqual([translate(from), translate(to)]);
	}
});

function occupiedStoreys(building: FixtureHouse, storeys: number): FixtureHouse {
	return {
		...building,
		house: {
			...building.house,
			storeys,
			cells: building.house.cells.map((cell) => ({
				...cell,
				toStorey: Math.min(cell.toStorey, storeys)
			}))
		}
	};
}

test('one additional occupied storey grants new people, water and energy spans', () => {
	const a = placedHouse('west', 0, 3, 0);
	const c = placedHouse('east', 28, 4, 0);
	const before = rematch([a, occupiedStoreys(c, 2)]);
	const after = rematch([a, occupiedStoreys(c, 3)]);
	expect(links(after)).toEqual(links(rematch([occupiedStoreys(c, 3), a])));
	const prior = new Set(before.spans.map(({ id }) => id));
	expect(after.spans.filter(({ id }) => prior.has(id)).map(({ id }) => id)).toEqual([...prior]);
	const added = after.spans.filter(({ id }) => !prior.has(id));
	expect([...new Set(added.map(({ role }) => role))].sort()).toEqual(allRoles);
	expect(added.every(({ ports }) => ports.every(({ datumIndex }) => datumIndex === 2))).toBe(true);
});

test('demolishing the preferred owner restores the other complete three-role pair', () => {
	const a = placedHouse('west', 0, 3, 0);
	const b = placedHouse('rear', -25, 2, 0);
	const c = placedHouse('east', 28, 4, 0);
	const before = rematch([a, b, c]);
	const owner = (snapshot: ReturnType<typeof rematch>, id: string) =>
		snapshot.stock.find(({ building }) => building.parcel.id === id)?.owner;
	const competing = before.spans.filter(({ ports }) =>
		ports.some(({ object }) => object.owner === owner(before, 'east'))
	);
	expect([...new Set(competing.map(({ role }) => role))].sort()).toEqual(allRoles);
	expect(
		competing.every(({ ports }) =>
			ports.some(({ object }) => object.owner === owner(before, 'west'))
		)
	).toBe(true);
	const cropped = readVisibleVerticalLinks(before, new Set([b.space.id, c.space.id]), 48);
	expect(cropped.spans).toHaveLength(0);
	expect(cropped.openings).toHaveLength(0);
	const after = rematch([b, c]);
	expect(links(after)).toEqual(links(rematch([c, b])));
	expect([...new Set(after.spans.map(({ role }) => role))].sort()).toEqual(allRoles);
	expect(
		after.spans.every(({ ports }) =>
			ports.some(({ object }) => object.owner === owner(after, 'rear'))
		)
	).toBe(true);
	expect(after.openings).toHaveLength(after.spans.length * 2);
});

test('carved ground entrances connect their real stair run to the occupied core', () => {
	const { city, start, end } = verticalExample(1);
	expect(city.stock.every(({ entranceStair }) => entranceStair !== undefined)).toBe(true);
	expect(city.movement.readRoute(start, end)?.edges.some(({ kind }) => kind === 'skywalk')).toBe(
		true
	);
	const shells = readConnectedBuildings(city.stock, city.spans, city.openings);
	expect(
		[...shells.values()].every(
			(parts) =>
				parts.some(({ id }) => id.includes('entry-landing')) &&
				parts.some(({ id }) => id.includes('entrance-stair'))
		)
	).toBe(true);
});

test('entrance rejects a bank or a cut inside the running width while the centerline stays dry', () => {
	const { buildings } = verticalExample();
	const ground = fixtureGround(buildings);
	const flat = createCitySite(() => ({ height: 0, waterKind: null, waterClearance: Infinity }));
	const read = (site: CitySite) =>
		createVerticalCity(
			'flat',
			buildings,
			ground,
			() => 0,
			(from, frame) => readEntranceApproach(site, from, frame)
		);
	expect(read(flat).spans.some(({ role }) => role === 'people')).toBe(true);
	// The terminal fixture's front door is at x=5 or x=15. A side strip covers
	// part of both eligible perpendicular approaches without touching their axes.
	for (const obstacle of ['water', 'slope']) {
		const site = createCitySite((x, y) => {
			const side =
				(Math.abs((x % 28) - 5) > 0.25 && Math.abs((x % 28) - 5) < 0.5) ||
				(Math.abs((x % 28) - 15) > 0.25 && Math.abs((x % 28) - 15) < 0.5);
			const hit = side && y < -0.3 && y > -0.9;
			if (hit && obstacle === 'water')
				return { height: 0, waterKind: 'river', waterClearance: -0.1, waterHeight: 0 };
			return { height: hit ? 0.3 : 0, waterKind: null, waterClearance: Infinity };
		});
		expect(read(site).spans).toHaveLength(0);
	}
});

test('a skywalk one meter above an active guideway is inside its railway clearance', () => {
	const { buildings, city } = verticalExample();
	const span = city.spans.find(({ role }) => role === 'people');
	if (!span) throw new Error('Missing fixture skywalk');
	const height = span.centerline[0][2] - 1;
	const rail = {
		points: [
			[24, -10, height],
			[24, 30, height]
		] as const,
		piers: [],
		stations: [],
		wetRuns: 0,
		lengthM: 40,
		gradeRatio: 0,
		minimumRadiusM: Infinity
	};
	const active = createVerticalCity(
		'flat',
		buildings,
		fixtureGround(buildings),
		() => 0,
		fixtureApproach,
		rail
	);
	expect(active.spans.some(({ id }) => id === span.id)).toBe(false);
	expect(active.openings.some(({ id }) => id === span.ports[0].id)).toBe(false);
});
