/** Module: Names and runs pure operations with typed inputs, outputs and parameters. */

/** The value of a successful operation or its declared failure. */
export type Result<T, Code extends string = string> =
	Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; code: Code; message: string }>;

/** The address of a port on a node. */
export type Endpoint = Readonly<{ node: string; port: string }>;

/** Names of the input and output ports of an operation. */
export type Ports = Readonly<{ inputs: readonly string[]; outputs: readonly string[] }>;

/** A pure operation over caller-defined inputs and parameters, including procedural generation and subdivision. */
export type Op<I, O, P, Code extends string = string> = Readonly<{
	id: string;
	ports: Ports;
	run: (input: I, parameters: P) => Result<O, Code>;
}>;

type MatchingOp<T, Id extends string> = T extends { id: infer Key }
	? Id extends Key
		? T
		: never
	: never;

/** Registers named operations in insertion order. Duplicate IDs throw at registration. */
export function createOpRegistry<const T extends Op<never, unknown, never>>(ops: readonly T[]) {
	const entries = new Map<string, T>();
	for (const op of ops) {
		if (entries.has(op.id)) throw new RangeError(`Duplicate operation "${op.id}"`);
		entries.set(op.id, op);
	}
	function get<Id extends T['id']>(id: Id): MatchingOp<T, Id> | undefined;
	function get(id: string): T | undefined;
	function get(id: string) {
		return entries.get(id);
	}
	return Object.freeze({ ids: Object.freeze([...entries.keys()]), get });
}
