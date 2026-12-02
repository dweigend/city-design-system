import type { SubdivisionInput } from './index';
import { dryPlanEdges, TerrainGrid } from '../terrain-grid';
import { createParcelPlan, type ParcelPlanInput } from './index';

/** A six-cell exhibition site with two walkways and caller-defined holding rules. */
export function parcelExample() {
	const input = exampleGround();
	const laneIds = new Set(input.grid.cells[0].vertexIds.slice(0, 3));
	return createParcelPlan({
		...input,
		lanes: input.lanes.filter(({ edge }) => edge.nodeIds.every((id) => laneIds.has(id)))
	}).read();
}

export function exampleGround(): ParcelPlanInput {
	const grid = TerrainGrid.create({
		seed: 1201,
		variant: 'square',
		parameters: { cellSize: 60 },
		site: {
			origin: [0, 0],
			bearing: 0,
			outline: [
				[0, 0],
				[180, 0],
				[180, 120],
				[0, 120]
			]
		},
		heightAt: () => 0
	});
	return {
		grid,
		lanes: dryPlanEdges(grid, grid).map((edge) => ({
			edge,
			widthM: 3,
			surface: 'walk',
			hierarchy: ['walkway']
		})),
		plannedKinds: Object.fromEntries(grid.cells.map(({ id }) => [id, 'exhibit'])),
		holdingRules: {
			exhibit: { minimumFrontageM: 3 },
			plaza: { minimumFrontageM: 3, publicUse: true }
		},
		tolerance: {
			linearToleranceM: 0.000001,
			areaToleranceM2: 0.01,
			relativeAreaToleranceRatio: 1e-8
		}
	};
}

/** Fixed rectangular frontage fixture with two rows of four 16 m lots. */
export function readDimensionedParcelExample(): SubdivisionInput {
	const ring = [
		[0, 0],
		[64, 0],
		[64, 32],
		[0, 32]
	] as const;
	return {
		blockId: 'rectangle',
		mode: 'obb',
		seed: 1201,
		boundary: [ring],
		intervals: ring.map((from, i) => {
			const to = ring[(i + 1) % ring.length];
			return {
				id: String(i),
				kind: 'lane',
				from,
				to,
				logicalLaneId: String(i),
				side: 'inward',
				chainageM: [0, Math.hypot(to[0] - from[0], to[1] - from[1])],
				centerline: [from, to]
			};
		}),
		tier: {
			widthM: [15.99, 16.01],
			depthM: [15.99, 16.01],
			areaM2: [255.9, 256.1],
			aspectMax: 4,
			doorWidthM: 2,
			setbackM: 0
		},
		policy: {
			quantumM: 1e-8,
			maxBlockExtentM: 2000,
			areaToleranceM2: 1e-4,
			overlapToleranceM2: 1e-6,
			minimumEdgeM: 0.05,
			laneToleranceM: 0.001,
			areaVariationMax: 0.45,
			widthVariationMax: 0.35,
			maxCandidates: 96,
			fitStations: 8
		}
	};
}
