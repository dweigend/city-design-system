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
import { readParcelHouseLayout, readParcelPrismLimit } from './parcel-layout';
import { readPart } from './parts';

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
	const { at, rotate, footprint, align, parcelLayout, recorded } = readRecord(
		value,
		'polygon site',
		['kind', 'at', 'rotate', 'footprint', 'align', 'parcelLayout', 'recorded']
	);
	const ring =
		footprint === undefined
			? undefined
			: Array.from(readList(footprint, 'polygon footprint'), (vertex) =>
					readPosition(vertex, 'footprint vertex')
				);
	if (ring !== undefined && !isSimpleRingCounterclockwise(ring))
		throw new RangeError('A polygon site needs a simple counterclockwise footprint');
	if (parcelLayout !== undefined && (recorded !== undefined || ring === undefined))
		throw new RangeError('A parcel layout needs its parcel outline');
	const position = at === undefined ? undefined : readPosition(at, 'site position');
	const yaw = rotate === undefined ? undefined : readFiniteNumber(rotate, 'site rotation');
	return {
		kind: 'polygon',
		...(parcelLayout !== undefined && {
			parcelLayout: readParcelHouseLayout(parcelLayout, position ?? [0, 0], yaw ?? 0)
		}),
		...(recorded !== undefined && { recorded: readRecordedMassing(recorded) }),
		...(position !== undefined && { at: position }),
		...(yaw !== undefined && { rotate: yaw }),
		...(ring !== undefined && { footprint: ring }),
		...(align !== undefined && { align: readAlignment(align) })
	};
}

function readRecordedMassing(value: unknown) {
	const { typology, prisms } = readRecord(value, 'recorded site massing', ['typology', 'prisms']);
	const parts = readList(prisms, 'recorded prisms').map((entry) => {
		const { part } = readPart(entry);
		if (!isPrismPart(part)) throw new TypeError('Expected a recorded prism');
		return part;
	});
	if (!parts.length || new Set(parts.map(({ id }) => id)).size !== parts.length)
		throw new RangeError('Recorded massing needs distinct prisms');
	return { typology: readChoice(typology, typologyIds, 'recorded typology'), prisms: parts };
}

export function isPrismPart(
	part: HouseDocument['parts'][number]
): part is Extract<HouseDocument['parts'][number], { id: `prism-${number}` }> {
	return part.kind === 'mass' && part.options.type === 'prism';
}

export function reserveSitePrisms(document: HouseDocument): HouseDocument {
	const { site, addedPartCountsByType, parts } = document;
	if (site.kind !== 'polygon') return document;
	const limit = site.parcelLayout ? readParcelPrismLimit(site.parcelLayout) : 0;
	const recorded = new Set(site.recorded?.prisms.map(({ id }) => id));
	const reserved = Math.max(limit, ...[...recorded].map((id) => Number(id.slice('prism-'.length))));
	if (
		parts.some(
			(part) =>
				isPrismPart(part) &&
				(recorded.has(part.id) || Number(part.id.slice('prism-'.length)) <= limit)
		)
	)
		throw new RangeError('A user prism conflicts with a site prism');
	if (reserved <= (addedPartCountsByType.prism ?? 0)) return document;
	return { ...document, addedPartCountsByType: { ...addedPartCountsByType, prism: reserved } };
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
	const { site, typology, style, structure, slots, width, height, complexity } = readRecord(
		value,
		'house settings',
		settingsKeys
	);
	return reserveSitePrisms({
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
	});
}
