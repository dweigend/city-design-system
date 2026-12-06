import { expect, test } from 'bun:test';
import { Random } from '../../core/random';
import type { Vec2, Vec3 } from '../../core/geometry';
import type { Part } from '../../core/object';
import { readClearSegment } from '../../domain/subsurface';
import { readWorldVegetation } from '../organic-growth';
import { buildSubsurfaceSite } from './index';

const random = () => Random.create({ seed: 35 });
const terrain = { mode: 'flat', origin: [0, 0], datumZ: 0 } as const;

function readXYIntersections(part: Part, [x, y]: Vec2) {
	const { shape } = part;
	if (shape.kind !== 'mesh') throw new Error('Expected soil mesh');
	const { positions, indices } = shape;
	const z: number[] = [];
	const at = (i: number) => positions.slice(i * 3, i * 3 + 3);
	for (let i = 0; i < indices.length; i += 3) {
		const [ax, ay, az] = at(indices[i]);
		const [bx, by, bz] = at(indices[i + 1]);
		const [cx, cy, cz] = at(indices[i + 2]);
		const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
		if (Math.abs(area) < 1e-12) continue;
		const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
		const v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
		const w = 1 - u - v;
		if (Math.min(u, v, w) >= -1e-12) z.push(u * az + v * bz + w * cz);
	}
	return z;
}

function readSoilAt(parts: readonly Part[], [x, y, z]: Vec3) {
	return parts.some((part) => {
		const cuts = readXYIntersections(part, [x, y]);
		return z > Math.min(...cuts) + 1e-8 && z < Math.max(...cuts) - 1e-8;
	});
}

function sectionParts(site: ReturnType<typeof buildSubsurfaceSite>) {
	if (!site.section) throw new Error('Expected soil section');
	return site.section.parts;
}

test('U03 and U05 preserve triangular bearing contacts and excavation cutouts', () => {
	const footprint = [
		[0, 0],
		[2, 0],
		[0, 2]
	] as const;
	const pad = {
		address: 'pad',
		contact: { min: [0, 0, -0.2], max: [2, 2, -0.1] },
		loadKn: 140
	} as const;
	const section = { min: [-1, -1], max: [3, 3], floorZ: -5 } as const;
	const site = { address: 'yard', terrain, section, groundwaterZ: -3 } as const;
	const triangle = buildSubsurfaceSite({ ...site, footings: [{ ...pad, footprint }] }, random());
	const rectangular = buildSubsurfaceSite({ ...site, footings: [pad] }, random());
	expect(rectangular.footings[0]).toMatchObject({ kind: 'shallow', pressureKpa: 35 });
	expect(triangle.footings[0].kind).toBe('pile');
	expect(triangle.parts.find(({ id }) => id.includes('pad') && id !== 'pad')?.shape).toMatchObject({
		kind: 'prism',
		polygon: footprint
	});

	const basement = buildSubsurfaceSite(
		{
			...site,
			basements: [{ address: 'basement', footprint, bounds: { min: [0, 0, -3], max: [2, 2, -1] } }]
		},
		random()
	);
	expect(
		basement.basements[0].excavation.reduce((total, { volumeM3 }) => total + volumeM3, 0)
	).toBeCloseTo(4);
	const cleared = [0.37, 0.43, -1.53] as const;
	const intact = [1.73, 1.31, -1.53] as const;
	expect(readSoilAt(sectionParts(basement), cleared)).toBe(false);
	expect(readSoilAt(sectionParts(basement), intact)).toBe(true);
	expect(readClearSegment(cleared, cleared, basement.obstacles, 0)).toBe(false);
	expect(readClearSegment(intact, intact, basement.obstacles, 0)).toBe(true);
});

test('a diagonal service cuts an oriented section and leaves the rest of the bounding box available to roots', () => {
	const start = [0, 0, -1.75] as const;
	const end = [10, 10, -1.75] as const;
	const site = buildSubsurfaceSite(
		{
			address: 'diagonal',
			terrain,
			section: { min: [-1, -1], max: [11, 11], floorZ: -5 },
			utilities: [{ address: 'water', kind: 'pipe', service: 'water', start, end, radiusM: 0.25 }]
		},
		random()
	);
	const intact = [1.1, 8.6, -1.75] as const;
	const cut = [4.1, 4.12, -1.75] as const;
	expect(site.utilities[0].route).toEqual([start, end]);
	expect(readSoilAt(sectionParts(site), cut)).toBe(false);
	expect(readSoilAt(sectionParts(site), intact)).toBe(true);
	expect(readClearSegment([3, 5, -1.75], [5, 3, -1.75], site.obstacles, 0)).toBe(false);
	expect(readClearSegment([1, 8, -1.75], [2, 9, -1.75], site.obstacles, 0.1)).toBe(true);
	const vegetation = { id: 'outside-pipe', archetype: 'tree', size: 5, position: [1, 8] } as const;
	const unblocked = readWorldVegetation(vegetation, terrain, [], random());
	expect(unblocked.roots.length).toBeGreaterThan(0);
	expect(readWorldVegetation(vegetation, terrain, site.obstacles, random()).roots).toEqual(
		unblocked.roots
	);
});
