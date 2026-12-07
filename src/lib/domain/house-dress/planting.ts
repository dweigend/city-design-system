import { defaults } from '../../../config/house-dress';
import { readVertexMean, type Vec2 } from '../../core/geometry';
import { inradius, rounded } from './profiles';
import { dome } from './roofs';
import { buildSquareBar, type DressFaces } from './solids';
import type { DressBox, WallFrame } from './wall';

const {
	capShareRatio,
	organicPlanterM,
	treeTrunkM,
	treeHeightM,
	treeCrownM,
	entranceCanopySizeM,
	entranceCanopyHeightM
} = defaults;

export type CourtTree = Readonly<{ trunk: () => DressFaces; crown: () => DressFaces }>;

export function buildCourtTree(outline: readonly Vec2[], elevationM: number): CourtTree {
	const [east, north] = readVertexMean(outline);
	const crown = Math.min(treeCrownM, inradius(outline) * capShareRatio);
	const crownPlan = rounded(outline, inradius(outline) - crown, crown * capShareRatio);
	return {
		trunk: () =>
			buildSquareBar(
				[east, north, elevationM],
				[east, north, elevationM + treeHeightM - crown / 2],
				treeTrunkM
			),
		crown: () => dome(crownPlan, elevationM + treeHeightM - crown, crown)
	};
}

export function buildRoofCap(
	outline: readonly Vec2[],
	elevationM: number,
	riseM: number
): DressFaces {
	const radius = inradius(outline) * capShareRatio;
	const base = elevationM + riseM * (1 - capShareRatio);
	return dome(
		rounded(outline, inradius(outline) - radius, radius * capShareRatio),
		base,
		riseM * capShareRatio + organicPlanterM
	);
}

export function buildEntranceCanopy(wall: WallFrame, elevationM: number, gapM: number): DressBox {
	const [width, projection, thickness] = entranceCanopySizeM;
	const [east, north] = wall.at(1 / 2, projection / 2 - gapM);
	return {
		center: [east, north, elevationM + entranceCanopyHeightM + thickness / 2],
		size: [Math.min(width, wall.length), projection, thickness],
		rotation: wall.rotation
	};
}
