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
	'style',
	'structure',
	'slots',
	'width',
	'height',
	'complexity'
];

function readAlignment(value: unknown): HouseAlignment {
	if (value === false) return false;
	const alignment = readRecord(value, 'site alignment', ['grid', 'space', 'neighbors']);
	const switches: { grid?: boolean; space?: boolean; neighbors?: boolean } = {};
	for (const key of ['grid', 'space', 'neighbors'] as const) {
		const enabled = alignment[key];
		if (enabled === undefined) continue;
		if (typeof enabled !== 'boolean')
			throw new TypeError(`Expected ${key} alignment to be boolean`);
		switches[key] = enabled;
	}
	return switches;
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
			return {
				kind,
				cells: Array.from(readList(cells, 'parcel cells'), (cell) =>
					readString(cell, 'parcel cell')
				),
				...(align !== undefined && { align: readAlignment(align) })
			};
		}
		case 'polygon':
			return readPolygonSite(value);
		default:
			throw new TypeError('Unknown house site kind');
	}
}

export function readSlots(value: unknown): SlotOverrides {
	const slots = readRecord(value, 'slot overrides');
	try {
		return structuredClone(slots);
	} catch (error) {
		throw new TypeError('Expected cloneable slot overrides', { cause: error });
	}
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
	const { site, typology, style, structure, slots, width, height, complexity } = readRecord(
		value,
		'house settings',
		settingsKeys
	);
	return {
		...document,
		...(site !== undefined && { site: readSite(site) }),
		...(typology !== undefined && { typology: readChoice(typology, typologyIds, 'typology') }),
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
