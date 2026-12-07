import { measurePolygon, readDyadicIntegers, type Vec2 } from '../geometry';
import { createRadicalClipper, readVertex, type Vertex } from './laguerre-intersection';

export type LaguerreCell = Readonly<{
	weightIndex: number;
	fragments: readonly (readonly Vec2[])[];
}>;

type WeightedSite = Readonly<{ at: Vec2; weightIndex: number; radius: number }>;

function readSlabs(rings: readonly (readonly Vec2[])[]): Vec2[][] {
	const cuts = [...new Set(rings.flatMap((ring) => ring.map(([x]) => x)))].sort((a, b) => a - b);
	const edges = rings.flatMap((ring) =>
		ring.map((point, index) => [point, ring[(index + 1) % ring.length]] as const)
	);
	const slabs: Vec2[][] = [];
	for (let index = 1; index < cuts.length; index++) {
		const left = cuts[index - 1];
		const right = cuts[index];
		const spans = edges
			.flatMap(([a, b]) => {
				if (Math.min(a[0], b[0]) > left || Math.max(a[0], b[0]) < right) return [];
				const heightAt = (x: number) => {
					if (x === a[0]) return a[1];
					if (x === b[0]) return b[1];
					return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
				};
				return [[heightAt(left), heightAt(right)] as const];
			})
			.sort(([a, b], [c, d]) => a - c || b - d);
		// In each open slab the boundary height order is fixed. Even-odd pairs exclude holes.
		for (let edge = 0; edge < spans.length; edge++) {
			const [lowLeft, lowRight] = spans[edge];
			const [highLeft, highRight] = spans[++edge];
			const ring: Vec2[] = [
				[left, lowLeft],
				[right, lowRight]
			];
			if (lowRight !== highRight) ring.push([right, highRight]);
			if (lowLeft !== highLeft) ring.push([left, highLeft]);
			slabs.push(ring);
		}
	}
	return slabs;
}

function clipCell(
	fragments: Vertex[][],
	clip: ReturnType<typeof createRadicalClipper>,
	keepPositive: boolean
): Vertex[][] {
	const minVertices = /* Exact arithmetic: minimum vertices of a ring. */ 3;
	return fragments
		.map((ring) => clip(ring, keepPositive))
		.filter((ring) => ring.length >= minVertices);
}

export function readLaguerreCells(
	rings: readonly (readonly Vec2[])[],
	sites: readonly WeightedSite[]
): LaguerreCell[] {
	if (sites.length === 0) return [];
	const slabs = readSlabs(rings);
	const { integers, exponent } = readDyadicIntegers([
		...sites.flatMap(({ at, radius }) => [...at, radius]),
		...slabs.flat(/* Exact arithmetic: flatten rings and XY coordinates. */ 2)
	]);
	let coordinate = 0;
	const readXY = () => [integers[coordinate++], integers[coordinate++]] as const;
	const integerSites = sites.map(() => ({ at: readXY(), radius: integers[coordinate++] }));
	const integerSlabs: Vertex[][] = slabs.map((ring) => ring.map(() => [...readXY(), 1n] as const));
	const cells = sites.map(() => integerSlabs);
	for (const [i, a] of integerSites.entries()) {
		for (let j = i + 1; j < sites.length; j++) {
			if (cells[i].length === 0 && cells[j].length === 0) continue;
			const clip = createRadicalClipper(a, integerSites[j]);
			cells[i] = clipCell(cells[i], clip, false);
			cells[j] = clipCell(cells[j], clip, true);
		}
	}
	return sites.map(({ weightIndex }, index) => ({
		weightIndex,
		fragments: cells[index]
			.map((ring) => ring.map((vertex) => readVertex(vertex, exponent)))
			.filter((ring) => measurePolygon(ring).area > 0)
	}));
}
