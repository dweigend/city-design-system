import { defaults } from '../../../config/branching-growth';
import { sum, type Vec3 } from '../../core/geometry';
import type { Random } from '../../core/random';

export const branchOrigin: Vec3 = /* Exact arithmetic: the ground-plane origin. */ [0, 0, 0];
const fullTurn = /* Exact arithmetic: a full turn in radians. */ 2 * Math.PI;
const minimumRadius = defaults.branchingMinimumDiameter / 2;

export type BranchRole = 'trunk' | 'canopy' | 'root';

export type BranchSpec = Readonly<{
	id: string;
	archetype: 'tree' | 'shrub';
	size: number;
	generations?: number;
}>;

export type Branch = Readonly<{
	id: string;
	parentId: string | null;
	role: BranchRole;
	points: readonly [Vec3, Vec3, Vec3];
	radius: number;
}>;

export type BranchGraph = Readonly<{
	version: 'branching-growth/1';
	id: string;
	archetype: BranchSpec['archetype'];
	branches: readonly Branch[];
}>;

type AxisRule = Readonly<{
	role: BranchRole;
	count: number;
	length: number;
	radius: number;
	inclination: number;
}>;

function validateSpec(spec: BranchSpec): number {
	if (spec === null || typeof spec !== 'object' || Array.isArray(spec)) {
		throw Object.assign(new TypeError('Expected a branching specification'), {
			code: 'invalid-branch-spec'
		});
	}
	if (typeof spec.id !== 'string' || spec.id.trim().length === 0) {
		throw Object.assign(new TypeError('Expected a nonblank plant id'), {
			code: 'invalid-branch-id'
		});
	}
	if (spec.archetype !== 'tree' && spec.archetype !== 'shrub') {
		throw Object.assign(new TypeError('Expected tree or shrub'), {
			code: 'invalid-branch-archetype'
		});
	}
	return validateDimensions(spec.size, spec.generations);
}

function validateDimensions(
	size: number,
	generations: number = defaults.branchingDefaultGenerations
): number {
	const [min, max] = defaults.branchingSizeRange;
	if (!Number.isFinite(size) || size < min || size > max) {
		throw Object.assign(new RangeError(`Expected nominal shoot length in [${min}, ${max}] m`), {
			code: 'invalid-branch-size'
		});
	}
	if (
		!Number.isInteger(generations) ||
		generations < 1 ||
		generations > defaults.branchingMaximumGenerations
	) {
		throw Object.assign(new RangeError('Branch generation count is outside its supported range'), {
			code: 'invalid-branch-generations'
		});
	}
	return generations;
}

function primaryRules(spec: BranchSpec): readonly AxisRule[] {
	const isTree = spec.archetype === 'tree';
	const rootLength = spec.size * defaults.branchingPrimaryRootLengthRatio;
	return [
		{
			role: 'trunk',
			count: isTree ? 1 : defaults.shrubShootCount,
			length: spec.size,
			radius: spec.size * defaults.branchingPrimaryRadiusRatio,
			inclination: isTree ? defaults.treeShootInclination : defaults.shrubShootInclination
		},
		{
			role: 'root',
			count: defaults.branchingPrimaryRootCount,
			length: rootLength,
			radius: rootLength * defaults.branchingPrimaryRadiusRatio,
			inclination: defaults.branchingRootInclination
		}
	];
}

function offshootRule(rule: AxisRule): AxisRule {
	const role = rule.role === 'root' ? 'root' : 'canopy';
	return {
		role,
		count: defaults.branchingChildCount,
		length: rule.length * defaults.branchingChildLengthRatio,
		radius: rule.radius * defaults.branchingChildRadiusRatio,
		inclination:
			role === 'root' ? defaults.branchingRootInclination : defaults.branchingCanopyInclination
	};
}

function axisPoints(base: Vec3, rule: AxisRule, heading: number, rng: Random): Branch['points'] {
	const [min, max] = defaults.branchingLengthVariation;
	const halfLength = (rule.length * rng.number({ min, max })) / 2;
	const lateral = halfLength * Math.sin(rule.inclination);
	const rise = halfLength * Math.cos(rule.inclination);
	const z = rule.role === 'root' ? -rise : rise;
	const endHeading = heading + defaults.branchingBend;
	const midpoint = sum(base, [lateral * Math.cos(heading), lateral * Math.sin(heading), z]);
	const end = sum(midpoint, [lateral * Math.cos(endHeading), lateral * Math.sin(endHeading), z]);
	return [base, midpoint, end];
}

function growAxes(
	rule: AxisRule,
	base: Vec3,
	heading: number,
	forksLeft: number,
	parent: Branch | null,
	output: Branch[],
	rng: Random
): void {
	const path = parent?.id ?? '';
	const fanWidth =
		parent === null || parent.role === 'trunk' ? fullTurn : defaults.branchingFanWidth;
	for (let index = 0; index < rule.count; index++) {
		const turn = ((index + rng.number()) / rule.count - 0.5) * fanWidth;
		const direction = heading + turn;
		const points = axisPoints(base, rule, direction, rng);
		const branch: Branch = {
			id: `${path}/${rule.role}/${index}`,
			parentId: parent?.id ?? null,
			role: rule.role,
			radius: Math.max(minimumRadius, rule.radius),
			points
		};
		output.push(branch);
		if (forksLeft > 0) {
			growAxes(
				offshootRule(rule),
				points[2],
				direction + defaults.branchingBend,
				forksLeft - 1,
				branch,
				output,
				rng
			);
		}
	}
}

export function buildBranchGraph(spec: BranchSpec, rng: Random): BranchGraph {
	const generations = validateSpec(spec);
	const branches: Branch[] = [];
	const base: Vec3 = [...branchOrigin];
	for (const rule of primaryRules(spec)) {
		growAxes(
			rule,
			base,
			/* Exact arithmetic: azimuth reference. */ 0,
			generations,
			null,
			branches,
			rng
		);
	}
	return { version: 'branching-growth/1', id: spec.id, archetype: spec.archetype, branches };
}
