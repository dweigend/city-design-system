type ChoiceValue = string | number;
type ChoiceOption = Readonly<{ value: ChoiceValue; label: string; disabled?: boolean }>;
type Labelled = Readonly<{ id: string; label: string }>;
type Parameter<K, D> = Labelled & Readonly<{ kind: K; default: D; description?: string }>;
type NumberParameter = Parameter<'number', number> &
	Readonly<{ min: number; max: number; step: number; unit?: string }>;
type BooleanParameter = Parameter<'boolean', boolean>;
type ChoiceParameter = Parameter<'choice', ChoiceValue> &
	Readonly<{ options: readonly ChoiceOption[] }>;

/** Metadata shared by inspector controls and the API parameter reference. IDs are parameter names. */
export type InspectorParameter = NumberParameter | BooleanParameter | ChoiceParameter;
type ControlValue<V> = Readonly<{ value: V; onChange: (value: V) => void; disabled?: boolean }>;

/** Numeric control metadata and its current value. The default commit cadence is live. */
export type InspectorNumberControl = NumberParameter &
	ControlValue<number> &
	Readonly<{
		commit?: 'live' | 'release';
		onCommit?: (value: number) => void;
		/** The active binding identity. Changing it discards a pending edit. */
		dispatchId?: string;
		/** Formatted text for the stored value. */
		displayValue?: string;
	}>;

/** A controlled field. Choice options can change as the caller updates the descriptor. */
export type InspectorControl =
	| InspectorNumberControl
	| (BooleanParameter & ControlValue<boolean>)
	| (ChoiceParameter & ControlValue<ChoiceValue>);
type InspectorAction = Labelled & Readonly<{ onClick: () => void; disabled?: boolean }>;

/** A collapsible group of controls and named actions. IDs are stable and unique within the panel. */
export type InspectorGroup = Labelled &
	Readonly<{
		defaultOpen?: boolean;
		controls: readonly InspectorControl[];
		actions?: readonly InspectorAction[];
	}>;

/** One measurement. Null is pending and numbers can request 0–100 fixed decimal places. */
export type KpiReading = Labelled &
	Readonly<{ value: number | string | null; unit?: string; precision?: number }>;
