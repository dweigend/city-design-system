import { bounds, interpolation, type Bounds3, type Vec3 } from '../../core/geometry';
import { readRotation } from './body-transform';
import type { HouseBuildContext, HouseDocument } from './contract';

export type BodySite = Readonly<{
	center: Vec3;
	extent: Bounds3;
	yaw: number;
	datumZ: number;
	storyHeightM: number;
}>;

export function readBodySite({ site }: HouseDocument, context: HouseBuildContext): BodySite {
	const { datumZ, levelHeightM: storyHeightM } = context.lattice;
	const yaw = site.kind === 'polygon' ? (site.rotate ?? 0) : 0;
	const unturn = readRotation({ yaw: -yaw });
	const selected = new Set(context.siteCells);
	const points = context.addressSpace.cells.flatMap(({ id, faces }) =>
		selected.has(id) ? faces.flatMap(({ loop }) => loop) : []
	);
	const extent = bounds(points.map(unturn));
	if (!extent) throw new RangeError('A house body phase requires addressed site cells');
	const [east, north] = readRotation({ yaw })(
		interpolation(extent.min, extent.max, /* Exact arithmetic: midpoint of the site bounds. */ 0.5)
	);
	return { extent, center: [east, north, datumZ], yaw, datumZ, storyHeightM };
}
