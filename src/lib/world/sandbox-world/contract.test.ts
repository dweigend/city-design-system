import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { createWorldReference, encodeKey } from '../../core/ref';
import { readCellStoreys } from '../../domain/cell-space';
import { readCityColumns } from '../../domain/city-volume';
import {
	createSandboxDocument,
	readPlacementId,
	SandboxDataError,
	restoreSandboxDocument,
	UnsupportedSandboxVersionError,
	type SandboxEdit,
	type PlacementChange
} from '../../domain/sandbox-document';
import {
	houseStyles,
	readHousePartRefs,
	readPartyWallExposure,
	type AdjoiningWall
} from '../../domain/house-court';
import {
	createParcelHouse,
	createParcelHouseObject,
	createTownHouseStudy,
	readParcelHouseWalls,
	townHouseRecipe
} from '../house-site';
import {
	createCitySite,
	readCityDistricts,
	readCityGrid,
	type CityGrid,
	type CitySite
} from '../city-site';
import { readAsset } from '../asset-registry';
import { resolveParams } from '../../core/params';
import {
	createDimensionedSandboxWorld,
	createPlacementCache,
	createSandboxWorld,
	readDispatchedSandbox,
	readSandboxPlanSave,
	UnavailableHostError
} from './index';
import { example } from './example';

function columnMap(site: CitySite, layout: CityGrid) {
	return new Map(
		readCityColumns(layout.grid, readCityDistricts(site, layout)).map((column) => [
			column.planCellId,
			column
		])
	);
}

const testWorld = {
	seed: 1,
	id: 'test-plan',
	registryRevision: 'registry-test',
	terrainRevision: 'terrain-test',
	topologyRevision: 'topology-test'
};

test('connects a painted Town house to its frontage lane and replays its active and undone states', () => {
	const { world, parcels } = example();
	const parcel = parcels.find(({ splitPath }) => splitPath.join('/') === '0/0/1/1');
	if (!parcel) throw new Error('Expected the Town corner parcel');
	const host = { kind: 'parcel', id: parcel.id } as const;
	const document = world.createDocument();
	const edit = world.place('house/court-neutral', host);
	document.apply([{ ...edit, seed: 1 }]);
	const house = document.readPlacement(host);
	if (!house) throw new Error('Expected a painted house');
	const entrance = world.build(house).anchors.find(({ name }) => name === 'entrance')?.position;
	if (!entrance) throw new Error('Expected a painted house entrance');
	expect(world.placeHouseConnection(document, parcel.id)).toBe('connected');
	const [connection] = world.buildHouseConnections(document);
	const network = world.readMovementNetwork(document);
	const edge = network.edges.find(({ id }) => id === connection.object.id);
	if (!edge) throw new Error('Expected a house approach in the movement graph');
	const [entranceId, laneNodeId] = edge.nodeIds;
	const path = world.movement.network.edges.find(
		(candidate) => candidate.lane && candidate.nodeIds.includes(laneNodeId)
	);
	if (!path) throw new Error('Expected the approach to meet a reserved lane');
	const destination = path.nodeIds.find((id) => id !== laneNodeId);
	if (!destination) throw new Error('Expected the lane to continue beyond the landing');
	expect(edge.points[0]).toEqual(entrance);
	expect(network.readRoute(entranceId, destination)?.edges.map(({ id }) => id)).toEqual([
		edge.id,
		path.id
	]);
	const connected = document.serialize();
	expect(world.placeHouseConnection(document, parcel.id)).toBe('already-connected');
	expect(document.serialize()).toBe(connected);
	const restored = world.restore(connected);
	expect(world.readMovementNetwork(restored).readRoute(entranceId, destination)).toEqual(
		network.readRoute(entranceId, destination)
	);
	expect(world.buildHouseConnections(restored)).toEqual([connection]);

	document.undo();
	expect(document.readPlacement(host)).toEqual(house);
	expect(world.readMovementNetwork(document).readRoute(entranceId, destination)).toBeUndefined();
	const undone = world.restore(document.serialize());
	expect(world.buildHouseConnections(undone)).toEqual([]);
	undone.redo();
	expect(world.buildHouseConnections(undone)).toEqual([connection]);
	expect(undone.serialize()).toBe(connected);

	undone.apply([
		{ kind: 'remove', id: house.id },
		{ kind: 'remove', id: connection.placement.id }
	]);
	expect(world.readMovementNetwork(undone).readNode(entranceId)).toBeUndefined();
	undone.undo();
	expect(undone.readPlacement(host)).toEqual(house);
	expect(world.buildHouseConnections(undone)).toEqual([connection]);
});

test('rejects a Town landing that overlaps a built cell and preserves the saved redo tail', () => {
	const { world, parcels } = example();
	const parcel = parcels.find(({ splitPath }) => splitPath.join('/') === '0/0/0/0');
	if (!parcel) throw new Error('Expected the Town frontage parcel');
	const host = { kind: 'parcel', id: parcel.id } as const;
	const document = world.createDocument();
	const edit = world.place('house/court-neutral', host);
	document.apply([edit]);
	const house = document.readPlacement(host);
	if (!house) throw new Error('Expected a painted house');
	expect(world.resolveHouse(house)?.status).toBe('placed');
	document.apply([{ kind: 'remove', id: house.id }]);
	document.undo();
	const before = document.serialize();
	expect(world.placeHouseConnection(document, parcel.id)).toBe('landing-overlap');
	expect(world.buildHouseConnections(document)).toEqual([]);
	expect(document.serialize()).toBe(before);
	document.redo();
	expect(document.readPlacement(host)).toBeUndefined();
});

