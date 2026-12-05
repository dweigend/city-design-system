import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import { readBayCells } from '../../domain/address-space';
import { bodyPlacementDefaults, readPortRef, type Occupancy } from '../../domain/module-body';
import { runGravity, type GravityResult } from '../../domain/structure';
import { addressSpace, plan, verticalMassingExample } from './example';
import {
	addressSpaceOp,
	createBodyPlacementDoc,
	coreDockOp,
	heightBandsOp,
	readArchitectureGraph,
	type BearResult,
	type CoreDockPort
} from './index';

test('adjacent height bands keep stable body and bay IDs and route gravity through the plinth (FORM-8, FORM-12)', () => {
	const { site, doc, options, evaluation, heightBands } = verticalMassingExample('height-bands');
	if (!evaluation.ok) throw new Error(evaluation.message);
	const occupancy = evaluation.value.outputs.occupancy as Occupancy;
	const ownersByLevel = new Map(
		site.space.cells
			.filter(({ id }) => occupancy.has(id))
			.map(({ id, level }) => [level, occupancy.get(id)])
	);
	expect([...ownersByLevel].sort(([a], [b]) => a - b)).toEqual([
		[0, 'plinth'],
		[1, 'middle'],
		[2, 'middle'],
		[3, 'crown'],
		[4, 'crown']
	]);
	const gravity = evaluation.value.outputs.gravity as GravityResult;
	expect(gravity.unsupported).toEqual([]);
	expect(gravity.reactions).toEqual([{ joint: 'ground/plinth', forceKN: gravity.appliedKN }]);
	const repeated = readArchitectureGraph(doc, options);
	expect(repeated.ok && repeated.value.outputs.occupancy).toStrictEqual(occupancy);
	const [plinth, middle, crown] = heightBands.bands;
	const shifted = heightBandsOp.run(
		{ site, occupancy: new Map() },
		{
			bands: [plinth, { ...middle, storeys: 1 }, { ...crown, storeys: 3 }]
		}
	);
	if (!shifted.ok) throw new Error(shifted.message);
	const [shared] = readBayCells(site.space, `${crown.columns[0]}/level/3`);
	expect(shifted.value.get(shared.id)).toBe(occupancy.get(shared.id));
	const source = new Map([...occupancy].map(([id]) => [id, 'source']));
	expect(
		heightBandsOp.run({ site, occupancy: source }, { ...heightBands, source: 'source' })
	).toEqual({ ok: true, value: new Map(occupancy) });
	expect(new Set(source.values())).toEqual(new Set(['source']));
});

test('rejects invalid counts, occupied masks, disconnected masks and unsupported bands', () => {
	const { site, heightBands } = verticalMassingExample('height-bands');
	const [plinth, middle] = heightBands.bands;
	const input = { site, occupancy: new Map() };
	const above = middle.columns[1];
	const outer = site.columns.at(0)?.planCellId as string;
	for (const bands of [
		[],
		[plinth, { ...middle, id: plinth.id }],
		[plinth, { ...middle, storeys: 10 }],
		[plinth, { ...middle, columns: [above] }],
		[{ ...plinth, columns: [plinth.columns[0], outer] }],
		[{ ...plinth, levelMasks: { 1: plinth.columns } }]
	])
		expect(heightBandsOp.run(input, { bands })).toMatchObject({ ok: false, code: 'invalid-bands' });
	const [cell] = readBayCells(site.space, `${plinth.columns[0]}/level/0`);
	expect(
		heightBandsOp.run({ site, occupancy: new Map([[cell.id, 'existing']]) }, heightBands)
	).toMatchObject({ ok: false, code: 'invalid-bands' });
});

