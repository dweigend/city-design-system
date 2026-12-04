import { expect, test } from 'bun:test';
import { crossProduct, displacement, dotProduct, type Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import * as addressSpace from './index';
import { example, fixture } from './example';
import {
	createAddressSpace,
	readBayCells,
	readCellVolume,
	readClusters,
	readLoopCenter,
	readNeighbors
} from './index';

test('one lattice solid occupies one address and its face loops retain their winding', () => {
	const result = example();
	if (!result.ok) throw new Error(result.message);
	const { value: space } = result;
	const [west] = space.cells;
	expect(space.cells.map(({ depth }) => depth)).toEqual([0, 0, 0, 0]);
	expect(readBayCells(space, west.bay)).toEqual([west]);
	expect(readNeighbors(space, west.id)).toEqual(['west/level/1', 'east/level/0']);
	const centre = readLoopCenter(west.faces.flatMap(({ loop }) => loop));
	for (const { loop, dockable, normal, vertices, triangles } of west.faces) {
		expect(dockable).toBe(true);
		expect(dotProduct(normal, displacement(centre, readLoopCenter(loop)))).toBeGreaterThan(0);
		for (const triangle of triangles) {
			const [a, b, c] = triangle.map((id) => loop[vertices.indexOf(id)]);
			expect(
				dotProduct(normal, crossProduct(displacement(a, b), displacement(a, c)))
			).toBeGreaterThan(0);
		}
	}
});

test('clusters follow lateral and vertical faces across bays and parcels', () => {
	const { lattice, provenance } = fixture();
	const ids = new Map([
		['west/level/0', 'z'],
		['west/level/1', 'a'],
		['east/level/0', 'Z'],
		['east/level/1', 'A']
	]);
	const renamed = (id: string) => required(ids.get(id), 'fixture cell address');
	const result = createAddressSpace(
		{ ...lattice, solids: lattice.solids.map((solid) => ({ ...solid, id: renamed(solid.id) })) },
		new Map([...provenance].map(([id, source]) => [renamed(id), source]))
	);
	if (!result.ok) throw new Error(result.message);
	const { value: space } = result;
	const modules = new Map([
		['z', 'west-body'],
		['a', 'upper-body'],
		['Z', 'east-body']
	]);
	expect(readClusters(space, ({ id }) => modules.has(id))).toEqual([['Z', 'a', 'z']]);
	expect(readClusters(space, ({ id }) => id === 'Z' || id === 'a')).toEqual([['Z'], ['a']]);
	expect(readClusters(space, () => false)).toEqual([]);
});

test('closed box volumes are unchanged by a large XYZ translation', () => {
	const { lattice, provenance } = fixture();
	const nodes = lattice.nodes.map((node) => {
		const [x, y, z] = node.position;
		return { ...node, position: [x + 1e12, y - 1e12, z - 1e12] as Vec3 };
	});
	for (const source of [lattice, { ...lattice, nodes }]) {
		const result = createAddressSpace(source, provenance);
		if (!result.ok) throw new Error(result.message);
		const space = result.value;
		expect(space.cells.map(({ id }) => readCellVolume(space, id))).toEqual([
			48_000, 48_000, 48_000, 48_000
		]);
		expect(readCellVolume(space, 'missing')).toBeUndefined();
	}
});

function measureSolid(points: readonly Vec3[], faces: readonly (readonly number[])[]) {
	const { lattice, provenance } = fixture();
	const [solid] = lattice.solids;
	const source = provenance.get(solid.id);
	if (!source) throw new Error('Missing fixture provenance');
	const nodes = points.map((position, i) => ({ id: String(i), position }));
	const result = createAddressSpace(
		{ ...lattice, nodes, solids: [{ ...solid, faces: faces.map((face) => face.map(String)) }] },
		new Map([[solid.id, source]])
	);
	if (!result.ok) throw new Error(result.message);
	return readCellVolume(result.value, solid.id);
}

test('closed triangle prisms and tetrahedra report their solid volume in liters', () => {
	expect(
		measureSolid(
			[
				[0, 0, 0],
				[3, 0, 0],
				[0, 4, 0],
				[0, 0, 2],
				[3, 0, 2],
				[0, 4, 2]
			],
			[
				[2, 1, 0],
				[3, 4, 5],
				[0, 1, 4, 3],
				[1, 2, 5, 4],
				[2, 0, 3, 5]
			]
		)
	).toBe(12_000);
	expect(
		measureSolid(
			[
				[0, 0, 0],
				[3, 0, 0],
				[0, 4, 0],
				[0, 0, 2]
			],
			[
				[2, 1, 0],
				[0, 1, 3],
				[1, 2, 3],
				[2, 0, 3]
			]
		)
	).toBe(4_000);
});

test('volume rounds half liters up and throws on overflow', () => {
	const measureTetrahedron = (height: number) =>
		measureSolid(
			[
				[0, 0, 0],
				[1, 0, 0],
				[0, 1, 0],
				[0, 0, height]
			],
			[
				[2, 1, 0],
				[0, 1, 3],
				[1, 2, 3],
				[2, 0, 3]
			]
		);
	expect(measureTetrahedron(0.002999)).toBe(0);
	expect(measureTetrahedron(0.003)).toBe(1);
	expect(measureTetrahedron(0.026999999999999996)).toBe(4);
	expect(measureTetrahedron(0.027000000000000003)).toBe(5);
	expect(measureTetrahedron(0.375)).toBe(63);
	expect(() => measureTetrahedron(1e14)).toThrow(RangeError);
});

test('a triangular antiprism integrates all eight outward faces', () => {
	expect(
		measureSolid(
			[
				[3, 0, 0],
				[0, 3, 0],
				[-3, 0, 0],
				[0, -3, 0],
				[0, 0, 3],
				[0, 0, -3]
			],
			[
				[0, 1, 4],
				[1, 2, 4],
				[2, 3, 4],
				[3, 0, 4],
				[1, 0, 5],
				[2, 1, 5],
				[3, 2, 5],
				[0, 3, 5]
			]
		)
	).toBe(36_000);
});

test('a warped ground patch keeps its cyclic boundary and triangulation but cannot dock', () => {
	const { lattice, provenance } = fixture(0.7);
	const result = createAddressSpace(lattice, provenance);
	if (!result.ok) throw new Error(result.message);
	const ground = result.value.cells[0].faces.find(({ normal }) => normal[2] < -0.5);
	expect(ground?.dockable).toBe(false);
	expect(ground?.vertices).toHaveLength(4);
	expect(ground?.triangles).toHaveLength(2);
});

test('declares missing sources, open solids, same winding and third face incidences', () => {
	const { lattice, provenance } = fixture();
	const [first, ...rest] = lattice.solids;
	const source = provenance.get(first.id);
	if (!source) throw new Error('Missing fixture provenance');
	expect(createAddressSpace(lattice, new Map())).toMatchObject({
		ok: false,
		code: 'invalid-provenance'
	});
	expect(
		createAddressSpace(
			{ ...lattice, solids: [{ ...first, faces: first.faces.slice(1) }, ...rest] },
			provenance
		)
	).toMatchObject({ ok: false, code: 'open-solid' });
	const copy = { ...first, id: 'copy' };
	const sources = new Map(provenance).set(copy.id, source);
	expect(
		createAddressSpace(
			{ ...lattice, solids: [first, copy] },
			new Map([
				[first.id, source],
				[copy.id, source]
			])
		)
	).toMatchObject({ ok: false, code: 'face-winding' });
	expect(createAddressSpace({ ...lattice, solids: [first, ...rest, copy] }, sources)).toMatchObject(
		{ ok: false, code: 'non-manifold-face' }
	);
});

test('the public neighbor and loop-center readers use US English', () => {
	expect('readNeighbors' in addressSpace).toBe(true);
	expect('readLoopCenter' in addressSpace).toBe(true);
	expect('readNeighbours' in addressSpace).toBe(false);
	expect('readLoopCentre' in addressSpace).toBe(false);
});

test('declares two offset closed shells under one solid address invalid', () => {
	const { lattice, provenance } = fixture();
	const [first] = lattice.solids;
	const source = provenance.get(first.id);
	if (!source) throw new Error('Missing fixture provenance');
	const vertices = new Set(first.faces.flat());
	const nodes = lattice.nodes
		.filter(({ id }) => vertices.has(id))
		.map(({ id, position: [x, y, z] }) => ({
			id,
			position: [x, y, z === 0 ? 0 : 4] as Vec3
		}));
	const copy = nodes.map(({ id, position: [x, y, z] }) => ({
		id: `offset/${id}`,
		position: [x + 20, y, z] as Vec3
	}));
	const faces = [...first.faces, ...first.faces.map((face) => face.map((id) => `offset/${id}`))];
	const result = createAddressSpace(
		{ ...lattice, nodes: [...nodes, ...copy], solids: [{ ...first, faces }] },
		new Map([[first.id, source]])
	);
	expect(result).toMatchObject({ ok: false, code: 'disconnected-shell' });
});
