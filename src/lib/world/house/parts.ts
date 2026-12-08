import { isConvexCounterclockwise, isSimpleRing, type Vec2 } from '../../core/geometry';
import {
	houseRoles,
	partKinds,
	portSides,
	type Part,
	type PartKind,
	type PartSpec,
	type PartType,
	type PartTarget,
	type TypologyPart,
	type TypologyPartOptions
} from './contract';
import { readChoice, readFiniteNumber, readList, readRecord, readString } from './document-fields';
import { readBodyId, readPartIdentity, readPort } from './ids';
import { checkPartNumbers } from './part-numbers';

const optionKeys = {
	mass: [
		'type',
		'on',
		'role',
		'through',
		'width',
		'depth',
		'stories',
		'offsetM',
		'elevationM',
		'insetM',
		'outlineM',
		'heightM'
	],
	pose: [
		'type',
		'on',
		'yaw',
		'pitch',
		'roll',
		'angle',
		'pivot',
		'offset',
		'stepM',
		'reachM',
		'dropM',
		'radiusM'
	],
	cut: ['type', 'on', 'story', 'depthM', 'widthM', 'heightM', 'rimM', 'side'],
	shell: ['type', 'on', 'thicknessM', 'bandHeightM', 'pitchM', 'bandCount', 'sagRatio'],
	span: ['type', 'from', 'to', 'maxSpanM', 'widthM', 'clearanceM'],
	frame: ['type', 'on', 'bayM', 'offsetM'],
	dress: ['type', 'on', 'shape', 'asset', 'family', 'forceKN', 'side', 'pitchM', 'sizeM']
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

function readVector(value: unknown, key: string, dimensions: number) {
	const entries = readList(value, key);
	if (entries.length !== dimensions)
		throw new TypeError(`Expected ${key} to have ${dimensions} coordinates`);
	return Array.from(entries, (entry) => readFiniteNumber(entry, key));
}

function checkDressOptions(
	type: PartType,
	{ shape, asset, family, forceKN }: Record<string, unknown>
): void {
	if (family !== undefined) readString(family, 'dress family');
	if (forceKN !== undefined && (type === 'roof' || type === 'opening'))
		throw new TypeError('Only fields, plantings and assets accept an authored forceKN');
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
	type: PartType,
	entries: Record<string, unknown>,
	options: Record<string, unknown>
) {
	readChoice(entries.role, houseRoles, 'mass role');
	if (type === 'prism') {
		const outline = Array.from(readList(entries.outlineM, 'prism outline'), (value): Vec2 => {
			const [east, north] = readVector(value, 'prism vertex', 2);
			return [east, north];
		});
		if (!isSimpleRing(outline) || !isConvexCounterclockwise(outline))
			throw new RangeError('Prism needs a simple convex counterclockwise outline');
		options.outlineM = outline;
	} else if (entries.outlineM !== undefined || entries.heightM !== undefined) {
		throw new TypeError('Only a prism accepts an outline or exact height');
	}
	if (entries.through !== undefined)
		options.through = Array.from(readList(entries.through, 'through'), readBodyId);
	if (entries.offsetM !== undefined)
		options.offsetM = readVector(entries.offsetM, 'mass offset', /* Exact arithmetic: XY. */ 2);
}

function checkPoseOptions(entries: Record<string, unknown>, options: Record<string, unknown>) {
	for (const key of ['pivot', 'offset'])
		if (entries[key] !== undefined)
			options[key] = readVector(entries[key], key, /* Exact arithmetic: XYZ. */ 3);
}

function checkKindOptions(
	kind: PartKind,
	type: PartType,
	entries: Record<string, unknown>,
	options: Record<string, unknown>
): void {
	if (entries.side !== undefined) readChoice(entries.side, portSides, `${kind} side`);
	if (kind === 'mass') checkMassOptions(type, entries, options);
	if (kind === 'pose') checkPoseOptions(entries, options);
	if (kind === 'span') {
		readPort(readString(entries.from, 'span start port'));
		readPort(readString(entries.to, 'span end port'));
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
	checkPartNumbers(kind, entries, allowDraw);
	checkKindOptions(kind, type, entries, options);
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
