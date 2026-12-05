import { expect, test } from 'bun:test';
import { bounds } from '../../core/geometry';
import { required } from '../../core/invariant';
import { readCellVolume, readClusters, readNeighbors } from '../../domain/address-space';
import { latticeVariants, latticeVolumes } from '../../domain/city-volume';
import {
	buildSinkInsertion,
	clipBodyLanding,
	readGrowthCells,
	readPorts,
	readPortRef,
	worldBodyFrame
} from '../../domain/module-body';
import { TerrainGrid } from '../../domain/terrain-grid';
import { architectureConnections } from '../architecture-connections';
import { latticeChoices, type PlanInput } from '../architecture-site';
import { readLoadPath } from '../architecture-structure';
import {
	addressSpaceOp,
	createArchitecturePipelineDoc,
	createOccupiedSite,
	readArchitectureGraph,
	type AddressSpaceParameters
} from './index';

const variants = [
	'freudenthal',
	'octet',
	'bcc',
	'fcc',
	'voronoi-3d',
	'octree',
	'hex-prism'
] as const;

const levelHeightM = 3;
const span = 6;
const levels = 2;
const sizing = { datumZ: 0, levelHeightM };
const plan: PlanInput = {
	kind: 'carrier',
	grid: TerrainGrid.create({
		variant: 'square',
		seed: 17,
		parameters: { cellSize: span },
		site: { length: span * 3, width: span * 2, origin: [0, 0], bearing: 0 },
		heightAt: () => 0
	}),
	levels
};

function build(parameters: AddressSpaceParameters) {
	const result = addressSpaceOp.run(plan, parameters);
	if (!result.ok) throw new Error(result.message);
	return result.value;
}

test('spatial choices follow the existing city lattice choices', () => {
	expect(latticeChoices).toEqual([...latticeVariants, ...variants]);
});

test.each(variants)(
	'%s tiles the site with closed, reciprocal cells and grounded growth',
	(lattice) => {
		const parameters = { lattice, sizing };
		const site = build(parameters);
		const { space } = site;
		expect(space.cells).toEqual(build(parameters).space.cells);
		expect(readClusters(space, () => true)).toHaveLength(1);
		const volume = latticeVolumes(site.lattice).reduce((total, cell) => total + cell, 0);
		expect(volume).toBeCloseTo(
			latticeVolumes(build({ lattice: 'box', sizing }).lattice).reduce(
				(total, cell) => total + cell,
				0
			),
			8
		);
		const envelope = required(
			bounds(site.lattice.nodes.map(({ position }) => position)),
			'site bounds'
		);
		for (const { id, faces } of space.cells) {
			const liters = readCellVolume(space, id);
			expect(liters).toBeGreaterThan(0);
			expect(Number.isSafeInteger(liters)).toBe(true);
			for (const { id: face, across, loop } of faces) {
				if (across !== null) {
					expect(space.boundary(across).find(({ id }) => id === face)?.across).toBe(id);
					continue;
				}
				expect(
					[envelope.min, envelope.max].some((corner) =>
						corner.some((value, axis) =>
							loop.every((point) => Math.abs(point[axis] - value) < 1e-8)
						)
					)
				).toBe(true);
			}
		}

		const moduleSite = { ...site, rights: [] };
		const grounded = readGrowthCells(moduleSite, new Map());
		expect(grounded).toEqual(
			space.cells.filter(({ groundJoints }) => groundJoints.length > 0).map(({ id }) => id)
		);
		expect(grounded.length).toBeGreaterThan(0);
		const [first] = grounded;
		expect(readGrowthCells(moduleSite, new Map([[first, 'm1']])).toSorted()).toEqual(
			readNeighbors(space, first).toSorted()
		);
	}
);

const faceSignatures = [
	['freudenthal', [3, 3, 3, 3]],
	['octet', [3, 3, 3, 3]],
	['octet', [3, 3, 3, 3, 3, 3, 3, 3]],
	['bcc', [4, 4, 4, 4, 4, 4, 6, 6, 6, 6, 6, 6, 6, 6]],
	['fcc', [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4]],
	['hex-prism', [4, 4, 4, 4, 4, 4, 6, 6]]
] as const;

