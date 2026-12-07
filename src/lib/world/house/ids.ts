import {
	houseRoles,
	partKinds,
	portSides,
	type BodyId,
	type HouseId,
	type PartId,
	type PartType,
	type Port
} from './contract';

export const partTypes: readonly PartType[] = partKinds.flatMap(
	({ types }): readonly PartType[] => types
);
const massTypes = partKinds[0].types;
const bodyPrefixes = [...houseRoles, ...massTypes];

function readNumberedId<Prefix extends string>(
	value: unknown,
	prefixes: readonly Prefix[],
	label: string,
	InvalidId = RangeError
): { id: `${Prefix}-${number}`; number: number } {
	if (typeof value !== 'string') throw new TypeError(`Invalid ${label}`);
	const separator = value.lastIndexOf('-');
	const prefix = value.slice(0, separator);
	const digits = value.slice(separator + 1);
	const number = Number(digits);
	if (
		separator < 0 ||
		!prefixes.some((candidate) => candidate === prefix) ||
		!/^[1-9]\d*$/.test(digits) ||
		!Number.isSafeInteger(number)
	)
		throw new InvalidId(`Invalid ${label}: ${value}`);
	// The prefix and its canonical positive integer suffix were checked above.
	return { id: value as `${Prefix}-${number}`, number };
}

export function readHouseIdentity(value: unknown): { id: HouseId; number: number } {
	return readNumberedId(value, ['house'], 'house id');
}

export function readPartIdentity(
	value: unknown,
	types: readonly PartType[] = partTypes
): { id: PartId; number: number } {
	return readNumberedId(value, types, 'part id');
}

export function readBodyId(value: unknown): BodyId {
	return readNumberedId(value, bodyPrefixes, 'body id', TypeError).id;
}

export function readPort(value: string): Port {
	const [body, sideName, extra] = value.split('.');
	const side = portSides.find((candidate) => candidate === sideName);
	if (extra !== undefined || side === undefined) throw new TypeError(`Invalid port: ${value}`);
	return `${readBodyId(body)}.${side}`;
}
