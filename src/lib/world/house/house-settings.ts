import { isSimpleRingCounterclockwise, type Vec2 } from '../../core/geometry';
import {
	houseStructures,
	styleIds,
	typologyIds,
	type HouseAlignment,
	type HouseDocument,
	type HouseInputs,
	type HouseSite,
	type SlotOverrides
} from './contract';
import {
	readChoice,
	readFiniteNumber,
	readList,
	readPositiveNumber,
	readRecord,
	readString
} from './document-fields';

const settingsKeys = [
	'site',
	'typology',
	'base',
	'style',
	'structure',
	'slots',
	'width',
	'height',
	'complexity'
];

function readAlignment(value: unknown): HouseAlignment {
	if (value === false) return false;
	const alignment = readRecord(value, 'site alignment', ['neighbors']);
	const enabled = alignment.neighbors;
	if (enabled === undefined) return {};
	if (typeof enabled !== 'boolean')
		throw new TypeError('Expected neighbors alignment to be boolean');
	return { neighbors: enabled };
}

function readPosition(value: unknown, label: string): Vec2 {
	const coordinates = readList(value, label);
	if (coordinates.length !== 2) throw new TypeError(`Expected two coordinates in ${label}`);
	return [readFiniteNumber(coordinates[0], label), readFiniteNumber(coordinates[1], label)];
}

function readPolygonSite(value: unknown): HouseSite {
	const { at, rotate, footprint, align } = readRecord(value, 'polygon site', [
		'kind',
		'at',
		'rotate',
		'footprint',
		'align'
	]);
	const ring =
		footprint === undefined
			? undefined
			: Array.from(readList(footprint, 'polygon footprint'), (vertex) =>
					readPosition(vertex, 'footprint vertex')
				);
	if (ring !== undefined && !isSimpleRingCounterclockwise(ring))
		throw new RangeError('A polygon site needs a simple counterclockwise footprint');
	return {
		kind: 'polygon',
		...(at !== undefined && { at: readPosition(at, 'site position') }),
		...(rotate !== undefined && { rotate: readFiniteNumber(rotate, 'site rotation') }),
		...(ring !== undefined && { footprint: ring }),
		...(align !== undefined && { align: readAlignment(align) })
	};
}

export function readSite(value: unknown): HouseSite {
	const { kind } = readRecord(value, 'house site');
	switch (kind) {
		case 'parcel': {
			const { cells, align } = readRecord(value, 'parcel site', ['kind', 'cells', 'align']);
			const selection = Array.from(readList(cells, 'parcel cells'), (cell) =>
				readString(cell, 'parcel cell')
			);
			if (!selection.length || new Set(selection).size !== selection.length)
				throw new RangeError('A parcel site needs a nonempty selection of distinct cells');
			return {
				kind,
				cells: selection,
				...(align !== undefined && { align: readAlignment(align) })
			};
		}
		case 'polygon':
			return readPolygonSite(value);
		default:
			throw new TypeError('Unknown house site kind');
	}
}

function cloneJsonObject(value: object, label: string): Record<string, unknown> {
	const prototype: unknown = Object.getPrototypeOf(value);
	if (prototype !== Object.prototype && prototype !== null)
		throw new TypeError(`Expected plain JSON value in ${label}`);
	const copy: Record<string, unknown> = {};
	for (const [key, entry] of Object.entries(value))
		if (entry !== undefined) copy[key] = cloneJsonValue(entry, `${label}.${key}`);
	return copy;
}

function cloneJsonValue(value: unknown, label: string): unknown {
	if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
	if (typeof value === 'number') {
		if (!Number.isFinite(value)) throw new TypeError(`Expected finite number in ${label}`);
		return value;
	}
	if (Array.isArray(value)) return value.map((entry) => cloneJsonValue(entry, label));
	if (typeof value === 'object') return cloneJsonObject(value, label);
	throw new TypeError(`Expected JSON-serializable value in ${label}`);
}

export function readSlots(value: unknown): SlotOverrides {
	const slots = readRecord(value, 'slot overrides');
	const copy: Record<string, unknown> = {};
	for (const [key, entry] of Object.entries(slots))
		if (entry !== undefined) copy[key] = cloneJsonValue(entry, `slot override ${key}`);
	return copy;
}

function readComplexity(value: unknown): number {
	const complexity = readFiniteNumber(value, 'complexity');
	if (complexity < 0 || complexity > 1) throw new RangeError('Expected complexity from 0 to 1');
	return complexity;
}

export function readInputs(value: unknown): HouseInputs {
	const { width, height, complexity } = readRecord(value, 'house inputs', [
		'width',
		'height',
		'complexity'
	]);
	return {
		width: readPositiveNumber(width, 'house width'),
		height: readPositiveNumber(height, 'house height'),
		complexity: readComplexity(complexity)
	};
}

export function applyHouseSettings(document: HouseDocument, value: unknown): HouseDocument {
	const { site, typology, base, style, structure, slots, width, height, complexity } = readRecord(
		value,
		'house settings',
		settingsKeys
	);
	return {
		...document,
		...(site !== undefined && { site: readSite(site) }),
		...(typology !== undefined && { typology: readChoice(typology, typologyIds, 'typology') }),
		...(base !== undefined && { base: readChoice(base, ['authored'] as const, 'house base') }),
		...(style !== undefined && { style: readChoice(style, styleIds, 'style') }),
		...(structure !== undefined && {
			structure: readChoice(structure, houseStructures, 'structure')
		}),
		...(slots !== undefined && { slots: readSlots(slots) }),
		inputs: {
			...document.inputs,
			...(width !== undefined && { width: readPositiveNumber(width, 'house width') }),
			...(height !== undefined && { height: readPositiveNumber(height, 'house height') }),
			...(complexity !== undefined && { complexity: readComplexity(complexity) })
		}
	};
}