test('forwards a parcel subgrid and resolves current storey and part addresses', () => {
	const { town, parcels } = example();
	const { site, layout, columns } = town;
	const world = createSandboxWorld(site, layout, columns, undefined, undefined, {
		key: 'workshop-fixture/1',
		subgridId: 'corner-quad',
		subgridOptions: { refinementRounds: 0 },
		storeyProgram: (_, base) => (datumIndex) =>
			datumIndex <= base
				? { phase: 'retained', use: 'public' }
				: { phase: 'addition', use: 'workshop' }
	});
	const document = world.createDocument();
	for (const { id } of parcels)
		document.apply([
			world.place('house/court-neutral', { kind: 'parcel', id }, { height: 21, complexity: 0 })
		]);
	const placed = document
		.readPlacements()
		.map(world.resolveHouse)
		.find(
			(house) =>
				house?.status === 'placed' &&
				house.house.cells.some(({ program }) => program?.some(({ phase }) => phase === 'addition'))
		);
	if (placed?.status !== 'placed') throw new Error('Expected a placed house with additions');
	expect(placed.space.kind).toBeUndefined();
	expect(placed.space.cells.every(({ id, parent }) => id === parent)).toBe(true);
	const part = readHousePartRefs(placed.house, world.world.id).find(
		({ program, slot }) => program?.use === 'workshop' && slot === 'wall'
	);
	if (!part) throw new Error('Expected a workshop part');
	const storey = readCellStoreys(placed.space, world.world.id).find(
		({ key }) => key === part.storeyRefs[0].key
	);
	if (!storey) throw new Error('Expected its addressed storey');
	expect(world.resolveReference(storey.ref, document)).toMatchObject({
		status: 'resolved',
		value: { datumIndex: storey.datumIndex, program: { phase: 'addition', use: 'workshop' } }
	});
	expect(world.resolveReference(part.ref, document)).toEqual({ status: 'resolved', value: part });
	expect(world.resolveReference(part.ref, world.createDocument())).toEqual({ status: 'missing' });
	expect(
		world.resolveReference(createWorldReference(world.world.id, 'storey', 'invalid'), document)
	).toEqual({ status: 'missing' });
	expect(world.resolveReference({ ...storey.ref, world: 'other-city' }, document)).toEqual({
		status: 'different-world'
	});
	const legacy = createWorldReference(
		world.world.id,
		'storey',
		encodeKey([placed.space.id, storey.cellId, storey.datumIndex])
	);
	expect(world.resolveReference(legacy, document)).toEqual({ status: 'missing' });
	const otherRecipe = createSandboxWorld(site, layout, columns, undefined, undefined, {
		key: 'other-program/1',
		subgridId: 'corner-quad',
		subgridOptions: { refinementRounds: 0 }
	});
	expect(otherRecipe.world.topologyRevision).toBe(world.world.topologyRevision);
	expect(otherRecipe.resolveReference(storey.ref, otherRecipe.createDocument())).toEqual({
		status: 'different-world'
	});
	const stale = createSandboxDocument({ ...world.world, registryRevision: 'old-registry' });
	expect(world.resolveReference(storey.ref, stale)).toEqual({ status: 'missing' });
	const removed = createSandboxDocument(world.world);
	const host = { kind: 'parcel', id: 'removed-parcel' } as const;
	removed.apply([{ kind: 'place', assetId: 'house/court-neutral', host, params: {} }]);
	expect(
		world.resolveReference(
			createWorldReference(world.world.id, 'storey', encodeKey([host.id, 'cell', 'd', 0])),
			removed
		)
	).toEqual({ status: 'missing' });
	const peer = document
		.readPlacements()
		.find(({ host }) => host.kind === 'parcel' && host.id !== placed.parcel.id);
	if (!peer) throw new Error('Expected a same-block peer');
	const target = document.readPlacement({ kind: 'parcel', id: placed.parcel.id });
	if (!target) throw new Error('Expected the target placement');
	const onlyTarget = {
		...document,
		readPlacements: () => [target]
	};
	const invalidPeer = { ...peer, registryRevision: 'old-registry' };
	expect(
		world.resolveReference(part.ref, {
			...onlyTarget,
			readPlacements: () => [target, invalidPeer]
		})
	).toEqual(world.resolveReference(part.ref, onlyTarget));
}, 20_000);

test('builds only arriving records and removes only departing records', () => {
	const document = createSandboxDocument(testWorld);
	const cache = createPlacementCache(document, (placement) => ({ placement }));
	const place = (id: string) =>
		({
			kind: 'place',
			assetId: 'access/walkway',
			host: { kind: 'graph-edge', id },
			params: {}
		}) as const;
	document.apply([place('existing')]);
	const existing = cache.read()[0];
	const changes = document.apply(Array.from({ length: 30 }, (_, i) => place(String(i))));
	expect(cache.readChanges().built).toEqual(changes.map(({ id }) => id));
	expect(cache.read()).toHaveLength(31);
	document.undo();
	expect(cache.readChanges()).toEqual({
		built: [],
		removed: changes.map(({ id }) => id),
		restyled: []
	});
	expect(cache.read()[0]).toBe(existing);
	document.redo();
	expect(cache.read()).toHaveLength(31);
});

