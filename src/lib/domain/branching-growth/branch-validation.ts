import { defaults } from '../../../config/branching-growth';
import { branchArchetypes, type BranchSpec } from './branch-spec';

export function validateSpec(spec: BranchSpec): number {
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
	if (!branchArchetypes.includes(spec.archetype)) {
		throw Object.assign(new TypeError('Expected a supported plant archetype'), {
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
