import type { Vec2 } from '../../core/geometry';
import {
	buildCourtTree,
	buildRoofFaces,
	buildWindowBand,
	readDressDeadLoads,
	readWallFrame
} from './index';

/** Fixed convex outline in ground-plane meters. */
export const courtyardOutline: readonly Vec2[] = [
	[0, 0],
	[12, 0],
	[12, 8],
	[0, 8]
];

/** Metric recipes for a roof, a wall band, a court tree and one physical load. */
export function example() {
	const wedge = buildRoofFaces('wedge', courtyardOutline, 6, 2);
	const dome = buildRoofFaces('dome', courtyardOutline, 6, 2);
	const wall = readWallFrame(courtyardOutline, 0);
	const windows = buildWindowBand(wall, { elevationM: 3, heightM: 2, ground: false, scale: 1 });
	const tree = buildCourtTree(courtyardOutline, [6, 4], 0);
	const loads = readDressDeadLoads([
		{ id: 'verge', host: 'main', load: { kind: 'area', areaM2: 12, densityKNPerM2: 0.5 } }
	]);
	return { wedge, dome, windows, tree, loads };
}