test('paints and undoes an Architecture Town stroke through the registry', () => {
	const { world, town, parcels } = example();
	const document = world.createDocument();
	const cache = createPlacementCache(
		document,
		(_, house, adjoining) => {
			if (house?.status !== 'placed') return house;
			return createParcelHouseObject(house, 'full', adjoining);
		},
		world.resolveHouse
	);
	const edits = parcels.map(({ id }) => world.place('house/court-memphis', { kind: 'parcel', id }));
	expect(edits.length).toBeGreaterThan(1);
	document.apply(edits);
	expect(cache.read()).toHaveLength(edits.length);
	const placement = document
		.readPlacements()
		.find((record) => world.resolveHouse(record)?.status === 'placed');
	if (placement?.host.kind !== 'parcel') throw Error('Expected a built Town parcel');
	const site = town.readParcelSite(placement.host.id);
	if (!site) throw new Error('Expected a town parcel');
	const house = createParcelHouse(
		site,
		{ ...placement.params, seed: placement.seed },
		houseStyles.memphis
	);
	if (house.status !== 'placed') throw Error(house.reason);
	const fromBible = createParcelHouseObject(house, 'full');
	expect(world.build(placement)).toEqual(fromBible);
	const resolved = world.resolveHouse(placement);
	expect(resolved).toEqual(house);
	if (resolved?.status !== 'placed') throw new Error('Expected sandbox house');
	const refs = readHousePartRefs(resolved.house, world.world.id);
	const rendered = new Set(fromBible.parts.map(({ id }) => id));
	expect(refs.every(({ partId }) => partId.includes('/datum/') || rendered.has(partId))).toBe(true);
	expect(
		refs.every(
			({ ref, storeyRefs }) =>
				ref.world === world.world.id &&
				storeyRefs.every(({ world: scope }) => scope === world.world.id)
		)
	).toBe(true);
	const garden = cache.read().find((result) => result && 'status' in result);
	expect(garden).toMatchObject({ status: 'unbuildable', reason: 'no-built-cells' });

	document.undo();
	expect(cache.read()).toEqual([]);
	expect(world.restore(document.serialize()).readHistory()).toEqual(document.readHistory());
});

test('builds a walkway from an addressed edge in the town movement graph', () => {
	const { world } = example();
	const edge = world.movement.network.edges.find(({ points }) => points.length > 1);
	if (!edge) throw new Error('Expected a town movement edge');
	const document = world.createDocument();
	const edit = world.place('access/walkway', { kind: 'graph-edge', id: edge.id });
	const capture = (changes: readonly PlacementChange[]) => {
		const { after } = changes[0];
		if (!after) throw new Error('Expected a placement');
		expect(world.build(after).parts.length).toBeGreaterThan(0);
	};
	document.apply([edit], capture);
});

test('rebuilds an occupied party-wall neighbour on paint and undo and reuses an unrelated object', () => {
	const { world, parcels, town } = example();
	const params = { height: 14, width: 28, complexity: 0.6 };
	const document = world.createDocument();
	const edit = (parcelId: string) =>
		world.place('house/court-neutral', { kind: 'parcel', id: parcelId }, params);
	const preview = world.createDocument();
	preview.apply(parcels.map(({ id }) => edit(id)));
	const houses = preview.readPlacements().flatMap((placement) => {
		const house = world.resolveHouse(placement);
		return house?.status === 'placed'
			? [{ placement, house, walls: readParcelHouseWalls(house) }]
			: [];
	});
	const [a, b] =
		houses.flatMap((first) =>
			houses.flatMap((second) =>
				first !== second &&
				readPartyWallExposure(first.house.space, first.house.house, second.walls)
					? [[first, second]]
					: []
			)
		)[0] ?? [];
	if (!a || !b) throw Error('Expected a contacting pair of Town houses');
	const c = houses.find(
		(candidate) =>
			candidate !== a &&
			candidate !== b &&
			!readPartyWallExposure(candidate.house.space, candidate.house.house, b.walls) &&
			!readPartyWallExposure(b.house.space, b.house.house, candidate.walls)
	);
	if (!c) throw Error('Expected an unrelated Town house');
	const block = town.blocks.block;
	expect(a.house.parcel.blockId).toBe(block.id);
	expect(b.house.parcel.blockId).toBe(block.id);
	expect(c.house.parcel.blockId).toBe(block.id);

	let fail = false;
	const cache = createPlacementCache(
		document,
		(placement, house, adjoining: readonly AdjoiningWall[]) => {
			if (fail && placement.id === a.placement.id) throw Error('Failed adjoining build');
			const exposure =
				house?.status === 'placed'
					? readPartyWallExposure(house.space, house.house, adjoining)
					: '';
			return { id: placement.id, exposure };
		},
		world.resolveHouse
	);
	document.apply([edit(a.house.parcel.id), edit(c.house.parcel.id)]);
	const untouched = cache.read().find(({ id }) => id === c.placement.id);
	const before = cache.read();
	fail = true;
	expect(() => document.apply([edit(b.house.parcel.id)])).toThrow('Failed adjoining build');
	expect(cache.read()).toEqual(before);
	expect(document.readHistory().placements).toBe(2);
	fail = false;
	const idB = readPlacementId(world.world, b.placement.host);
	document.apply([edit(b.house.parcel.id)]);
	expect(cache.readChanges()).toEqual({ built: [idB, a.placement.id], removed: [], restyled: [] });
	const contact = cache.read().find(({ id }) => id === a.placement.id)?.exposure;
	expect(contact).not.toBe(before.find(({ id }) => id === a.placement.id)?.exposure);
	document.undo();
	expect(cache.readChanges()).toEqual({ built: [a.placement.id], removed: [idB], restyled: [] });
	expect(cache.read()).toEqual(before);
	expect(cache.read().find(({ id }) => id === c.placement.id)).toBe(untouched);
	document.redo();
	expect(cache.read().find(({ id }) => id === a.placement.id)?.exposure).toBe(contact);
});

