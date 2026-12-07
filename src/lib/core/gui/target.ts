import { defineInput, resolveInput, type InputSchema, type InputValues } from '../params';
import type { GuiAction, GuiTarget } from './types';

let objectCount = 0;

/** Wraps a fixed schema and local values. Values use schema units, bounds and defaults.
 * Validates and detaches the schema. Reads are detached. Changed writes notify synchronously. Invalid inputs follow resolveInput.
 * Omitted IDs are unique in creation order and the default label is Parameters.
 */
export function createObjectTarget<const S extends InputSchema, A extends string = never>(
	schema: S,
	initial?: Partial<InputValues<NoInfer<S>>>,
	options?: { id?: string; label?: string; actions?: Readonly<Record<A, GuiAction>> }
): GuiTarget<S, A> {
	// Validation and detachment preserve the keys and literal field values of the input schema.
	const definition = defineInput(schema) as S;
	let values = resolveInput(definition, initial);
	const listeners = new Set<() => void>();
	return {
		id: options?.id ?? `object-${++objectCount}`,
		label: options?.label ?? 'Parameters',
		schema: () => definition,
		read: () => ({ ...values }),
		set(patch) {
			const next = resolveInput(definition, { ...values, ...patch });
			if (Object.keys(next).every((key) => Object.is(next[key], values[key]))) return;
			values = next;
			for (const listener of [...listeners]) listener();
		},
		subscribe(fn) {
			listeners.add(fn);
			return () => {
				listeners.delete(fn);
			};
		},
		// With no actions supplied, the inferred action key type defaults to never.
		actions: options?.actions ?? ({} as Readonly<Record<A, GuiAction>>)
	};
}
