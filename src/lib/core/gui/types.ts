import type { InputPrimitive, InputSchema, InputValues } from '../params';

export type GuiAction = (() => void) | Readonly<{ label: string; run(): void }>;

type Key<S> = Extract<keyof S, string>;

export interface GuiTarget<S extends InputSchema = InputSchema, A extends string = never> {
	id: string;
	label: string;
	schema(): S;
	read(): InputValues<S>;
	set(patch: Partial<InputValues<S>>, options?: { final: boolean }): void;
	subscribe(listener: () => void): () => void;
	actions: Readonly<Record<A, GuiAction>>;
}

export type GuiContainerChild = Readonly<{
	gui: GuiTarget<InputSchema, string>;
	implicit?: boolean;
}>;

export interface GuiContainer {
	id: string;
	label: string;
	children(): readonly GuiContainerChild[];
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
	name(label: string | (() => string)): this;
	show(): this;
	hide(): this;
	enable(): this;
	disable(): this;
}

export interface GuiController<
	V extends InputPrimitive = InputPrimitive
> extends GuiActionController {
	onChange(callback: (value: V) => void): this;
	onFinishChange(callback: (value: V) => void): this;
}

export interface GuiChoiceController<
	V extends InputPrimitive = InputPrimitive
> extends GuiController<V> {
	options(subset: readonly Extract<V, ChoiceValue>[]): this;
}

type Controller<S extends InputSchema, K extends Key<S>> = string extends keyof S
	? GuiChoiceController
	: S[K] extends { readonly kind: 'choice' }
		? GuiChoiceController<InputValues<S>[K]>
		: GuiController<InputValues<S>[K]>;

export interface GuiFolder {
	add<S extends InputSchema, K extends Key<S>>(target: GuiTarget<S>, key: K): Controller<S, K>;
	addAction<A extends string>(
		target: GuiTarget<InputSchema, A>,
		key: NoInfer<A>
	): GuiActionController;
	addAction(label: string, run: () => void): GuiActionController;
}

export interface Gui extends GuiFolder {
	add<S extends InputSchema, K extends Key<S>>(target: GuiTarget<S>, key: K): Controller<S, K>;
	add<S extends InputSchema>(target: GuiTarget<S>, selection?: GuiSelection<NoInfer<S>>): this;
	addFolder(label: string, options?: { open?: boolean }): GuiFolder;
	controller<S extends InputSchema, K extends Key<S>>(
		target: GuiTarget<S>,
		key: K
	): Controller<S, K> | undefined;
	read(): GuiSnapshot;
	subscribe(listener: () => void): () => void;
	input(dispatchId: string, value: unknown, final: boolean): void;
	trigger(dispatchId: string): void;
	delete(): void;
}

export type Target = GuiTarget<InputSchema, string>;
export type Folder = { id: string; label: string; defaultOpen: boolean };