test('derives snapshot identity from the resolved city size, terrain and topology', () => {
	const {
		world,
		town: { site, layout, columns }
	} = example();
	// The browser save journey pins these same revisions for the Architecture Town.
	expect(world.world).toMatchObject({
		terrainRevision: '["valley",4,1201,{"sinuosity":1.15,"relief":0,"runoff":1}]',
		topologyRevision: 'd3105d77feae7d2f',
		registryRevision: 'city-assets/4'
	});
	const other = createSandboxWorld(site, readCityGrid(site, 600), columns);
	expect(other.world.id).toBe(world.world.id);
	expect(other.world.topologyRevision).not.toBe(world.world.topologyRevision);
	const saved = world.createDocument().serialize();
	expect(other.restore(saved).world).toEqual(other.world);
	const triangleLayout = readCityGrid(site, 600, 'triangle');
	const triangle = createSandboxWorld(site, triangleLayout, columnMap(site, triangleLayout));
	expect(() => triangle.restore(saved)).toThrow(SandboxDataError);

	const smaller = new Map(columns);
	const [id, column] = Array.from(smaller)[0];
	smaller.set(id, { ...column, levels: column.levels + 1 });
	const changed = createSandboxWorld(site, layout, smaller);
	expect(changed.world.topologyRevision).not.toBe(world.world.topologyRevision);
	expect(changed.restore(saved).world).toEqual(changed.world);
	const slope = createTownHouseStudy({ relief: 0.5 });
	const differentGround = createSandboxWorld(slope.site, slope.layout, slope.columns);
	expect(differentGround.world.terrainRevision).not.toBe(world.world.terrainRevision);
	expect(differentGround.restore(saved).world).toEqual(differentGround.world);
	expect(world.listAssets('ground')).toEqual([]);
	expect(world.listAssets('parcel').length).toBeGreaterThan(0);
	expect(() => world.restore(saved.replace('sandbox/4', 'sandbox/2'))).toThrow(
		UnsupportedSandboxVersionError
	);
	expect(() => world.restore(saved.replace('sandbox/4', 'sandbox/1'))).toThrow(
		'lacks terrain and topology revisions'
	);
}, 20000);

test('rejects transient invalid placements and replacements in the redo tail', () => {
	const { world, parcels } = example();
	const good = world.place('house/court-neutral', { kind: 'parcel', id: parcels[0].id });
	const unavailable = { kind: 'parcel', id: 'outside' } as const;
	const badEdits: SandboxEdit[] = [
		{ ...good, host: unavailable, assetId: 'house/unknown' },
		{ ...good, host: unavailable },
		{ ...good, assetId: 'house/unknown' }
	];
	for (const bad of badEdits) {
		if (bad.kind !== 'place') throw Error('Expected a placement');
		const log = createSandboxDocument(world.world);
		log.apply([bad, { kind: 'remove', id: readPlacementId(world.world, bad.host) }, good]);
		log.undo();
		if (bad.assetId === 'house/unknown') {
			expect(() => world.restore(log.serialize())).toThrow('Unknown asset');
		} else {
			const restored = world.restore(log.serialize());
			restored.redo();
			expect(restored.readOrphans()).toEqual([]);
			expect(restored.readPlacement(good.host)).toBeDefined();
		}
	}
	const log = createSandboxDocument(world.world);
	log.apply([good]);
	const id = readPlacementId(world.world, good.host);
	log.apply([
		{ kind: 'replace', id, params: { nonexistent: 1 } },
		{ kind: 'remove', id }
	]);
	log.undo();
	expect(() => world.restore(log.serialize())).toThrow('Unknown parameter');
});

