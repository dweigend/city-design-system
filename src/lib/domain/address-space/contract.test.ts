import { expect, test } from 'bun:test';
import { crossProduct, displacement, dotProduct, type Vec3 } from '../../core/geometry';
import * as addressSpace from './index';
import { example, fixture } from './example';
import { createAddressSpace, readBayCells, readLoopCenter, readNeighbors } from './index';

test('one lattice solid occupies one address and its face loops retain their winding', () => {
	const result = example();
	if (!result.ok) throw new Error(result.message);
	const { value: space } = result;
	const [west] = space.cells;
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
