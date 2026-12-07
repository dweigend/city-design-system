import {
	houseRoles,
	partKinds,
	type Part,
	type PartKind,
	type PartSpec,
	type PartType,
	type PartTarget,
	type TypologyPart,
	type TypologyPartOptions
} from './contract';
import {
	readChoice,
	readCount,
	readFiniteNumber,
	readList,
	readPositiveNumber,
	readRecord,
	readString
} from './document-fields';
import { readBodyId, readPartIdentity, readPort } from './ids';

const optionKeys = {
	mass: ['type', 'on', 'role', 'through', 'width', 'stories'],
	pose: ['type', 'on', 'yaw', 'pitch', 'roll', 'angle'],
	cut: ['type', 'on', 'story'],
	shell: ['type', 'on'],
	span: ['type', 'from', 'to'],
	frame: ['type', 'on'],
	dress: ['type', 'on', 'shape', 'asset']
} satisfies Record<PartKind, readonly string[]>;

export function readPartKind(value: unknown): PartKind {
	const row = partKinds.find(({ kind }) => kind === value);
	if (!row) throw new TypeError('Unknown part kind');
	return row.kind;
}

function readTarget(value: unknown, kind: PartKind): PartTarget {
	const target = readString(value, 'part target');
	if (target.includes('.')) return readPort(target);
	const role = houseRoles.find((candidate) => candidate === target);
	if (role !== undefined && kind !== 'mass') return role;
	return readBodyId(target);
}

function checkNumberOption(
	value: unknown,
	key: string,
	readNumber: (value: unknown, label: string) => number,
	allowDraw: boolean
): void {
	if (value === undefined || (allowDraw && typeof value === 'function')) return;
	readNumber(value, key);
}

function checkStoryCount(value: unknown, key: string): number {
	return readCount(value, key, /* Exact arithmetic: stories count from one. */ 1);
}

function checkDressOptions(type: PartType, { shape, asset }: Record<string, unknown>): void {
	if (shape !== undefined) {
		if (type !== 'roof') throw new TypeError('Only a roof accepts a shape');
		readString(shape, 'roof shape');
	}
	if (asset !== undefined) {
		if (type !== 'asset') throw new TypeError('Only an asset part accepts an asset id');
		readString(asset, 'asset id');
	}
}

function checkMassOptions(
	entries: Record<string, unknown>,
	options: Record<string, unknown>,
	allowDraw: boolean
): void {
	readChoice(entries.role, houseRoles, 'mass role');
	if (entries.through !== undefined)
		Object.assign(options, {
			through: Array.from(readList(entries.through, 'through'), readBodyId)
		});
	checkNumberOption(entries.width, 'mass width', readPositiveNumber, allowDraw);
	checkNumberOption(entries.stories, 'mass stories', checkStoryCount, allowDraw);
}

function checkKindOptions(
	kind: PartKind,
	type: PartType,
	entries: Record<string, unknown>,
	options: Record<string, unknown>,
	allowDraw: boolean
): void {
	if (kind === 'mass') return checkMassOptions(entries, options, allowDraw);
	if (kind === 'pose') {
		for (const angle of ['yaw', 'pitch', 'roll', 'angle'])
			checkNumberOption(entries[angle], angle, readFiniteNumber, allowDraw);
		return;
	}
	if (kind === 'cut') return checkNumberOption(entries.story, 'cut story', checkStoryCount, allowDraw);
	if (kind === 'span') {
		readPort(readString(entries.from, 'span start port'));
		readPort(readString(entries.to, 'span end port'));
		return;
	}
	if (kind === 'dress') checkDressOptions(type, entries);
}

function readPartOptions(kind: PartKind, value: unknown, allowDraw: boolean) {
	const entries = readRecord(value, `${kind} options`, optionKeys[kind]);
	const row = partKinds.find((candidate) => candidate.kind === kind);
	if (!row) throw new TypeError('Unknown part kind');
	const type = readChoice<PartType>(entries.type, row.types, `${kind} type`);
	const options = { ...entries, type };
	if (entries.on !== undefined) readTarget(entries.on, kind);
	checkKindOptions(kind, type, entries, options, allowDraw);
	return options;
}

export function readPartSpec(value: unknown): PartSpec {
	const entries = readRecord(value, 'part', ['kind', 'options']);
	const kind = readPartKind(entries.kind);
	const options = readPartOptions(kind, entries.options, false);
	// The options were checked against this kind, with all numbers resolved.
	return { kind, options } as PartSpec;
}

export function readPart(value: unknown): { part: Part; number: number } {
	const entries = readRecord(value, 'stored part', ['id', 'kind', 'options']);
	const spec = readPartSpec({ kind: entries.kind, options: entries.options });
	const { id, number } = readPartIdentity(entries.id, [spec.options.type]);
	// The part id's prefix agrees with the type already checked against the kind.
	return { part: { id, ...spec } as Part, number };
}

export function readPartSettings(kind: PartKind, value: unknown): Record<string, unknown> {
	const settings = readRecord(value, `${kind} settings`, optionKeys[kind]);
	if (Object.hasOwn(settings, 'type') || Object.hasOwn(settings, 'role'))
		throw new TypeError('A part edit cannot change its type or role');
	return settings;
}

/** Creates a detached typology part without evaluating its lazy numeric options. */
export function createTypologyPart<Kind extends PartKind>(
	kind: Kind,
	options: TypologyPartOptions<Kind>
): TypologyPart {
	const checkedKind = readPartKind(kind);
	const checkedOptions = readPartOptions(checkedKind, options, true);
	// The options were checked against this kind, allowing lazy numeric options.
	return { kind: checkedKind, options: checkedOptions } as TypologyPart;
}