test('only an active fill profile changes the sandbox world ID', () => {
	const {
		world,
		town: { site, layout, columns }
	} = example();
	const omitted = world.world;
	const disabled = createSandboxWorld(site, layout, columns, undefined, undefined, {
		fillProfile: false
	}).world;
	const enabled = createSandboxWorld(site, layout, columns, undefined, undefined, {
		fillProfile: true
	}).world;
	expect(omitted.id).toBe(
		'["city-plan/1",1201,"organic",60,[0,0],-1.5707963267948966,["valley",1201]]'
	);
	expect(omitted.topologyRevision).toBe('d3105d77feae7d2f');
	expect(disabled).toEqual(omitted);
	expect(enabled.id).not.toBe(omitted.id);
	expect(enabled.topologyRevision).toBe(omitted.topologyRevision);
}, 20_000);

test('stores registry parameters in placed, replaced and imported records', () => {
	const { world, parcels } = example();
	const assetId = 'house/court-neutral';
	const host = { kind: 'parcel', id: parcels[0].id } as const;
	const expected = resolveParams(readAsset(assetId).params, { height: 999999 });
	const document = world.createDocument();
	document.apply([{ kind: 'place', assetId, host, params: { height: 999999 } }]);
	expect(document.readPlacement(host)?.params).toEqual(expected);
	const id = readPlacementId(world.world, host);
	document.apply([{ kind: 'replace', id, params: { height: 3 } }]);
	document.apply([{ kind: 'replace', id, params: { height: 999999 } }]);
	expect(document.readPlacement(host)?.params).toEqual(expected);
	expect(document.serialize()).not.toContain('999999');

	const raw = createSandboxDocument(world.world);
	raw.apply([{ kind: 'place', assetId, host, params: { height: 3 } }]);
	raw.apply([{ kind: 'replace', id, params: { height: 999999 } }]);
	raw.undo();
	const restored = world.restore(raw.serialize());
	expect(restored.readPlacement(host)?.params).toEqual(
		resolveParams(readAsset(assetId).params, { height: 3 })
	);
	restored.redo();
	expect(restored.readPlacement(host)?.params).toEqual(expected);
	expect(restored.serialize()).not.toContain('999999');
});

test('rejects a flat two-point graph edge before recording a stair', () => {
	const { world } = example();
	const edge = world.movement.network.edges.find(
		({ points }) => points.length === 2 && points[0][2] === points[1][2]
	);
	if (!edge) throw Error('Expected a level lane');
	const host = { kind: 'graph-edge', id: edge.id } as const;
	expect(() => world.place('access/stair', host)).toThrow(UnavailableHostError);
	const doc = world.createDocument();
	expect(() => doc.apply([{ kind: 'place', assetId: 'access/stair', host, params: {} }])).toThrow(
		UnavailableHostError
	);
	expect(doc.readPlacements()).toEqual([]);
});

test('rejects foreign plans despite a matching local cell key and rejects mismatched save metadata', () => {
	const {
		town: { site }
	} = example();
	const squareLayout = readCityGrid(site, 2200, 'square');
	const triangleLayout = readCityGrid(site, 2200, 'triangle');
	const squareColumns = columnMap(site, squareLayout);
	const square = createSandboxWorld(site, squareLayout, squareColumns);
	const triangle = createSandboxWorld(site, triangleLayout, columnMap(site, triangleLayout));
	expect(() => createSandboxWorld(site, triangleLayout, squareColumns)).toThrow('different plan');
	const id = squareLayout.plan.cells.find(({ id }) =>
		triangleLayout.plan.cells.some((cell) => cell.id === id)
	)?.id;
	if (!id) throw new Error('Expected an overlapping local address');
	const ref = createWorldReference(square.world.id, 'plan-cell', id);
	expect(square.resolveReference(ref).status).toBe('resolved');
	expect(
		triangle.resolveReference(createWorldReference(triangle.world.id, 'plan-cell', id)).status
	).toBe('resolved');
	expect(triangle.resolveReference(JSON.parse(JSON.stringify(ref)))).toEqual({
		status: 'different-world'
	});
	const saved = square.createDocument().serialize();
	const { planScope, ...legacyIdentity } = square.world;
	expect(square.restore(saved).world.planScope).toBe(planScope);
	expect(planScope).toBe(squareLayout.plan.identity.scope);
	expect(square.restore(createSandboxDocument(legacyIdentity).serialize()).world).toEqual(
		square.world
	);
	expect(() => triangle.restore(saved)).toThrow('different world');
	expect(() =>
		square.restore(
			saved.replace(
				JSON.stringify(square.world.planScope),
				JSON.stringify(triangle.world.planScope)
			)
		)
	).toThrow('different world');
	expect(() =>
		createSandboxWorld(site, { ...squareLayout, plan: triangleLayout.plan }, squareColumns)
	).toThrow('different plan');
}, 20_000);

test('owns each placement cache by document even when worlds and placement IDs coincide', () => {
	const first = createSandboxDocument(testWorld);
	const second = createSandboxDocument(testWorld);
	const a = createPlacementCache(first, ({ seed }) => seed);
	const b = createPlacementCache(second, ({ seed }) => seed);
	const base = {
		kind: 'place',
		assetId: 'access/walkway',
		host: { kind: 'graph-edge', id: 'same' },
		params: {}
	} as const;
	first.apply([{ ...base, seed: 1 }]);
	second.apply([{ ...base, seed: 2 }]);
	expect(first.readPlacements()[0].id).toBe(second.readPlacements()[0].id);
	first.undo();
	expect(a.read()).toEqual([]);
	expect(b.read()).toEqual([2]);
	expect(() => createPlacementCache(second, ({ seed }) => seed)).toThrow(
		'already owns a projection'
	);
	expect(b.read()).toEqual([2]);
});

