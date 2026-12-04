import { readModuleBodies, type Occupancy } from '../../domain/module-body';
import { createArchitectureSite } from '../architecture-site';
import { architectureConnections } from './index';

export function fixture() {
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
			levels: 2
		},
		'box',
		{ datumZ: 0, levelHeightM: 3 }
	);
	if (!built.ok) throw new Error(built.message);
	const site = { ...built.value, rights: [] };
	const ground = site.space.cells.filter(({ level }) => level === 0);
	const [left, gap, right] = ground;
	const upper = site.space.cells.find(
		({ level, planCells }) => level === 1 && planCells[0] === left.planCells[0]
	);
	if (!upper) throw new Error('Expected upper cell');
	const readSite = (occupancy: Occupancy) => ({
		site,
		occupancy,
		bodies: readModuleBodies(site, occupancy)
	});
	const open = readSite(
		new Map([
			[left.id, 'm1'],
			[right.id, 'm2'],
			[upper.id, 'm3']
		])
	);
	return { open, blocked: readSite(new Map(open.occupancy).set(gap.id, 'm4')) };
}

export function example() {
	const { open } = fixture();
	return architectureConnections.connect({ site: open, placed: [] }, { suggestions: true });
}
