/** Module: Binds parameter targets to a headless GUI with detached reads and edit dispatch. */
import type { InputSchema } from '../params';
import { createGuiModel } from './model';
import type { Gui, GuiContainer, GuiSelection, GuiTarget } from './types';

export type {
	/** Live GUI with detached reads and dispatch scoped to this instance. */
	Gui,
	/** A named operation, or an operation whose key supplies its label. */
	GuiAction,
	/** Chainable label, visibility and interaction settings for an action. */
	GuiActionController,
	/** Detached action metadata. Use its dispatch ID to trigger the operation. */
	GuiActionData,
	/** Filters the current schema options by value. For a wide schema, non-choice fields throw TypeError. */
	GuiChoiceController,
	/** Supplies ordered child targets and notifies subscribers when membership changes. */
	GuiContainer,
	/** A child target and whether its folder starts collapsed. */
	GuiContainerChild,
	/** Detached field metadata with its canonical value in schema units. */
	GuiControlData,
	/** Chainable field settings with callbacks for GUI edits in schema units. */
	GuiController,
	/** Binds individual fields and actions to a top-level folder. */
	GuiFolder,
	/** A top-level folder with visible entries and its initial open state. */
	GuiFolderData,
	/** Keys to bind, or keys to omit. Values of a selection object are ignored. Use target.set(). */
	GuiSelection,
	/** Detached plain data for rendering. Empty folders are omitted. */
	GuiSnapshot,
	/** Owns schema, canonical values and actions. Notify subscribers synchronously after a change. */
	GuiTarget
} from './types';
/** Creates a local target backed by normalized values in schema units. */
export { createObjectTarget } from './target';

/** Creates an empty GUI with an optional title. Selection objects ignore their values. Use target.set() to write values. */
export function createGui(options?: { title?: string }): Gui;
/** Creates a live GUI bound to a target, with all fields selected by default.
 * Selection objects ignore their values. Use target.set() to write values.
 */
export function createGui<S extends InputSchema>(
	target: GuiTarget<S>,
	selection?: GuiSelection<NoInfer<S>>
): Gui;
/** Creates a live GUI with one folder per child. Explicit children start open.
 * Selection objects ignore their values. Use target.set() to write values.
 */
export function createGui(container: GuiContainer): Gui;
/** Creates a live GUI. Selection objects ignore their values. Use target.set() to write values. */
export function createGui(
	source: GuiTarget<InputSchema, string> | GuiContainer | { title?: string } = {},
	selection?: object
): Gui {
	return createGuiModel(source, selection);
}