test.each(faceSignatures)('%s retains whole interior polyhedra', (lattice, signature) => {
	const { space } = build({ lattice, sizing });
	expect(
		space.cells.map(({ faces }) =>
			faces.map(({ vertices }) => vertices.length).sort((a, b) => a - b)
		)
	).toContainEqual([...signature]);
});

test.each(variants)(
	'%s docks and supports occupied levels through the architecture graph',
	(lattice) => {
		const parameters = { lattice, sizing };
		const site = build(parameters);
		const planId = site.columns[0].planCellId;
		const occupancy = new Map(
			site.space.cells
				.filter(({ planCells }) => planCells.includes(planId))
				.map(({ id, level }) => [id, level === 0 ? 'lower' : 'upper'])
		);
		const { connectionSite, structureSite } = createOccupiedSite({ site, occupancy });
		const { bodies } = connectionSite;
		expect(bodies).toHaveLength(2);
		const lower = required(
			bodies.find(({ id }) => id === 'lower'),
			'lower body'
		);
		const upper = required(
			bodies.find(({ id }) => id === 'upper'),
			'upper body'
		);
		const top = required(
			readPorts(lower).find(
				({ role }) => role.across !== null && occupancy.get(role.across) === 'upper'
			),
			'lower port on the shared floor'
		);
		const bottom = required(
			readPorts(upper).find(({ socket }) => socket === top.socket),
			'matching upper port'
		);
		const connection = architectureConnections.connect(
			{
				site: connectionSite,
				placed: [],
				ends: [readPortRef(top), readPortRef(bottom)]
			},
			{ suggestions: false }
		);
		expect(connection.placement?.kind).toBe('collar');

		for (const system of ['frame', 'stack']) {
			const loads = readLoadPath(system, structureSite, []);
			expect(loads.unsupported.size).toBe(0);
			expect(loads.gravity.appliedKN).toBeGreaterThan(0);
			expect(loads.gravity.reactedKN).toBeCloseTo(loads.gravity.appliedKN, 8);
			const doc = createArchitecturePipelineDoc({
				addressSpace: parameters,
				suggestions: false,
				system
			});
			const graph = readArchitectureGraph(doc, {
				inputs: {
					plan: { revision: 'plan', value: plan },
					occupancy: { revision: 'occupancy', value: occupancy },
					placed: { revision: 'placed', value: connection.placed }
				}
			});
			if (!graph.ok) throw new Error(graph.message);
			expect(graph.value.outputs.gravity).toEqual(
				readLoadPath(system, structureSite, connection.connections).gravity
			);
		}
	}
);

test('the spatial fields derive different geometry from different seeds', () => {
	for (const lattice of ['voronoi-3d', 'octree'] as const) {
		const parameters = (spatialSeed: number) => ({ lattice, sizing: { ...sizing, spatialSeed } });
		expect(build(parameters(1)).lattice.nodes).not.toEqual(build(parameters(2)).lattice.nodes);
	}
});

test('box cuts reject a hexagonal prism even when its host reference resolves', () => {
	const site = build({ lattice: 'hex-prism', sizing });
	const prisms = site.space.cells.filter(({ faces }) =>
		faces.some(({ loop }) => loop.length === 6)
	);
	const [first, second] = prisms;
	const { structureSite } = createOccupiedSite({
		site,
		occupancy: new Map([
			[first.id, 'host'],
			[second.id, 'guest']
		])
	});
	const host = required(
		structureSite.bodies.find(({ id }) => id === 'host'),
		'host'
	);
	const guest = required(
		structureSite.bodies.find(({ id }) => id === 'guest'),
		'guest'
	);
	const wall = required(
		host.patches.find(({ normal }) => normal[2] === 0),
		'side wall'
	);
	const face = { body: host.id, face: wall.id };
	for (const mode of ['sink', 'pierce'] as const) {
		expect(() =>
			buildSinkInsertion(guest, [{ body: host, frame: worldBodyFrame, face }], face, 0.5, {
				mode,
				clearanceM: 0,
				cut: 'prism'
			})
		).toThrow(/Insertion needs .*box/);
	}
	expect(() => clipBodyLanding(host, worldBodyFrame, wall.id, 'landing', wall.inset)).toThrow(
		/Insertion needs .*box/
	);
});
