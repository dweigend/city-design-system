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
type AnyTarget = GuiTarget<InputSchema, string>;
export type GuiContainerChild = Readonly<{ gui: AnyTarget; implicit?: boolean }>;
export interface GuiContainer extends Pick<GuiTarget, 'id' | 'label' | 'subscribe'> {
	children(): readonly GuiContainerChild[];
}
export type GuiSelection<S extends InputSchema = InputSchema> =
	{ readonly omit: readonly Key<S>[] } | Partial<Readonly<Record<keyof S, unknown>>>;
type Value = InputPrimitive;
type ChoiceValue = string | number;
type Labelled = Readonly<{ id: string; label: string }>;
export type GuiActionData = Labelled & Readonly<{ dispatchId: string; disabled?: boolean }>;
type Field = InputSchema[string];
type Numeric = Extract<Field, { unit: string }>;
type Choice = Extract<Field, { kind: 'choice' }>;
type NumericData = Pick<Numeric, 'default' | 'min' | 'max' | 'step' | 'unit' | 'commit'> &
	Readonly<{ kind: 'number'; value: number; displayValue: string }>;
type ChoiceData = Pick<Choice, 'kind' | 'default' | 'options'> & Readonly<{ value: ChoiceValue }>;
type BooleanData = Readonly<{ kind: 'boolean'; value: boolean; default: boolean }>;
export type GuiControlData = GuiActionData &
	Readonly<{ key: string; description?: string }> &
	(NumericData | ChoiceData | BooleanData);

export type GuiFolderData = Labelled &
	Readonly<{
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
export interface GuiController<V extends Value = Value> extends GuiActionController {
	onChange(callback: (value: V) => void): this;
	onFinishChange(callback: (value: V) => void): this;
}
export interface GuiChoiceController<V extends Value = Value> extends GuiController<V> {
	options(subset: readonly Extract<V, ChoiceValue>[]): this;
}
type Controller<S extends InputSchema, K extends Key<S>> = string extends keyof S
	? GuiChoiceController
	: S[K] extends { readonly kind: 'choice' }
		? GuiChoiceController<InputValues<S>[K]>
		: GuiController<InputValues<S>[K]>;
type Add = <S extends InputSchema, K extends Key<S>>(
	target: GuiTarget<S>,
	key: K
) => Controller<S, K>;
type ActionTarget<A extends string> = GuiTarget<InputSchema, A>;
type Lookup<S extends InputSchema, K extends Key<S>> = Controller<S, K> | undefined;
export interface GuiFolder {
	add: Add;
	addAction<A extends string>(target: ActionTarget<A>, key: NoInfer<A>): GuiActionController;
	addAction(label: string, run: () => void): GuiActionController;
}
export interface Gui extends GuiFolder {
	add: Add &
		(<S extends InputSchema>(target: GuiTarget<S>, selection?: GuiSelection<NoInfer<S>>) => this);
	addFolder(label: string, options?: { open?: boolean }): GuiFolder;
	controller<S extends InputSchema, K extends Key<S>>(target: GuiTarget<S>, key: K): Lookup<S, K>;
	read(): GuiSnapshot;
	subscribe(listener: () => void): () => void;
	input(dispatchId: string, value: unknown, final: boolean): void;
	trigger(dispatchId: string): void;
	delete(): void;
}
