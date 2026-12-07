import { shellStudyDefaults as defaults } from '../../../config/module-study';
import type { Vec2 } from '../../core/geometry';
import type { NodeExecutionContext } from '../../core/dataflow';
import { studyDraw } from './study-recipe';
import { bodyShellRanges } from '../../domain/module-body';

const siteId = 'shell-site';
const sides = ['east', 'north', 'west', 'south'] as const;
type Side = (typeof sides)[number];
const layouts = {
	slab: defaults.shellStudySlab,
	tower: defaults.shellStudyTower,
	block: defaults.shellStudyBlock
} as const;

/** Most storeys of any core layout. */
export const shellStudyStoreys = Math.max(
	...Object.values(layouts).map(([, , storeys]) => storeys)
);

export const shellCores = ['slab', 'tower', 'block'] as const;
export type ShellCore = (typeof shellCores)[number];

/** Inspector edits and test switches. Unset fields are drawn from the seed. */
export type ShellStudyParams = Readonly<{
	offsetM?: number;
	facets?: number;
	rimM?: number;
	yawDeg?: number;
	/** Uses the largest drawn yaw magnitude instead of a draw. */
	yawMax?: boolean;
	core?: ShellCore;
	/** Adds a guest body on the core roof, after the shell has captured the core. */
	guest?: boolean;
	/** Fewest and most wings, replacing the configured range for the same single draw. */
	wingRange?: readonly [number, number];
}>;

type Wing = Readonly<{ id: string; side: Side; cell: Vec2; storeys: number; fill: number }>;

function wingCell(side: Side, [x0, y0]: readonly number[], [w, d]: readonly number[]): Vec2 {
	const midX = x0 + Math.floor((w - 1) / 2);
	const midY = y0 + Math.floor((d - 1) / 2);
	if (side === 'east') return [x0 + w, midY];
	if (side === 'west') return [x0 - 1, midY];
	if (side === 'north') return [midX, y0 + d];
	return [midX, y0 - 1];
}

/** Draws the core layout and the shell choices in a fixed order, one stream per field. */
export function readShellChoices(context: NodeExecutionContext, params: ShellStudyParams) {
	const draw = (field: string, subject = siteId) => studyDraw(context, '1', field, subject);
	const core = params.core ?? draw('core').sample(shellCores)[0];
	const [w, d, storeys] = layouts[core];
	const [fewest, most] = params.wingRange ?? defaults.shellStudyWingCount;
	const count =
		fewest === most
			? fewest
			: draw('wing count').number({ min: fewest, max: most + 1, integer: true });
	const order = [...sides].sort().map((side) => ({
		side,
		key: count && count < sides.length ? draw('wing side', `wing-${side}`).number() : 0
	}));
	const chosen = order.toSorted((a, b) => a.key - b.key).slice(0, count);
	const origin = defaults.shellStudyOriginCell;
	const wings: Wing[] = sides
		.filter((side) => chosen.some((entry) => entry.side === side))
		.map((side) => {
			const [low, high] = defaults.shellStudyWingFill;
			const maxStoreys = Math.max(1, storeys - 1);
			return {
				id: `wing-${side}`,
				side,
				cell: wingCell(side, origin, [w, d]),
				storeys:
					maxStoreys === 1
						? 1
						: draw('storeys', `wing-${side}`).number({
								min: /* Exact arithmetic: first usable wing storey count. */ 1,
								max: maxStoreys + 1,
								integer: true
							}),
				fill: draw('fill', `wing-${side}`).number({ min: low, max: high })
			};
		});
	const facets = params.facets ?? draw('facet count').sample(defaults.shellStudyFacetChoices)[0];
	const offsetM =
		params.offsetM ??
		draw('shell clearance').number({
			min: bodyShellRanges.offsetM.min,
			max: bodyShellRanges.offsetM.max
		});
	const rimM =
		params.rimM ??
		draw('rim height').number({ min: bodyShellRanges.rimM.min, max: bodyShellRanges.rimM.max });
	const [yawLow, yawHigh] = defaults.shellStudyYawDeg;
	const yawDeg =
		params.yawDeg ??
		(params.yawMax ? yawHigh : drawYaw(draw('frame yaw').number(), yawLow, yawHigh));
	return { core, footprint: [w, d, storeys], wings, facets, offsetM, rimM, yawDeg };
}

function drawYaw(value: number, low: number, high: number) {
	const signed = value * 2 - 1;
	return Math.sign(signed) * (low + Math.abs(signed) * (high - low));
}

export type ShellChoices = ReturnType<typeof readShellChoices>;
