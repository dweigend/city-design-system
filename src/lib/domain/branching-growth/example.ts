import { Random } from '../../core/random';
import {
	buildBranchGraph,
	buildBranchObject,
	buildSurfaceColonization,
	readSubsurfaceLines,
	type SurfaceSample
} from './index';

/** One tree, one shrub and a small wall with a dry edge. */
export function example() {
	const rng = Random.create({ seed: 314 });
	const tree = buildBranchGraph({ id: 'tree', archetype: 'tree', size: 6 }, rng.derive('tree'));
	const shrub = buildBranchGraph({ id: 'shrub', archetype: 'shrub', size: 1 }, rng.derive('shrub'));
	const environment = { light: 1, moisture: 1, exposure: 0 };
	const samples: readonly SurfaceSample[] = [
		{ id: 'base', position: [0, 0, 0], neighborIds: ['seam'], ...environment },
		{ id: 'seam', position: [0, 0, 0.1], neighborIds: ['base', 'edge'], ...environment },
		{ id: 'edge', position: [0, 0, 0.2], neighborIds: ['seam'], ...environment, moisture: 0 }
	];
	return {
		tree,
		shrub,
		object: buildBranchObject(tree),
		lines: readSubsurfaceLines(tree),
		surface: buildSurfaceColonization(['base'], samples, { stepBudget: 40 }, rng.derive('wall'))
	};
}

if (import.meta.main) {
	const { tree, shrub, object, lines, surface } = example();
	console.log({
		treeBranches: tree.branches.length,
		shrubBranches: shrub.branches.length,
		objectParts: object.parts.length,
		rootLines: lines.length,
		surfaceParticles: surface.particles.length,
		surfaceTermination: surface.termination
	});
}
