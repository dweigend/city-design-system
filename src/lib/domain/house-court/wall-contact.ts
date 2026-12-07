import { defaults } from '../../../config/house-court';
import { readExposedWall, type AdjoiningWall, type WallFrame } from '../house-dress';

export type { AdjoiningWall } from '../house-dress';
export type { WallRectangle as WallRect } from '../house-dress';

export function exposedWall(
	adjoining: readonly AdjoiningWall[],
	wall: WallFrame,
	bottom: number,
	top: number
) {
	return readExposedWall(adjoining, wall, bottom, top, defaults.faceToleranceM);
}