test('a band joining two separate parcels requires shared building rights (FORM-12)', () => {
	const { heightBands } = verticalMassingExample('height-bands');
	const [plinth] = heightBands.bands;
	const addressed = addressSpaceOp.run(plan, addressSpace);
	if (!addressed.ok) throw new Error(addressed.message);
	const site = addressed.value;
	const occupancy = new Map<string, string>();
	const params = { bands: [plinth] };
	expect(heightBandsOp.run({ site, occupancy }, params)).toMatchObject({
		ok: false,
		code: 'invalid-bands',
		message: 'Missing building rights in band plinth'
	});
	const parcels = plinth.columns.flatMap((id) => site.parcelsByPlanCell.get(id) ?? []);
	const shared = { ...site, rights: [parcels] };
	expect(heightBandsOp.run({ site: shared, occupancy }, params).ok).toBe(true);
});

test('height/direction sockets hold stable PortRefs and two explicit gravity transfers (FORM-5, FORM-8)', () => {
	const { doc, options, evaluation, coreDock } = verticalMassingExample('core-dock');
	if (!evaluation.ok) throw new Error(evaluation.message);
	const { outputs, nodes } = evaluation.value;
	const ports = outputs.corePorts as readonly CoreDockPort[];
	expect(ports).toHaveLength(coreDock.storeys * 4);
	expect(new Set(ports.map(({ level, direction }) => `${level}/${direction}`)).size).toBe(
		ports.length
	);
	const bearing = nodes.bear as BearResult;
	const { graph, loads, transfers } = bearing;
	expect(transfers?.map(({ loadJoint, supportJoint }) => [loadJoint, supportJoint])).toEqual([
		['body/slab', 'dock-seat/slab'],
		['body/box', 'dock-seat/box']
	]);
	const gravity = runGravity(graph, loads, transfers);
	expect(gravity).toStrictEqual(outputs.gravity as GravityResult);
	expect(gravity.unsupported).toEqual([]);
	expect(gravity.rejectedTransfers).toEqual([]);
	expect(gravity.momentDemands?.map(({ forceKN }) => forceKN)).toEqual(
		transfers?.map(
			({ loadJoint }) =>
				required(
					loads.find(({ joint }) => joint === loadJoint),
					'dock load'
				).forceKN
		)
	);
	expect(gravity.reactions).toEqual([{ joint: 'ground/core', forceKN: gravity.appliedKN }]);
	const denied = transfers?.map((transfer) => ({ ...transfer, memberIds: ['missing'] }));
	expect(runGravity(graph, loads).unsupported).toEqual(
		expect.arrayContaining(['body/slab', 'body/box'])
	);
	expect(runGravity(graph, loads, denied).unsupported).toEqual(
		expect.arrayContaining(['body/slab', 'body/box'])
	);
	const repeated = readArchitectureGraph(doc, options);
	expect(
		repeated.ok &&
			(repeated.value.outputs.corePorts as readonly CoreDockPort[]).map(({ port }) =>
				readPortRef(port)
			)
	).toEqual(ports.map(({ port }) => readPortRef(port)));
});

test('core docking rejects ground-level attachments, port reuse, overlaps and masks missing the port', () => {
	const { site, coreDock } = verticalMassingExample('core-dock');
	const [slab, box] = coreDock.docks;
	for (const docks of [
		[{ ...slab, level: 0 }],
		[{ ...slab, level: coreDock.storeys }],
		[slab, { ...slab, id: 'other' }],
		[{ ...slab, columns: box.columns }],
		[slab, { ...slab, id: 'overlap', level: 2, storeys: 2 }, { ...slab, id: 'intersect', level: 3 }]
	])
		expect(coreDockOp.run({ site, occupancy: new Map() }, { ...coreDock, docks })).toMatchObject({
			ok: false,
			code: 'invalid-dock'
		});
});

test('a dock cannot transfer gravity across a gap between final sockets', () => {
	const { doc, options } = verticalMassingExample('core-dock');
	const moved = createBodyPlacementDoc(
		doc,
		[{ ...bodyPlacementDefaults, body: 'slab', frame: 'detached' }],
		[{ frame: 'detached', parent: 'world', pivotM: [0, 0, 0], offsetM: [20, 0, 0], yawRad: 0 }]
	);
	expect(readArchitectureGraph(moved, options)).toMatchObject({
		ok: false,
		code: 'invalid-dock-bearing',
		message: expect.stringContaining('slab')
	});
});
