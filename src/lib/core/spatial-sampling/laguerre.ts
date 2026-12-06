import { distance, measurePolygon, type Vec2 } from '../geometry';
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

function clipHalfPlane(ring: readonly Vec2[], side: (at: Vec2) => number): Vec2[] {
	const fragment: Vec2[] = [];
	for (let index = 0; index < ring.length; index++) {
		const a = ring[index];
		const b = ring[(index + 1) % ring.length];
		const sa = side(a);
		const sb = side(b);
		if (sa <= 0) fragment.push(a);
		if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) {
			const t = sa / (sa - sb);
			fragment.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
		}
	}
	return fragment;
}

function clipCell(slabs: readonly Vec2[][], site: WeightedSite, sites: readonly WeightedSite[]) {
	let fragments = slabs;
	const [x, y] = site.at;
	const twice = /* Exact arithmetic: coefficient of the linear power bisector. */ 2;
	for (const other of sites) {
		if (other === site) continue;
		const spacing = distance(site.at, other.at);
		const dx = (other.at[0] - x) / spacing;
		const dy = (other.at[1] - y) / spacing;
		const weightOffset =
			(((site.radius - other.radius) / spacing) * (site.radius + other.radius)) / twice;
		const bisector = spacing / twice + weightOffset;
		fragments = fragments
			.map((ring) => clipHalfPlane(ring, ([px, py]) => dx * (px - x) + dy * (py - y) - bisector))
			.filter((ring) => ring.length > twice);
	}
	return fragments.filter((ring) => measurePolygon(ring).area > 0);
}

export function readLaguerreCells(
	rings: readonly (readonly Vec2[])[],
	sites: readonly WeightedSite[]
): LaguerreCell[] {
	const slabs = readSlabs(rings);
	return sites.map((site) => ({
		weightIndex: site.weightIndex,
		fragments: clipCell(slabs, site, sites)
	}));
}
