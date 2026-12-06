import { shellStudyDefaults } from '../../../config/module-study';
import { readLoopAreaVector, unitVector, type Vec3 } from '../../../lib/core/geometry';
import type { BodyModelGeometry } from '../../../lib/world/architecture-graph';

export {
	pierceCores,
	pierceSelections,
	readPierceStudy,
	type PierceCore,
	type PierceSelection,
	type PierceStudyParams,
	type PierceGuest
} from '../../../lib/world/architecture-studies';

const quarterTurn = /* Exact arithmetic: a quarter turn in radians. */ Math.PI / 2;
const quarterTurns = /* Exact arithmetic: the four corners of the study plan. */ 4;

/** The horizontal direction from the study centre toward a camera at this bearing. */
const towardCamera = (bearing: number) => [Math.sin(bearing), -Math.cos(bearing)] as const;

/** How squarely the actual shell exits turn toward a camera at this bearing. */
function readExposure(normals: readonly Vec3[], bearing: number) {
	const [x, y] = towardCamera(bearing);
	const facing = normals.map(([nx, ny]) => nx * x + ny * y);
	return { seen: facing.filter((dot) => dot > 0).length, sum: facing.reduce((a, b) => a + b, 0) };
}

/** The study bearing turned by whole quarter turns to the corner that shows the most piercing
 * guests from the front, so their protrusion reads (#300). The camera scores the exit plates, which can turn away from the core's anchor faces. With no piercing guest the study keeps its own corner. */
export function readPierceBearing({ openings }: Pick<BodyModelGeometry, 'openings'>): number {
	const piercing = openings.flatMap(({ kind, rimM }) =>
		kind === 'pierce' ? [unitVector(readLoopAreaVector(rimM))] : []
	);
	const base: number = shellStudyDefaults.shellStudyBearingRad;
	let best = { bearing: base, ...readExposure(piercing, base) };
	for (let turn = 1; turn < quarterTurns; turn++) {
		const bearing = base + turn * quarterTurn;
		const exposure = readExposure(piercing, bearing);
		if (exposure.seen > best.seen || (exposure.seen === best.seen && exposure.sum > best.sum))
			best = { bearing, ...exposure };
	}
	return best.bearing;
}
