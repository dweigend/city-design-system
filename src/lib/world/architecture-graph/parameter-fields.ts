export type Path = readonly (string | number)[];
export type Range = Readonly<{ min: number; max: number; step: number; default: number }>;

/** One editable scalar inside a node's parameters, addressed by its path. */
export type NodeParameterSpec = Readonly<{ path: Path; label: string; unit?: string }> &
	(
		| (Readonly<{ kind: 'number' }> &
				Range &
				/** Stored in radians while the range and the display use degrees. */
				Readonly<{ radians?: boolean }>)
		| Readonly<{ kind: 'boolean'; default: boolean }>
		| Readonly<{ kind: 'choice'; options: readonly string[]; default: string }>
	);

/** A parameter spec with its stable ID and the node's current value. Numbers in radians are
 * reported in degrees, as the range is. */
export type NodeParameter = NodeParameterSpec &
	Readonly<{ id: string; value: number | boolean | string }>;

/** What an operation looks like in an editor: its label, new parameters and editable fields. */
export type NodeDescription = Readonly<{
	op: string;
	label: string;
	/** The editor cannot author all the addresses required by this operation. */
	requiresAddresses?: true;
	/** Geometric preconditions of the operation. */
	description?: string;
	/** Parameters of a node added from a palette. */
	create: () => unknown;
	parameters: readonly NodeParameterSpec[];
	/** The body, guest or frame a node acts on, shown after the label. */
	subject?: (params: Readonly<Record<string, unknown>>) => string | undefined;
}>;

export const createNumberParameter = (
	path: Path,
	label: string,
	range: Range,
	unit?: string
): NodeParameterSpec => ({
	path,
	label,
	kind: 'number',
	min: range.min,
	max: range.max,
	step: range.step,
	default: range.default,
	...(unit && { unit })
});
export const createToggleParameter = (
	path: Path,
	label: string,
	initial = false
): NodeParameterSpec => ({
	path,
	label,
	kind: 'boolean',
	default: initial
});
export const createChoiceParameter = (
	path: Path,
	label: string,
	options: readonly string[],
	initial = options[0]
): NodeParameterSpec => ({ path, label, kind: 'choice', options, default: initial });
export function readShortId(id: string): string {
	try {
		const parts: unknown = JSON.parse(id);
		const tail: unknown = Array.isArray(parts) ? (parts as unknown[]).at(-1) : undefined;
		if (typeof tail === 'string') return readShortId(tail);
	} catch {
		// A plain ID is its own subject.
	}
	return id;
}
