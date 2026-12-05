import { expect, test } from 'bun:test';
import { measurePolygon, type Vec3 } from '../../core/geometry';
import { createPlanarTopology } from '../../core/topology';
import { readCellVolume, readClusters } from '../../domain/address-space';
import { latticeVariants, latticeVolumes, type CityLattice } from '../../domain/city-volume';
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

function expectBayVolumes(lattice: CityLattice): void {
	const volumes = latticeVolumes(lattice);
	expect(volumes.reduce((total, volume) => total + volume, 0)).toBeCloseTo(432, 7);
	const byBay = Map.groupBy(
		lattice.solids.map(({ bay }, index) => ({ bay, volume: volumes[index] })),
		({ bay }) => bay
	);
	expect(byBay.size).toBe(4);
	for (const solids of byBay.values())
		expect(solids.reduce((sum, { volume }) => sum + volume, 0)).toBeCloseTo(108, 7);
}

test.each(
	spatial.flatMap((lattice) =>
		[0, 1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 0.17].map(
			(bearing) => [`${lattice} at ${bearing} radians`, { lattice, bearing }] as const
		)
	)
)('%s fills two rotated squares', (_, { lattice, bearing }) => {
	const grid = squarePair(bearing, 'edge');
	const site = createArchitectureSite({ kind: 'carrier', grid, levels }, lattice, sizing);
	if (!site.ok) throw new Error(site.message);
	const { space } = site.value;
	expect(readClusters(space, () => true)).toHaveLength(1);
	expectBayVolumes(site.value.lattice);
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

test('Voronoi cells stay whole across an internal seam of one parcel', () => {
	const grid = squarePair(0.17, 'edge');
	const site = createArchitectureSite(
		{
			kind: 'carrier',
			grid,
			levels,
			parcelsByPlanCell: new Map([
				['left', ['plot']],
				['right', ['plot']]
			])
		},
		'voronoi-3d',
		sizing
	);
	if (!site.ok) throw new Error(site.message);
	expect(site.value.space.cells.some(({ planCells }) => planCells.length === 2)).toBe(true);
	const sourceCells = site.value.space.cells.map(
		({ id, level }) => `${level}/${id.split('/').slice(-2).join('/')}`
	);
	expect(new Set(sourceCells).size).toBe(sourceCells.length);
	expect(latticeVolumes(site.value.lattice).reduce((sum, volume) => sum + volume, 0)).toBeCloseTo(
		432,
		7
	);
});

function cornerQuadSite(width: number) {
	const parcel = {
		id: 'plot',
		corners: [
			{ id: 'a', position: [0, 0] },
			{ id: 'b', position: [width, 0] },
			{ id: 'c', position: [width, 18] },
			{ id: 'd', position: [0, 18] }
		],
		frontage: [],
		baseZ: 0,
		storeyCount: levels,
		storeyHeightM: sizing.levelHeightM
	} as const;
	const site = createArchitectureSite(
		{
			kind: 'subgrid',
			variant: 'corner-quad',
			parcels: [parcel],
			options: { refinementRounds: 1 }
		},
		'bcc',
		sizing
	);
	if (!site.ok) throw new Error(site.message);
	return site.value;
}

test('BCC keeps whole Kelvin cells across corner-quad lines inside a parcel', () => {
	const { space, lattice } = cornerQuadSite(12);
	// A Kelvin cell shares a unit tile equally with the other BCC site.
	expect(
		space.cells.some(
			({ id, planCells }) => planCells.length > 1 && readCellVolume(space, id) === 13_500
		)
	).toBe(true);
	expect(latticeVolumes(lattice).reduce((sum, volume) => sum + volume, 0)).toBeCloseTo(1296, 7);
	expect(readClusters(space, () => true)).toHaveLength(1);
});

test('a sub-liter BCC cut rejoins its source cell across an internal seam', () => {
	// The first quarter-grid line lies 0.8 mm inside the crystal's square face at x = 3 m.
	const { space } = cornerQuadSite(12.0032);
	const cell = space.cells.find(({ id }) => id.endsWith('/1,0,0/1'));
	expect(cell?.planCells).toHaveLength(2);
	expect(cell && readCellVolume(space, cell.id)).toBe(13_500);
});
