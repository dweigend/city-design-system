import {
	partKinds,
	type BodyId,
	type DrawnNumber,
	type HouseDocument,
	type Part,
	type PartKind,
	type PartSpec,
	type Role,
	type SkipReason,
	type TypologyPart
} from './contract';
import { readPartSpec } from './parts';

export type PipelinePart = Part | TypologyPart;

export type OrderedPart = Readonly<{
	source: PipelinePart;
	key: string;
	body?: BodyId;
}>;

const kindOrder = partKinds.map(({ kind }) => kind);

function typologyEntry(
	source: TypologyPart,
	index: number,
	counts: Map<Role, number>
): OrderedPart {
	const key = `typology/${source.options.type}/${index + 1}`;
	if (source.kind !== 'mass') return { source, key };
	const { role } = source.options;
	const number = (counts.get(role) ?? 0) + 1;
	counts.set(role, number);
	return { source, key, body: `${role}-${number}` };
}

function userEntry(source: Part): OrderedPart {
	if (source.kind === 'mass') return { source, key: source.id, body: source.id };
	return { source, key: source.id };
}

export function orderParts(document: HouseDocument, typologyParts: readonly PipelinePart[]) {
	const counts = new Map<Role, number>();
	const entries = [
		...typologyParts.map((part, index) =>
			'id' in part ? userEntry(part) : typologyEntry(part, index, counts)
		),
		...document.parts.map(userEntry)
	];
	// Stable sort preserves emission and insertion order, with the typology emitted first.
	return entries.sort(
		(first, second) => kindOrder.indexOf(first.source.kind) - kindOrder.indexOf(second.source.kind)
	);
}

export function readPipelinePart(part: PipelinePart, { draw }: { draw: boolean }): PartSpec | Part {
	if ('id' in part) return part;
	const options = Object.fromEntries(
		Object.entries<unknown>(part.options).flatMap(([key, value]) => {
			if (typeof value !== 'function') return [[key, value]];
			// Validation permits a function only for a numeric typology option.
			return draw ? [[key, (value as DrawnNumber)()]] : [];
		})
	);
	// Only the numeric fields validated by createTypologyPart can hold a DrawnNumber.
	return { kind: part.kind, options } as PartSpec;
}

export const isBodyPart = (kind: PartKind) =>
	partKinds.some((row) => row.kind === kind && row.phase === 'body');

/** Classifies invalid numeric results of a lazy typology part without revalidating stored parts. */
export function readPartFit(part: PartSpec | Part): SkipReason | undefined {
	if ('id' in part) return;
	try {
		readPartSpec(part);
	} catch (error) {
		if (error instanceof RangeError || error instanceof TypeError) return 'no-fit';
		throw error;
	}
}
