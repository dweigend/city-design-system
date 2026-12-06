import type { PlaneRule } from './plane-joints';

/** Each convex part stands on a foot at the centre of its foundation cap. It branches to the
 * edge midpoints on the next plane, then to the corners and rises as a box. */
export const tree: PlaneRule = {
	plane: (_level, aboveBase) => (aboveBase === 0 ? 'foot' : aboveBase === 1 ? 'medial' : 'plan')
};
