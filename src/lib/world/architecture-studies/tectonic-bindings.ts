import { readGraphInputRevision, type GraphInputs } from '../../core/dataflow';
import type { Occupancy } from '../../domain/module-body';
import type { ConnectionSpec } from '../../domain/module-connection';
import type { TectonicPlan } from './tectonic-site';

export type TectonicBindings = Readonly<{
	plan?: TectonicPlan;
	occupancy?: Occupancy;
	placed?: readonly ConnectionSpec[];
}>;

/** Binds a carrier, occupancy and placements by value, preserving map iteration order. */
export function readTectonicBindings(bindings: TectonicBindings): GraphInputs {
	return Object.fromEntries(
		Object.entries(bindings).map(([id, value]) => [
			id,
			{ value, revision: readGraphInputRevision(value) }
		])
	);
}
