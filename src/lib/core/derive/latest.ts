type Argument = string | number | boolean | null | undefined | { readonly [key: string]: Argument };

function equalArgument(left: Argument, right: Argument): boolean {
	if (Object.is(left, right)) return true;
	if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
	const keys = Object.keys(left);
	return (
		keys.length === Object.keys(right).length &&
		keys.every((key) => Object.hasOwn(right, key) && equalArgument(left[key], right[key]))
	);
}

/** Keeps the last successful result for immutable scalar and plain-record arguments. */
export function keepLatest<Args extends readonly Argument[], Value>(
	derive: (...args: Args) => Value
) {
	let latest: { args: Args; value: Value } | undefined;
	return (...args: Args): Value => {
		const previous = latest;
		if (
			previous &&
			previous.args.length === args.length &&
			args.every((arg, index) => equalArgument(arg, previous.args[index]))
		) {
			return previous.value;
		}
		const value = derive(...args);
		latest = { args, value };
		return value;
	};
}
