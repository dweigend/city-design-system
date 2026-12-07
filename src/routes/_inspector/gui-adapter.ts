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

const guiSubscribers = new WeakMap<Gui, () => void>();

/** Reactively reads detached inspector groups bound to the current dispatch IDs. */
export function readInspectorGroups(
	gui: Gui,
	{ showUnits = true, showFormattedValues = true } = {}
): InspectorGroup[] {
	let subscribe = guiSubscribers.get(gui);
	if (!subscribe) {
		subscribe = createSubscriber((update) => gui.subscribe(update));
		guiSubscribers.set(gui, subscribe);
	}
	subscribe();
	return gui.read().folders.map(({ id, label, defaultOpen, controls, actions }) => ({
		id,
		label,
		defaultOpen,
		controls: controls.map((control) => {
			const { dispatchId, kind } = control;
			const onChange = (value: Input[string]) => gui.input(dispatchId, value, kind !== 'number');
			if (kind === 'number') {
				return {
					...control,
					unit: showUnits ? control.unit : undefined,
					displayValue: showFormattedValues ? control.displayValue : undefined,
					onChange,
					onCommit: (value: number) => gui.input(dispatchId, value, true)
				};
			}
			return { ...control, onChange };
		}),
		actions: actions.map(({ id, label, disabled, dispatchId }) => ({
			id,
			label,
			disabled,
			onClick: () => gui.trigger(dispatchId)
		}))
	}));
}
