import type { Gui, GuiAction, GuiTarget } from '$lib/core/gui';
import type { InputSchema } from '$lib/core/params';
import type { InspectorGroup } from '$lib/ui/inspector';
import type { createSession } from './session';
import type { Input } from './types';

type TargetOptions<A extends string> = Pick<GuiTarget, 'id' | 'label'> & {
	actions?: Readonly<Record<A, GuiAction>>;
	write?: (patch: Partial<Input>, merged: Input, final: boolean) => void;
};

/** Binds the current schema and values. Writes merge defined patch values into the latest snapshot. */
export function createSessionTarget<A extends string = never>(
	session: ReturnType<typeof createSession>,
	{ id, label, actions, write }: TargetOptions<A>
): GuiTarget<InputSchema, A> {
	return {
		id,
		label,
		schema: () => session.snapshot.inputs,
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

/** Turns a detached GUI read into inspector groups bound to the current dispatch IDs. */
export function readInspectorGroups(
	gui: Gui,
	{ showUnits = true, showFormattedValues = true } = {}
): InspectorGroup[] {
	return gui.read().folders.map(({ id, label, controls, actions }) => ({
		id,
		label,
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
