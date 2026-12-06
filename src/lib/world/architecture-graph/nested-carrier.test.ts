import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import { readBayCells, readNeighbors } from '../../domain/address-space';
import { moduleOccupancy, readModuleBodies } from '../../domain/module-body';
import { TerrainGrid } from '../../domain/terrain-grid';
import { readUnsupportedModules } from '../architecture-structure';
import { addressSpaceOp, architectureGraph } from './index';

test('nested carrier rights, a collar and a gangway feed frame and stack gravity', () => {
	const grid = TerrainGrid.create({
		variant: 'square',
		seed: 1201,
		site: { origin: [0, 0], bearing: 0, length: 60, width: 48 },
		parameters: { cellSize: 12 },
		heightAt: () => 0
	});
	const first = grid.cells[0];
	const second = required(
		first.neighbors.find((id) => id !== null),
		'adjacent parcel'
	);
	const parcelIds = [first.id, second];
	const plan = {
		kind: 'nested',
		grid,
		variant: 'corner-quad',
		levels: 3,
		parcelIds,
		options: { refinementRounds: 0 }
	} as const;
	const sizing = { lattice: 'braced', sizing: { datumZ: 0, levelHeightM: 3 } } as const;
	const common = addressSpaceOp.run({ ...plan, sharedRights: [parcelIds] }, sizing);
	const separate = addressSpaceOp.run(plan, sizing);
	if (!common.ok || !separate.ok) throw new Error('Expected addressed nested sites');
	const site = { ...common.value, rights: required(common.value.rights, 'shared rights') };
	const restricted = {
		...separate.value,
		rights: required(separate.value.rights, 'separate rights')
	};
	const { space } = site;
	const seamCell = required(
		space.cells.find(
			({ id, level, parcels }) =>
				level === 0 &&
				parcels[0] === first.id &&
				readNeighbors(space, id).some((next) => {
					const cell = space.cell(next);
					return cell?.level === 0 && cell.parcels[0] === second;
				})
		),
		'first seam bay'
	);
	const across = required(
		readNeighbors(space, seamCell.id)
			.map((id) => space.cell(id))
			.find((cell) => cell?.level === 0 && cell.parcels[0] === second),
		'second seam bay'
	);
	const at = (plan: string, level: number) =>
		required(readBayCells(space, `${plan}/level/${level}`)[0], 'box bay');
	const a = at(seamCell.planCells[0], 1);
	const b = at(across.planCells[0], 1);
	const farSide = required(
		readNeighbors(space, a.id)
			.map((id) => space.cell(id))
			.find((cell) => cell?.level === 1 && cell.parcels[0] === first.id),
		'floating bay'
	);
	const start = moduleOccupancy.addCell(site, new Map(), a.id, 1);
	for (const [fixture, joins] of [
		[site, true],
		[restricted, false]
	] as const) {
		const next = moduleOccupancy.addCell(
			fixture,
			start.occupancy,
			b.id,
			start.counter,
			start.module
		);
		expect(next.module === start.module).toBe(joins);
	}

	const occupancy = new Map([
		[seamCell.id, 'm1'],
		[across.id, 'm2'],
		[a.id, 'm3'],
		[b.id, 'm3'],
		[farSide.id, 'm4']
	]);
	const bodies = readModuleBodies(site, occupancy);
	const span = required(
		bodies.find(({ id }) => id === 'm3'),
		'shared body'
	);
	expect(new Set(span.cells.flatMap((id) => space.cell(id)?.parcels ?? []))).toEqual(
		new Set(parcelIds)
	);
	const connectionSite = { site, occupancy, bodies };
	const connect = required(architectureGraph.get('connect'), 'connect operation');
	const bear = required(architectureGraph.get('bear'), 'bear operation');
	const gravity = required(architectureGraph.get('gravity'), 'gravity operation');
	const suggested = connect.run({ site: connectionSite, placed: [] }, { suggestions: true });
	if (!suggested.ok) throw new Error(suggested.message);
	const collar = required(
		suggested.value.connections.find(
			({ fit, spec }) => spec.kind === 'collar' && fit.role === 'load'
		),
		'vertical collar'
	);
	const placed = connect.run(
		{ site: connectionSite, placed: [], ends: collar.spec.ends },
		{ suggestions: false }
	);
	if (!placed.ok) throw new Error(placed.message);
	expect(placed.value.placement?.kind).toBe('collar');
	for (const system of ['frame', 'stack']) {
		const bearing = bear.run(
			{ site: connectionSite, connections: placed.value.connections },
			{ system }
		);
		if (!bearing.ok) throw new Error(bearing.message);
		const bearings = bearing.value;
		const routed = gravity.run(bearings).value;
		expect(routed.appliedKN).toBeGreaterThan(0);
		expect([...readUnsupportedModules(bearings.layout, occupancy, routed)]).toEqual(
			system === 'frame' ? [] : ['m4']
		);
	}

	const acrossGround = space.cells.filter(
		({ level, parcels }) => level === 0 && parcels[0] === second
	);
	const gangways = acrossGround.flatMap(({ id }) => {
		const occupancy = new Map([
			[seamCell.id, 'm1'],
			[id, 'm2']
		]);
		const fixture = { site, occupancy, bodies: readModuleBodies(site, occupancy) };
		const layout = connect.run({ site: fixture, placed: [] }, { suggestions: true });
		if (!layout.ok) throw new Error(layout.message);
		return layout.value.connections.flatMap(({ spec }) =>
			spec.kind === 'gangway'
				? [
						connect.run({ site: fixture, placed: [], ends: spec.ends }, { suggestions: false })
							.value
					]
				: []
		);
	});
	expect(gangways).toContainEqual(
		expect.objectContaining({
			placement: expect.objectContaining({ kind: 'gangway', source: 'placed' }),
			connections: [{ spec: expect.anything(), fit: expect.objectContaining({ role: 'passage' }) }]
		})
	);
});
