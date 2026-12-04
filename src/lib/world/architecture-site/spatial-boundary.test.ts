import { expect, test } from 'bun:test';
import { measurePolygon, type Vec3 } from '../../core/geometry';
import { createPlanarTopology } from '../../core/topology';
import { readCellVolume, readClusters } from '../../domain/address-space';
import { latticeVariants, latticeVolumes } from '../../domain/city-volume';
import type { TerrainGrid } from '../../domain/terrain-grid';
import { createArchitectureSite, latticeChoices } from './index';

const spatial = latticeChoices.filter(
	(lattice) => !latticeVariants.some((frame) => frame === lattice)
);
const sizing = { datumZ: 0, levelHeightM: 3 };
const levels = 2;

function squarePair(bearing: number, seam: 'edge' | 'corner'): TerrainGrid {
	const points = [
		['a', 0, 0],
		['b', 6, 0],
		['c', 6, 6],
		['d', 0, 6],
		['e', 12, 0],
		['f', 12, 6],
		...(seam === 'corner' ? [['g', 6, 6] as const] : [])
	] as const;
	const rightTop = seam === 'edge' ? 'c' : 'g';
	const { faces: cells, boundary } = createPlanarTopology([
		{ id: 'left', vertexIds: ['a', 'b', 'c', 'd'] },
		{ id: 'right', vertexIds: ['b', 'e', 'f', rightTop] }
	]);
	const cosine = Math.cos(bearing);
	const sine = Math.sin(bearing);
	return {
		identity: { variant: 'square', scope: 'spatial-pair' },
		vertices: points.map(([id, x, y]) => ({
			id,
			position: [x * cosine - y * sine, x * sine + y * cosine, 0] as Vec3
		})),
		cells,
		boundary
	};
}

test.each(['box', ...spatial] as const)(
	'%s keeps a corner-only parcel contact separate',
	(lattice) => {
		const grid = squarePair(0, 'corner');
		const site = createArchitectureSite({ kind: 'carrier', grid, levels }, lattice, sizing);
		if (!site.ok) throw new Error(site.message);
		const { space } = site.value;
		expect(readClusters(space, () => true)).toHaveLength(2);
		for (const { parcels, faces } of space.cells)
			for (const { across } of faces)
				if (across !== null) expect(space.cell(across)?.parcels).toEqual(parcels);
	}
);

test.each(
	spatial.flatMap((lattice) =>
		[0.0001, 0.001, 0.17].map(
			(bearing) => [`${lattice} at ${bearing} radians`, { lattice, bearing }] as const
		)
	)
)('%s fills two rotated squares', (_, { lattice, bearing }) => {
	const grid = squarePair(bearing, 'edge');
	const site = createArchitectureSite({ kind: 'carrier', grid, levels }, lattice, sizing);
	if (!site.ok) throw new Error(site.message);
	const { space } = site.value;
	expect(readClusters(space, () => true)).toHaveLength(1);
	expect(
		latticeVolumes(site.value.lattice).reduce((total, volume) => total + volume, 0)
	).toBeCloseTo(432, 7);
	const cosine = Math.cos(bearing);
	const sine = Math.sin(bearing);
	let seamArea = 0;
	for (const { id, faces, parcels } of space.cells) {
		expect(readCellVolume(space, id)).toBeGreaterThan(0);
		for (const { id: face, across, loop } of faces) {
			if (across === null) continue;
			expect(space.boundary(across).find(({ id }) => id === face)?.across).toBe(id);
			if (parcels[0] !== 'left' || space.cell(across)?.parcels[0] !== 'right') continue;
			seamArea += Math.abs(
				measurePolygon(loop.map(([x, y, z]) => [y * cosine - x * sine, z])).area
			);
		}
	}
	expect(seamArea).toBeCloseTo(36, 7);
});
