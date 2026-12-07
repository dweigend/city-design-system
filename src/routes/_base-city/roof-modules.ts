import { bounds, isConvexCounterclockwise, type Vec2 } from '../../lib/core/geometry';
import { encodeKey } from '../../lib/core/ref';
import {
	buildFreeBody,
	readModulePassport,
	type ModulePassportRegister
} from '../../lib/domain/module-body';

export const roofModuleId = (portal: string, cell: string) => encodeKey([portal, cell, 'roof']);

/** Resolves only roof cells named in the city passport register. */
export function readRoofModule(
	portal: string,
	cell: string,
	footprint: readonly Vec2[],
	baseZ: number,
	topZ: number,
	passports?: ModulePassportRegister
) {
	const id = roofModuleId(portal, cell);
	const passport = readModulePassport({ passport: passports }, id);
	const extent = passport && bounds(footprint.map(([x, y]) => [x, y, baseZ]));
	if (!extent) return;
	const [x0, y0] = extent.min;
	const width = extent.max[0] - x0;
	const depth = extent.max[1] - y0;
	const profile = footprint.map(([x, y]): Vec2 => [(x - x0) / width, (y - y0) / depth]);
	return buildFreeBody({
		body: id,
		frame: 'world',
		originM: [x0, y0, baseZ],
		sizeM: [width, depth, topZ - baseZ],
		profile: isConvexCounterclockwise(profile)
			? profile
			: [profile[0], ...profile.slice(1).reverse()],
		bearing: 'attached',
		passport
	});
}