test('keeps parcel host resolution tied to its original column inputs', () => {
	const { town, parcels } = example();
	const columns = new Map(town.columns);
	const [id, source] = [...columns][0];
	const [x, y, z] = source.corners[0].position;
	const position: [number, number, number] = [x, y, z];
	const corner = { ...source.corners[0], position };
	const column = { ...source, corners: [corner, ...source.corners.slice(1)] };
	columns.set(id, column);
	const world = createSandboxWorld(town.site, town.layout, columns);
	const host = { kind: 'parcel', id: parcels[0].id } as const;
	const resolved = world.resolveHost(host);
	if (resolved.kind !== 'parcel' || !('site' in resolved))
		throw new Error('Expected a parcel site');
	const expected = structuredClone(column);

	column.levels++;
	corner.id = 'caller-edited-corner';
	position[2] += 7;
	expect(resolved.site.columns.get(id)).toEqual(expected);
	columns.clear();
	const after = world.resolveHost(host);
	if (after.kind !== 'parcel' || !('site' in after)) throw new Error('Expected a parcel site');
	expect(after.site.columns.get(id)).toEqual(expected);
});

test('preserves topology identity when column geometry and map insertion order change', () => {
	const { world, town } = example();
	const columns = new Map(
		[...town.columns].reverse().map(([id, column]) => [id, { ...column, groundAtHub: 123 }])
	);
	const moved = createSandboxWorld(town.site, town.layout, columns);
	expect(moved.world.topologyRevision).toBe(world.world.topologyRevision);
});

test('passes adjoining walls to the builder in code-unit placement order', () => {
	const { world, parcels } = example();
	const source = world.createDocument();
	source.apply(parcels.map(({ id }) => world.place('house/court-neutral', { kind: 'parcel', id })));
	const houses = source.readPlacements().flatMap((placement) => {
		const house = world.resolveHouse(placement);
		return house?.status === 'placed' && readParcelHouseWalls(house).length ? [house] : [];
	});
	const [upper, lower, observer] = houses;
	if (!observer) throw new Error('Expected three houses with adjoining-wall candidates');

	const document = createSandboxDocument(testWorld);
	const fixtures = new Map([
		['Z', upper],
		['a', lower],
		['observer', observer]
	]);
	const cache = createPlacementCache(
		document,
		(placement, _house, walls) => ({ key: placement.hostReference.key, walls }),
		({ hostReference }) => fixtures.get(hostReference.key)
	);
	document.apply(
		[...fixtures.keys()].map((id) => ({
			kind: 'place',
			assetId: 'house/court-neutral',
			host: { kind: 'parcel', id },
			params: {}
		}))
	);
	expect(cache.read().find(({ key }) => key === 'observer')?.walls).toEqual([
		...readParcelHouseWalls(upper),
		...readParcelHouseWalls(lower)
	]);
});

test('persists mixed house and grove placement geometry through erasure and sandbox/4 replay', () => {
	const { world, parcels } = example();
	const document = world.createDocument();
	const host = (id: string) => ({ kind: 'parcel', id }) as const;
	const houses = parcels.map(({ id }) => world.place('house/court-neutral', host(id)));
	for (const edit of houses) {
		document.apply([edit]);
		const placed = document.readPlacement(edit.host);
		if (placed && world.resolveHouse(placed)?.status === 'placed') break;
		document.undo();
	}
	const house = document.readPlacements()[0];
	if (house?.host.kind !== 'parcel') throw new Error('Expected a built house');
	const oldSave = document.serialize().replace('"city-assets/4"', '"city-assets/2"');
	const upgraded = world.restore(oldSave);
	expect(upgraded.world.registryRevision).toBe('city-assets/4');
	expect(upgraded.readPlacements().map(world.build)).toEqual([world.build(house)]);
	const houseParcel = house.host.id;
	const garden = parcels.find(({ id }) => id !== houseParcel);
	if (!garden) throw new Error('Expected a second parcel');
	const groveHost = host(garden.id);
	document.apply([world.place('park/grove', groveHost, { density: 5, height: 8 })]);
	const both = document.readPlacements().map(world.build);
	expect(both.map(({ id }) => id)).toContain('park/grove');
	document.apply([{ kind: 'remove', id: readPlacementId(world.world, groveHost) }]);
	expect(document.readPlacement(groveHost)).toBeUndefined();
	document.undo();
	expect(document.readPlacements().map(world.build)).toEqual(both);

	const saved = document.serialize();
	expect(JSON.parse(saved).format).toBe('sandbox/4');
	const restored = world.restore(saved);
	expect(restored.serialize()).toBe(saved);
	expect(restored.readPlacements().map(world.build)).toEqual(both);
	expect(restored.world.topologyRevision).toBe('d3105d77feae7d2f');
	restored.redo();
	expect(restored.readPlacements()).toEqual([house]);
	restored.undo();
	expect(restored.readPlacements().map(world.build)).toEqual(both);
});

