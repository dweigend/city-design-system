import { expect, test } from 'bun:test';
import { readPortRef } from '../../domain/module-body';
import type { GravityResult } from '../../domain/structure';
import {
	addressSpaceOp,
	bearOp,
	createArchitecturePipelineDoc,
	createOccupiedSite,
	readArchitectureGraph,
	subsurfaceSiteOp,
	type BearResult
} from './index';
import { addressSpace, plan, verticalMassingExample } from './example';

test('U09 a separately occupied sunken bar carries the upper load into its footing', () => {
	const params = { ...addressSpace, basement: true };
	const addressed = addressSpaceOp.run(plan, params);
	if (!addressed.ok) throw new Error(addressed.message);
	const ground = addressed.value.space.cells.find(({ level }) => level === 0);
	const cellar = ground?.faces
		.map(({ across }) => across && addressed.value.space.cell(across))
		.find((cell) => cell && cell.depth === 1);
	if (!ground || !cellar) throw new Error('Expected connected surface and basement cells');
	const pipeline = createArchitecturePipelineDoc({
		addressSpace: params,
		system: 'stack',
		suggestions: true
	});
	const doc = {
		...pipeline,
		inputs: [
			...(pipeline.inputs ?? []),
			{ id: 'sunken', kind: 'occupancy', to: { node: 'occupied-site', port: 'belowGrade' } }
		]
	};
	const inputs = {
		plan: { revision: 'plan', value: plan },
		occupancy: { revision: 'upper', value: new Map([[ground.id, 'upper']]) },
		sunken: { revision: 'sunken', value: new Map([[cellar.id, 'sunken']]) },
		placed: { revision: 'empty', value: [] }
	};
	const result = readArchitectureGraph(doc, { inputs, seed: 35 });
	if (!result.ok) throw new Error(result.message);
	const gravity = result.value.outputs.gravity as GravityResult;
	expect(gravity.unsupported).toEqual([]);
	expect(gravity.reactions).toEqual([{ joint: 'ground/sunken', forceKN: gravity.appliedKN }]);
	const bearing = result.value.nodes.bear as BearResult;
	const { value } = subsurfaceSiteOp.run(
		{ foundations: bearing.foundations },
		{
			version: 'subsurface/1',
			address: 'bearing-sun',
			terrain: { mode: 'flat', origin: [0, 0], datumZ: 0 },
			loadsByFooting: Object.fromEntries(
				bearing.foundations.map(({ id }) => [id, gravity.appliedKN])
			)
		}
	);
	expect(bearing.foundations).toHaveLength(1);
	expect(value.site.footings[0]).toMatchObject({ kind: 'shallow', bearingStratum: 'clay-silt' });
	expect(value.site.footings[0].bounds.max[2]).toBe(-3);
});

test('U15 a station docks below datum through the tower’s real circulation and bearing ports', () => {
	const { doc, options, coreDock } = verticalMassingExample('core-dock');
	const station = { ...coreDock.docks[0], id: 'station', level: -1 };
	const extended = {
		...doc,
		nodes: doc.nodes.map((node) => {
			if (node.id === 'address-space')
				return { ...node, params: { ...addressSpace, basement: true } };
			if (node.id === 'core-dock') return { ...node, params: { ...coreDock, docks: [station] } };
			if (node.id === 'connect') return { ...node, params: { suggestions: true } };
			return node;
		})
	};
	const result = readArchitectureGraph(extended, options);
	if (!result.ok) throw new Error(`${result.nodeId}: ${result.message}`);
	const contacts = (result.value.nodes.bear as BearResult).dockContacts;
	expect(contacts).toHaveLength(1);
	const [dock] = contacts ?? [];
	expect(dock.contact[2]).toBeLessThan(0);
	expect(dock.core.owner).toBe('core');
	expect(dock.port.owner).toBe('station');
	expect(result.value.outputs.connections).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				spec: expect.objectContaining({
					ends: expect.arrayContaining([readPortRef(dock.core), readPortRef(dock.port)])
				}),
				fit: expect.objectContaining({ role: 'passage' })
			})
		])
	);
	expect(result.value.outputs.gravity).toMatchObject({ status: 'routed', unsupported: [] });
});

test('U08 a graph riser uses the actual roof infrastructure socket before entering a main', () => {
	const addressed = addressSpaceOp.run(plan, addressSpace);
	if (!addressed.ok) throw new Error(addressed.message);
	const elevated = addressed.value.space.cells.find(({ level }) => level === 1);
	if (!elevated) throw new Error('Expected frame cell');
	const occupancy = new Map([[elevated.id, 'roof']]);
	const sample = createOccupiedSite({ site: addressed.value, occupancy }).structureSite;
	const roof = sample.bodies[0].ports.find(({ role }) => role.facing === 'roof');
	if (!roof) throw new Error('Expected a roof port');
	const site = {
		...addressed.value,
		passport: {
			version: 'module-passports/1',
			bodies: {
				roof: {
					infrastructure: {
						ports: [{ id: 'rain', socket: roof.socket, service: 'water', direction: 'out' }]
					}
				}
			}
		}
	} as const;
	const structure = createOccupiedSite({ site, occupancy }).structureSite;
	const bearing = bearOp.run({ site: structure, connections: [] }, { system: 'frame' });
	if (!bearing.ok) throw new Error(bearing.message);
	const [x, y] = roof.frame.origin;
	const survey = (offset: number) =>
		subsurfaceSiteOp.run(
			{ structure, foundations: bearing.value.foundations },
			{
				version: 'subsurface/1',
				address: 'roof-rain',
				terrain: { mode: 'flat', origin: [0, 0], datumZ: 0 },
				utilities: [
					{
						kind: 'riser',
						address: 'line',
						service: 'water',
						radiusM: 0.08,
						start: { module: 'roof', inlet: 'rain' },
						end: [x + offset, y, -2.35],
						mainEnd: [x + offset + 8, y, -2.35]
					}
				]
			}
		);
	expect(() => survey(5)).toThrow(/vertically aligned/);
	const { value } = survey(0);
	expect(value.site.utilities[0].route).toEqual([
		roof.frame.origin,
		[x, y, -2.35],
		[x + 8, y, -2.35]
	]);
});
