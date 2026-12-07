import { parcelEdgeId } from '../../domain/cell-space';
import type { LatticeVariant } from '../../domain/city-volume';
import { readModuleBodies, type Occupancy } from '../../domain/module-body';
import { createArchitectureSite } from '../architecture-site';
import { readLoadPath } from './index';

export function squareSite(lattice: LatticeVariant, levels = 2) {
	const built = createArchitectureSite(
		{
			kind: 'carrier',
			grid: {
				variant: 'square',
				seed: 1,
				parameters: { cellSize: 5 },
				site: { origin: [0, 0], bearing: 0, length: 20, width: 20 },
				heightAt: () => 0
			},
			levels
		},
		lattice,
		{ datumZ: 0, levelHeightM: 3 }
	);
	if (!built.ok) throw new Error(built.message);
	return { ...built.value, rights: [] };
}

export function antiprismSite() {
	const built = createArchitectureSite(
		{
			kind: 'subgrid',
			variant: 'frontage-strip',
			parcels: [
				{
					id: 'west',
					corners: [
						{ id: 'front-west', position: [0, 0] },
						{ id: 'front-east', position: [12, 0] },
						{ id: 'rear-east', position: [12, 18] },
						{ id: 'rear-west', position: [0, 18] }
					],
					frontage: [parcelEdgeId('front-west', 'front-east')],
					baseZ: 0,
					storeyCount: 4,
					storeyHeightM: 3
				}
			]
		},
		'antiprism',
		{ datumZ: 0, levelHeightM: 3 }
	);
	if (!built.ok) throw new Error(built.message);
	return { ...built.value, rights: [] };
}

export function structureSite(site: ReturnType<typeof squareSite>, occupancy: Occupancy) {
	return { site, occupancy, bodies: readModuleBodies(site, occupancy) };
}

export function example() {
	const site = squareSite('box');
	const ground = site.space.cells[0];
	const upper = site.space.cells.find(
		({ level, planCells }) => level === 1 && planCells[0] === ground.planCells[0]
	);
	if (!upper) throw new Error('Missing upper cell');
	const modules = structureSite(site, new Map([[upper.id, 'upper']]));
	return { frame: readLoadPath('frame', modules, []), stack: readLoadPath('stack', modules, []) };
}
