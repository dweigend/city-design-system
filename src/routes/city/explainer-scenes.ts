import type { Vec2 } from '$lib/core/geometry';
import { required } from '$lib/core/invariant';
import { cityVolumeParams, createCityLattice, readCityColumns } from '$lib/domain/city-volume';
import { dryPlanEdges, TerrainGrid } from '$lib/domain/terrain-grid';
import {
	projectParcelPlanView,
	projectStoreyLattice,
	projectWetPlan
} from '$lib/scene/city-volume-projection';
import { projectValleyWindow } from '$lib/scene/valley-projection';
import {
	cityscapeRecipe,
	createCityParcelPlan,
	createCityPlan,
	createCitySite,
	createLaneReservations
} from '$lib/world/city-site';
import type { ExplainerScenes } from '../_explainers/types';

const seed = 194;
const parcelCellSideM = 60;
const storeyCounts = [1, 8, 24, cityVolumeParams.storeys.default, 63, 12];

function rectangle(origin: Vec2, bearing: number, length: number, width: number) {
	const c = Math.cos(bearing);
	const s = Math.sin(bearing);
	return [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1]
	].map(([u, v]): Vec2 => [
		origin[0] + (u * length * c - v * width * s) / 2,
		origin[1] + (u * length * s + v * width * c) / 2
	]);
}

function flatGrid(columns: number, rows: number, cellSize: number) {
	// The square carrier has grid lines through the datum.
	const origin: Vec2 = [0, 0];
	const center: Vec2 = [((columns % 2) * cellSize) / 2, ((rows % 2) * cellSize) / 2];
	return TerrainGrid.create({
		seed,
		site: {
			origin,
			bearing: 0,
			outline: rectangle(center, 0, columns * cellSize, rows * cellSize)
		},
		variant: 'square',
		parameters: { cellSize },
		heightAt: () => 0
	});
}

function groundGrid() {
	const city = createCitySite(undefined, { seed, relief: 0.5 });
	const { valley } = city;
	const { xy, bearing } = valley.course;
	const middle = Math.floor(xy.length / 4) * 2;
	const origin: Vec2 = [xy[middle], xy[middle + 1]];
	const length = 880;
	const width = 660;
	const { plan } = createCityPlan(
		city.sampleGround,
		{
			origin,
			bearing,
			outline: rectangle(origin, bearing, length, width)
		},
		{ seed, variant: 'square', cellSideM: 110 }
	);
	const terrain = projectValleyWindow(valley, { origin, bearing, length, width }, 2.4);
	const bed = required(
		terrain.drawables.find(({ id }) => id === 'ground'),
		'grid bed'
	).shape;
	if (bed.kind !== 'mesh') throw new Error('Expected sampled terrain');
	return {
		layers: {
			terrain: terrain.drawables,
			grid: projectWetPlan(city, bed, terrain.toLocal, plan, { heightScale: terrain.heightScale })
		},
		data: {
			cells: plan.cells.length,
			wet: plan.cells.filter(({ groundKind }) => groundKind !== 'dry').length
		}
	};
}

function parcels() {
	const grid = flatGrid(3, 2, parcelCellSideM);
	const edges = dryPlanEdges(grid, grid);
	const pair = required(
		edges.find(({ cellIds }) => cellIds.length === 2),
		'shared parcel seam'
	);
	const [a, b] = pair.cellIds;
	const reservation = createLaneReservations(edges, [], new Set(), () => 0, new Set());
	const plan = createCityParcelPlan({
		grid,
		lanes: reservation,
		merges: [{ memberCellIds: [a, b], plannedKind: 'square' }],
		plannedKinds: Object.fromEntries(grid.cells.map(({ id }) => [id, 'detached']))
	}).read();
	return {
		layers: { parcels: projectParcelPlanView(plan) },
		data: {
			cells: grid.cells.length,
			merged: plan.mergedUnits.length,
			seamReserved: plan.lanes.some(({ edgeId }) => edgeId === pair.id),
			subdivided: plan.parcels.filter(({ splitPath }) => splitPath.length > 0).length
		}
	};
}

function lattice() {
	const grid = flatGrid(storeyCounts.length, 1, 100);
	const byX = new Map(grid.vertices.map(({ id, position }) => [id, position[0]]));
	const ordered = [...grid.cells].sort(
		(a, b) =>
			Math.min(...a.vertexIds.map((id) => required(byX.get(id), 'storey cell X'))) -
			Math.min(...b.vertexIds.map((id) => required(byX.get(id), 'storey cell X')))
	);
	const levels = new Map(ordered.map(({ id }, index) => [id, storeyCounts[index]]));
	const maxLevels = cityVolumeParams.storeys.max;
	const columns = readCityColumns(
		grid,
		(id) => ({
			kind: 'detached',
			levels: required(levels.get(id), 'storeys in the sample column')
		}),
		maxLevels
	);
	const frame = createCityLattice(columns, 0, 'box', {
		levelHeightM: cityscapeRecipe.levelHeightM,
		maxLevels
	});
	return {
		layers: { storeys: projectStoreyLattice(frame) },
		data: { storeys: storeyCounts, bays: frame.cells.length }
	};
}

/** Builds three independent specimens without settlement growth or crossing selection. */
export function createCityScenes() {
	return { grid: groundGrid, parcels, lattice } satisfies ExplainerScenes;
}
