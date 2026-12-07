import { readLoopAreaVector } from '../../core/geometry';
import { readDressDeadLoads, type DressLoadItem } from '../../domain/house-dress';
import type { DeadLoad } from '../architecture-structure';
import type { DressSurface } from './contract';

export function readHouseDeadLoads(items: readonly DressLoadItem[]): DeadLoad[] {
	return readDressDeadLoads(items).map(({ host, forceKN }) => {
		const separator = host.indexOf('/');
		if (separator === -1) return { body: host, forceKN };
		return { body: host.slice(0, separator), face: host.slice(separator + 1), forceKN };
	});
}

export function readRoofLoad(
	roof: DressSurface,
	host: string,
	densityKNPerM2: number
): DressLoadItem {
	// The first face closes the solid at its base. Only the exposed skin carries cladding.
	const areaM2 = roof.faces
		.slice(1)
		.reduce((area, face) => area + Math.hypot(...readLoopAreaVector(face)) / 2, 0);
	return { id: roof.id, host, load: { kind: 'area', areaM2, densityKNPerM2 } };
}