// Captured by the sandbox serializer at 1a8229d4f07419765908ef7cb485fd24582e8b55.
// Both placements are active, with the grove removal still in the redo log.
const preSculptureSave = await Bun.file(
	new URL('./sandbox-3.fixture.json', import.meta.url)
).text();

test('restores the pre-sculpture sandbox/3 log with identical placement geometry and history', () => {
	const { world } = example();
	const { document } = readDispatchedSandbox(preSculptureSave, ({ revision }) => {
		expect(revision).toBe('city-plan/1');
		return world;
	});
	const saved = JSON.parse(preSculptureSave);
	expect(document.world.registryRevision).toBe('city-assets/4');
	expect(document.readOrphans()).toEqual([]);
	expect(JSON.parse(document.serialize())).toEqual({
		...saved,
		format: 'sandbox/4',
		world: {
			...saved.world,
			registryRevision: 'city-assets/4',
			topologyRevision: 'd3105d77feae7d2f'
		}
	});

	const placements = document.readPlacements();
	const capturedPlacements = restoreSandboxDocument(preSculptureSave).readPlacements();
	expect(placements).toEqual(
		capturedPlacements.map((placement) => ({ ...placement, registryRevision: 'city-assets/4' }))
	);
	const geometryHashes = () =>
		document
			.readPlacements()
			.map(world.build)
			.map((object) => createHash('sha256').update(JSON.stringify(object)).digest('hex'));
	// Full object hashes from the same pre-expansion capture.
	const geometry = [
		'a7bee1760cb582477654627c84bfc7709f6eb0d7468520eb4a870c6ad909f8a4',
		'717ed5adfc0705c4bc212dd1e12d24ab3f7f28e7f0201ba996390698dd08d18c'
	];
	expect(geometryHashes()).toEqual(geometry);
	expect(document.readHistory()).toEqual({ placements: 2, strokes: 3, position: 2 });

	// Read the captured save against a snapshot where the second parcel is unavailable.
	const missing = placements[1];
	const reduced = restoreSandboxDocument(
		preSculptureSave,
		{ ...document.world, topologyRevision: 'without-second-parcel' },
		(_asset, host, params) => {
			if (host.kind === 'parcel' && host.id === missing.hostReference.key)
				throw new UnavailableHostError('Parcel disappeared');
			return params;
		},
		['city-assets/3']
	);
	expect(reduced.readHistory()).toEqual({ placements: 1, strokes: 3, position: 2 });
	expect(reduced.readOrphans()).toEqual([missing]);
	reduced.redo();
	expect(reduced.readOrphans()).toEqual([]);
	reduced.undo();
	expect(reduced.readOrphans()).toEqual([missing]);
	const resurrected = world.restore(reduced.serialize());
	expect(resurrected.readPlacements()).toEqual(placements);
	resurrected.redo();
	expect(resurrected.readPlacements()).toEqual(placements.slice(0, 1));

	document.redo();
	expect(document.readPlacements()).toEqual(placements.slice(0, 1));
	expect(geometryHashes()).toEqual(geometry.slice(0, 1));
	expect(document.readHistory()).toEqual({ placements: 1, strokes: 3, position: 3 });
	document.undo();
	expect(document.readPlacements()).toEqual(placements);
	expect(geometryHashes()).toEqual(geometry);
	document.undo();
	document.undo();
	expect(document.readPlacements()).toEqual([]);
	document.redo();
	document.redo();
	expect(document.readPlacements()).toEqual(placements);
	expect(geometryHashes()).toEqual(geometry);
	expect(document.readHistory()).toEqual({ placements: 2, strokes: 3, position: 2 });
});

test('keeps the parcel brush list unchanged when the sculpture family is installed', () => {
	const { world } = example();
	expect(world.listAssets('parcel').map(({ id }) => id)).toEqual([
		'house/court-neutral',
		'house/court-memphis',
		'house/court-archigram',
		'house/court-organic',
		'park/grove'
	]);
});

test('dispatches historical Voronoi before construction and restores the redo-only ground edge', () => {
	const site = createCitySite();
	const layout = readCityGrid(site, 600, 'voronoi');
	const columns = columnMap(site, layout);
	const historical = createSandboxWorld(site, layout, columns);
	const document = historical.createDocument();
	const edge = historical.movement.network.edges.find(({ kind }) => kind === 'lane');
	if (!edge) throw Error('Expected a historical ground lane');
	document.apply([historical.place('access/walkway', { kind: 'graph-edge', id: edge.id })]);
	document.undo();
	const saved = document.serialize();
	const reopened = readDispatchedSandbox(saved, ({ revision, variant, seed }) => {
		expect(revision).toBe('city-plan/2');
		expect([variant, seed]).toEqual(['voronoi', layout.seed]);
		return createSandboxWorld(site, layout, columns);
	});
	expect(reopened.document.serialize()).toBe(saved);
	reopened.document.redo();
	document.redo();
	expect(reopened.document.readPlacements().map(historical.build)).toEqual(
		document.readPlacements().map(historical.build)
	);

	let builds = 0;
	const construct = () => {
		builds++;
		return historical;
	};
	expect(() =>
		readDispatchedSandbox(saved.replace('city-plan/2', 'city-plan/99'), construct)
	).toThrow('Unsupported city plan revision');
	expect(builds).toBe(0);
	const wrongScope = JSON.parse(saved);
	wrongScope.world.planScope = 'different';
	expect(() => readDispatchedSandbox(JSON.stringify(wrongScope), construct)).toThrow(
		'different world snapshot'
	);
	expect(document.readPlacements()).toHaveLength(1);
}, 15_000);

