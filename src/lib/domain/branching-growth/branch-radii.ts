import type { Branch } from './branch-graph';

const zero = /* Exact arithmetic: initial leaf area and child count. */ 0;
const area = (radius: number) => Math.PI * radius * radius;

type BranchSection = Pick<Branch, 'id' | 'parentId' | 'radius'>;

function readPendingSections(branches: readonly BranchSection[]) {
	const pending = new Map<string, { branch: BranchSection; sumM2: number; children: number }>();
	for (const branch of branches) {
		if (pending.has(branch.id) || !Number.isFinite(branch.radius) || branch.radius <= 0)
			throw new RangeError(`Invalid or duplicated branch section ${branch.id}`);
		pending.set(branch.id, { branch, sumM2: zero, children: zero });
	}
	for (const { parentId } of branches) {
		if (parentId === null) continue;
		const parent = pending.get(parentId);
		if (!parent) throw new RangeError(`Missing parent section ${parentId}`);
		parent.children++;
	}
	return pending;
}

export function readBranchRadii(
	branches: readonly BranchSection[],
	loadAreaM2: ReadonlyMap<string, number> = new Map()
) {
	const pending = readPendingSections(branches);
	const leaves = [...pending.values()].filter(({ children }) => children === 0);
	const radii = new Map<string, number>();
	while (leaves.length > 0) {
		const { branch, sumM2 } = leaves[leaves.length - 1];
		leaves.length--;
		const load = loadAreaM2.get(branch.id) ?? 0;
		if (!Number.isFinite(load) || load < 0) throw new RangeError('Invalid branch load area');
		const radius = Math.max(branch.radius, Math.sqrt((sumM2 + load) / Math.PI));
		radii.set(branch.id, radius);
		const parent = branch.parentId === null ? undefined : pending.get(branch.parentId);
		if (!parent) continue;
		parent.sumM2 += area(radius);
		parent.children--;
		if (parent.children === 0) leaves.push(parent);
	}
	if (radii.size !== branches.length)
		throw new RangeError('Branch sections contain a parent cycle');
	return radii;
}
