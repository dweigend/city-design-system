import type { GraphEvaluation } from '../../core/dataflow';
import type {
	branchingVegetationOp,
	digestAndFruitOp,
	rootDownOp,
	subsurfaceSiteOp,
	surfaceColonizationOp
} from '../architecture-graph';
import { faces } from './subsurface-fixture-example';

type Success<T extends { run: (...args: never[]) => unknown }> = Extract<
	ReturnType<T['run']>,
	{ ok: true }
>;
type Published<T extends { run: (...args: never[]) => unknown }> =
	Success<T> extends { value: infer V } ? V : never;

export function readSubsurfaceStudyModel({ nodes }: GraphEvaluation) {
	const { site: surveyed } = nodes['subsurface-site'] as Published<typeof subsurfaceSiteOp>;
	const digested = nodes['digest-and-fruit'] as Published<typeof digestAndFruitOp>;
	const site = digested.site ?? { ...surveyed, passports: digested.passports };
	const { cores } = nodes['root-down'] as Published<typeof rootDownOp>;
	const { plants } = nodes['branching-vegetation'] as Published<typeof branchingVegetationOp>;
	const { patches } = nodes['surface-colonization'] as Published<typeof surfaceColonizationOp>;
	return { site, cores, plants, patches, faces };
}