test('the sandbox upgrades unprogrammed saves for its own plan and keeps the edit log', () => {
	const {
		world,
		town: { site, layout, columns }
	} = example();
	const programmed = createSandboxWorld(
		site,
		layout,
		columns,
		undefined,
		undefined,
		townHouseRecipe(site.recipe)
	);
	const options = { allowUnprogrammedHouses: true };
	expect(programmed.world.id).not.toBe(world.world.id);
	expect(() => programmed.restore(preSculptureSave)).toThrow('different world');
	const upgraded = programmed.restore(preSculptureSave, options);
	expect(upgraded.readOrphans()).toEqual([]);
	expect(upgraded.readHistory()).toEqual({ placements: 2, position: 2, strokes: 3 });
	upgraded.redo();
	expect(upgraded.readHistory().placements).toBe(1);
	upgraded.undo();
	expect(upgraded.readHistory().placements).toBe(2);

	const earlier = world.restore(preSculptureSave);
	const house = earlier.readPlacements().find(({ assetId }) => assetId === 'house/court-neutral');
	if (house?.host.kind !== 'parcel') throw new Error('Expected the saved house on a parcel');
	const key = encodeKey(['house/' + house.host.id, 'roof']);
	earlier.apply([
		{
			kind: 'replace',
			id: house.id,
			params: house.params,
			seed: house.seed + 1,
			finishOverrides: [
				{ ref: createWorldReference(world.world.id, 'house-part', key), family: 'cork' }
			]
		}
	]);
	const restored = programmed.restore(earlier.serialize(), options);
	expect(restored.readPlacement(house.host)).toMatchObject({
		id: readPlacementId(programmed.world, house.host),
		params: house.params,
		seed: house.seed + 1,
		finishOverrides: [
			{ ref: createWorldReference(programmed.world.id, 'house-part', key), family: 'cork' }
		]
	});
	expect(programmed.restore(restored.serialize()).serialize()).toBe(restored.serialize());

	const differentPlan = createSandboxWorld(site, readCityGrid(site, 600, 'triangle'), new Map());
	expect(() => differentPlan.restore(preSculptureSave, options)).toThrow('different world');
}, 20_000);

test('replays a dimensioned city with its certified footprint and reachable door-to-lane route', () => {
	const seed = 3;
	const site = createCitySite(() => ({ height: 0, waterKind: null, waterClearance: Infinity }));
	const layout = readCityGrid(site, 600, 'square', seed);
	const columns = new Map(
		readCityColumns(layout.grid, readCityDistricts(site, layout, seed)).map((column) => [
			column.planCellId,
			column
		])
	);
	function construct() {
		const result = createDimensionedSandboxWorld(site, layout, columns, {
			terrainRevision: 'flat/1'
		});
		if (result.status !== 'ready') throw Error('Expected the fixed flat plan to qualify');
		expect(result.coverage.retained.count).toBe(96);
		return result.snapshot;
	}
	const world = construct();
	const parcel = world.holdings.parcels[0];
	if (!parcel?.dimensioned) throw Error('Expected a dimensioned parcel');
	const host = { kind: 'parcel', id: parcel.id } as const;
	const document = world.createDocument();
	document.apply([world.place('house/court-neutral', host, { height: 4, width: 9 })]);
	const placement = document.readPlacement(host);
	if (!placement) throw Error('Expected the placed house');
	const occupied = world.resolveHouse(placement);
	expect(occupied?.status).toBe('placed');
	expect(world.placeHouseConnection(document, parcel.id)).toBe('connected');
	const network = world.readMovementNetwork(document);
	const entrance = network.readNode('house-entrance/' + parcel.id);
	const tap = network.readNode(parcel.dimensioned.frontage.approach.tapId);
	if (!entrance || !tap) throw Error('Expected the planned entrance and lane tap');
	expect(entrance.position.slice(0, 2)).toEqual([...parcel.dimensioned.frontage.approach.door]);
	expect(network.readRoute(entrance.id, tap.id)?.edges).toHaveLength(2);
	document.undo();
	const save = document.serialize();
	expect(readSandboxPlanSave(save)).toMatchObject({
		revision: 'city-plan/3',
		seed,
		variant: 'square',
		dimensioned: { sizeM: 600 }
	});
	const reopened = readDispatchedSandbox(save, construct);
	expect(reopened.document.serialize()).toBe(save);
	reopened.document.redo();
	expect(
		reopened.snapshot.readMovementNetwork(reopened.document).readRoute(entrance.id, tap.id)
	).toEqual(network.readRoute(entrance.id, tap.id));
	const tampered = JSON.parse(save);
	tampered.world.topologyRevision = 'wrong-topology';
	expect(() => world.restore(JSON.stringify(tampered))).toThrow('different world snapshot');
	expect(document.serialize()).toBe(save);
}, 30_000);
