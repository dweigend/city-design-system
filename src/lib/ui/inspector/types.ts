type ChoiceValue = string | number;

type ChoiceOption = Readonly<{
	value: ChoiceValue;
	label: string;
	disabled?: boolean;
}>;

type ParameterMetadata = Readonly<{
	id: string;
	label: string;
	description?: string;
}>;

type NumberParameter = ParameterMetadata &
	Readonly<{
		kind: 'number';
		default: number;
		min: number;
		max: number;
		step: number;
		unit?: string;
	}>;

type BooleanParameter = ParameterMetadata & Readonly<{ kind: 'boolean'; default: boolean }>;

type ChoiceParameter = ParameterMetadata &
	Readonly<{
		kind: 'choice';
		default: ChoiceValue;
		options: readonly ChoiceOption[];
	}>;

/** Metadata shared by inspector controls and the API parameter reference. IDs are parameter names. */
export type InspectorParameter = NumberParameter | BooleanParameter | ChoiceParameter;

type ControlValue<V> = Readonly<{ value: V; onChange: (value: V) => void }>;

/** Numeric control metadata and its current value. The default commit cadence is live. */
export type InspectorNumberControl = NumberParameter &
	ControlValue<number> &
	Readonly<{
		commit?: 'live' | 'release';
		disabled?: boolean;
		/** Receives the final value at the end of a pointer or keyboard edit. */
		onCommit?: (value: number) => void;
		/** The active binding identity. Changing it discards a pending edit. */
		dispatchId?: string;
		/** Formatted text for the stored value. */
		displayValue?: string;
	}>;

/** A controlled field. Choice options can change as the caller updates the descriptor. */
export type InspectorControl =
	| InspectorNumberControl
	| (BooleanParameter & ControlValue<boolean> & { readonly disabled?: boolean })
	| (ChoiceParameter & ControlValue<ChoiceValue> & { readonly disabled?: boolean });

/** A collapsible group of controls and named actions. IDs are stable and unique within the panel. */
export type InspectorGroup = Readonly<{
	id: string;
	label: string;
	defaultOpen?: boolean;
	controls: readonly InspectorControl[];
	actions?: readonly Readonly<{
		id: string;
		label: string;
		onClick: () => void;
		disabled?: boolean;
	}>[];
}>;

/** One measurement. Null is pending and numbers can request 0–100 fixed decimal places. */
export type KpiReading = Readonly<{
	id: string;
	label: string;
	value: number | string | null;
	unit?: string;
	precision?: number;
}>;
