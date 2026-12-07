import type { InputPrimitive, InputSchema, InputValues } from '../params';

export type GuiAction = (() => void) | Readonly<{ label: string; run(): void }>;

type Key<S> = Extract<keyof S, string>;

export interface GuiTarget<S extends InputSchema = InputSchema, A extends string = never> {
	/** Stable identity of the logical target within the GUI. */
	id: string;
	/** Default label for the target's folder. */
	label: string;
	/** Reads the current schema. */
	schema(): S;
	/** Reads the canonical values in schema units. */
	read(): InputValues<S>;
	/** Applies a partial edit, with `final: true` by default. */
	set(patch: Partial<InputValues<S>>, options?: { final: boolean }): void;
	/** Registers a synchronous value or schema listener and returns its unsubscribe function. */
	subscribe(listener: () => void): () => void;
	/** Operations keyed by their target-local names. */
	actions: Readonly<Record<A, GuiAction>>;
}

export type GuiContainerChild = Readonly<{
	gui: GuiTarget<InputSchema, string>;
	implicit?: boolean;
}>;

export interface GuiContainer {
	/** Stable identity of the container. */
	id: string;
	/** Title for a GUI created from this container. */
	label: string;
	/** Reads the child targets in display order. */
	children(): readonly GuiContainerChild[];
	/** Registers a listener for child changes and returns its unsubscribe function. */
	subscribe(listener: () => void): () => void;
}

export type GuiSelection<S extends InputSchema = InputSchema> =
	{ readonly omit: readonly Key<S>[] } | Partial<Readonly<Record<keyof S, unknown>>>;

type ChoiceValue = string | number;

export type GuiActionData = Readonly<{
	id: string;
	dispatchId: string;
	label: string;
	disabled?: boolean;
}>;

type Field = InputSchema[string];
type NumericData = Pick<
	Extract<Field, { unit: string }>,
	'default' | 'min' | 'max' | 'step' | 'unit' | 'commit'
> &
	Readonly<{ kind: 'number'; value: number; displayValue: string }>;
type ChoiceData = Pick<Extract<Field, { kind: 'choice' }>, 'kind' | 'default' | 'options'> &
	Readonly<{ value: ChoiceValue }>;

export type GuiControlData = GuiActionData &
	Readonly<{ key: string; description?: string }> &
	(NumericData | ChoiceData | Readonly<{ kind: 'boolean'; value: boolean; default: boolean }>);

export type GuiFolderData = Readonly<{
	id: string;
	label: string;
	defaultOpen: boolean;
	controls: readonly GuiControlData[];
	actions: readonly GuiActionData[];
}>;

export type GuiSnapshot = Readonly<{ title?: string; folders: readonly GuiFolderData[] }>;

export interface GuiActionController {
	/** Overrides the label with text or a function evaluated on read. */
	name(label: string | (() => string)): this;
	/** Shows the entry when its binding is active and schema conditions allow it. */
	show(): this;
	/** Hides the entry and blocks its dispatch. */
	hide(): this;
	/** Enables dispatch for the entry. */
	enable(): this;
	/** Disables dispatch for the entry. */
	disable(): this;
}

export interface GuiController<
	V extends InputPrimitive = InputPrimitive
> extends GuiActionController {
	/** Replaces the callback for changed GUI edits, receiving the stored value. */
	onChange(callback: (value: V) => void): this;
	/** Replaces the callback for valid final GUI edits, including unchanged releases. */
	onFinishChange(callback: (value: V) => void): this;
}

export interface GuiChoiceController<
	V extends InputPrimitive = InputPrimitive
> extends GuiController<V> {
	/** Limits the choice to the given subset in schema order. */
	options(subset: readonly Extract<V, ChoiceValue>[]): this;
}

type Controller<S extends InputSchema, K extends Key<S>> = string extends keyof S
	? GuiChoiceController
	: S[K] extends { readonly kind: 'choice' }
		? GuiChoiceController<InputValues<S>[K]>
		: GuiController<InputValues<S>[K]>;

export interface GuiFolder {
	/** Binds one schema key and returns its controller. */
	add<S extends InputSchema, K extends Key<S>>(target: GuiTarget<S>, key: K): Controller<S, K>;
	/** Binds a target action by key and reuses an existing binding in this folder. */
	addAction<A extends string>(
		target: GuiTarget<InputSchema, A>,
		key: NoInfer<A>
	): GuiActionController;
	/** Adds a new inline action to this folder. */
	addAction(label: string, run: () => void): GuiActionController;
}

export interface Gui extends GuiFolder {
	/** Binds one schema key and returns its controller. */
	add<S extends InputSchema, K extends Key<S>>(target: GuiTarget<S>, key: K): Controller<S, K>;
	/** Adds schema fields by selection. Selection objects ignore their values. Use target.set() to write values. */
	add<S extends InputSchema>(target: GuiTarget<S>, selection?: GuiSelection<NoInfer<S>>): this;
	/** Creates or reuses a manual folder by label. */
	addFolder(label: string, options?: { open?: boolean }): GuiFolder;
	/** Looks up the controller for a target key and retains its original kind. */
	controller<S extends InputSchema, K extends Key<S>>(
		target: GuiTarget<S>,
		key: K
	): Controller<S, K> | undefined;
	/** Returns detached data for the currently visible entries. */
	read(): GuiSnapshot;
	/** Registers a snapshot listener and returns its unsubscribe function. */
	subscribe(listener: () => void): () => void;
	/** Applies a valid edit using the dispatch ID of the active field. */
	input(dispatchId: string, value: unknown, final: boolean): void;
	/** Runs the visible, enabled action matching the dispatch ID. */
	trigger(dispatchId: string): void;
	/** Ends subscriptions and invalidates outstanding dispatch IDs. */
	delete(): void;
}

export type Target = GuiTarget<InputSchema, string>;
export type Folder = { id: string; label: string; defaultOpen: boolean };
