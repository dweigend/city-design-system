import type { Gui, GuiAction, GuiTarget } from '$lib/core/gui';
import type { InputSchema } from '$lib/core/params';
import type { InspectorGroup } from '$lib/ui/inspector';
import { createSubscriber } from 'svelte/reactivity';
import type { createSession } from './session';
import type { Input } from './types';
type TargetOptions<A extends string> = Pick<GuiTarget, 'id' | 'label'> & {
	actions?: Readonly<Record<A, GuiAction>>;
	schema?: () => InputSchema;
	write?: (patch: Partial<Input>, merged: Input, final: boolean) => void;
};

/** Binds the session's current schema and values. A route may supply a schema projection.
 * Writes merge defined patch values into the latest snapshot.
 */
export function createSessionTarget<A extends string = never>(
	session: ReturnType<typeof createSession>,
	{ id, label, actions, schema = () => session.snapshot.inputs, write }: TargetOptions<A>
): GuiTarget<InputSchema, A> {
	return {
		id,
		label,
		schema,
		read: () => session.snapshot.input,
		set(patch, options) {
			const merged = { ...session.snapshot.input };
			for (const [key, value] of Object.entries(patch)) {
				if (value !== undefined) merged[key] = value;
			}
			if (write) write(patch, merged, options?.final ?? true);
			else session.setInput(merged);
		},
		subscribe: session.subscribe,
		// With no actions, the inferred action key type defaults to never.
		actions: actions ?? ({} as Readonly<Record<A, GuiAction>>)
	};
}

export function rerollSeed(target: GuiTarget, nextSeed: (seed: number) => number) {
	const seed = target.read().seed;
	if (typeof seed !== 'number') return;
	target.set({ seed: nextSeed(seed) });
	const result = target.read().seed;
	return typeof result === 'number' ? result : undefined;
}

const guiSubscribers = new WeakMap<Gui, () => void>();

/** Reactively reads detached inspector groups bound to the current dispatch IDs. */
export function readInspectorGroups(
	gui: Gui,
	{ showUnits = true, showFormattedValues = true } = {}
): InspectorGroup[] {
	if (!guiSubscribers.has(gui))
		guiSubscribers.set(
			gui,
			createSubscriber((update) => gui.subscribe(update))
		);
	guiSubscribers.get(gui)?.();
	return gui.read().folders.map(({ controls, actions, ...folder }) => ({
		...folder,
		controls: controls.map((control) => {
			const { dispatchId, kind } = control;
			const send = (final: boolean, value: Input[string]) => gui.input(dispatchId, value, final);
			const onChange = send.bind(undefined, kind !== 'number');
			if (kind !== 'number') return { ...control, onChange };
			return {
				...control,
				onChange,
				unit: showUnits ? control.unit : undefined,
				displayValue: showFormattedValues ? control.displayValue : undefined,
				onCommit: send.bind(undefined, true)
			};
		}),
		actions: actions.map(({ dispatchId, ...action }) => ({
			...action,
			onClick: () => gui.trigger(dispatchId)
		}))
	}));
}

// A domain group called "code" has a different accordion ID from the editor (#351).
export const codeSection = 'shell:code';
export const groupSection = (id: string) => `group:${id}`;
export function readOpenSections(values: readonly string[]) {
	const sections = values.filter((value) => value !== codeSection);
	return { sections, codeOpen: sections.length !== values.length };
}
export function writeOpenSections(sections: readonly string[], codeOpen: boolean): string[] {
	return codeOpen ? [...sections, codeSection] : [...sections];
}
