import { expect, test } from 'bun:test';
import { crossProduct, displacement, dotProduct } from '../../core/geometry';
import { example, fixture } from './example';
import { createAddressSpace, readBayCells, readLoopCentre, readNeighbours } from './index';

test('one lattice solid occupies one address and its face loops retain their winding', () => {
	const result = example();
	if (!result.ok) throw new Error(result.message);
	const { value: space } = result;
	const [west] = space.cells;
	expect(readBayCells(space, west.bay)).toEqual([west]);
	expect(readNeighbours(space, west.id)).toEqual(['west/level/1', 'east/level/0']);
	const centre = readLoopCentre(west.faces.flatMap(({ loop }) => loop));
	for (const { loop, dockable, normal, vertices, triangles } of west.faces) {
		expect(dockable).toBe(true);
		expect(dotProduct(normal, displacement(centre, readLoopCentre(loop)))).toBeGreaterThan(0);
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
