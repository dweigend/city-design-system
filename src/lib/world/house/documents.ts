import { defaults } from '../../../config/house';
import { Random } from '../../core/random';
import {
	houseStructures,
	styleIds,
	typologyIds,
	type HouseDocument,
	type HouseDocumentOptions,
	type PartType,
	type SceneDocument,
	type SceneDocumentOptions,
	type StyleId,
	type TypologyId
} from './contract';
import { readChoice, readCount, readList, readRecord, readSeed } from './document-fields';
import {
	applyHouseSettings,
	isPrismPart,
	readInputs,
	readSite,
	readSlots,
	reserveSitePrisms
} from './house-settings';
import { partTypes, readHouseIdentity } from './ids';
import { readPart } from './parts';
import { readHouseSeed } from './streams';

/** Creates a detached house with the default templates, metric inputs and seed for its id. */
export function createHouseDocument(options: HouseDocumentOptions = {}): HouseDocument {
	const {
		id: houseId,
		seed,
		settings
	} = readRecord(options, 'house options', ['id', 'seed', 'settings']);
	const { id } = readHouseIdentity(houseId === undefined ? 'house-1' : houseId);
	const document: HouseDocument = {
		version: 'house/1',
		id,
		seed: seed === undefined ? readHouseSeed(id) : readSeed(seed),
		variation: /* Exact arithmetic: first variation is numbered zero. */ 0,
		site: { kind: 'polygon' },
		typology: 'courtyard',
		style: 'neutral',
		structure: 'stack',
		inputs: { ...defaults },
		slots: {},
		addedPartCountsByType: {},
		parts: []
	};
	return settings === undefined ? document : applyHouseSettings(document, settings);
}

/** Creates an empty scene with the supplied seed or the default seed of the random stream. */
export function createSceneDocument(options: SceneDocumentOptions = {}): SceneDocument {
	const { seed } = readRecord(options, 'scene options', ['seed']);
	return {
		version: 'scene/1',
		seed: seed === undefined ? Random.create().seed : readSeed(seed),
		highestHouseNumber: /* Exact arithmetic: an empty scene has minted no houses. */ 0,
		houses: []
	};
}

function readPartCounts(value: unknown): Partial<Record<PartType, number>> {
	const entries = readRecord(value, 'part counters', partTypes);
	const counts: Partial<Record<PartType, number>> = {};
	for (const [key, count] of Object.entries(entries)) {
		const type = readChoice(key, partTypes, 'part counter type');
		counts[type] = readCount(count, `${type} counter`);
	}
	return counts;
}

function readHouseParts(value: unknown, counts: HouseDocument['addedPartCountsByType']) {
	const ids = new Set<string>();
	const lastNumberByType = new Map<PartType, number>();
	return Array.from(readList(value, 'house parts'), (entry) => {
		const { part, number } = readPart(entry);
		const { type } = part.options;
		if (ids.has(part.id)) throw new RangeError(`Duplicate part ${part.id}`);
		if (number <= (lastNumberByType.get(type) ?? 0))
			throw new RangeError(`Part ${part.id} is out of order for type ${type}`);
		if (number > (counts[type] ?? 0)) throw new RangeError(`Part counter is below ${part.id}`);
		ids.add(part.id);
		lastNumberByType.set(type, number);
		return part;
	});
}

const houseKeys = [
	'version',
	'id',
	'seed',
	'variation',
	'site',
	'typology',
	'base',
	'style',
	'structure',
	'inputs',
	'slots',
	'addedPartCountsByType',
	'parts'
];

/** Checks decoded house data and returns a detached document. Invalid shapes throw TypeError
 * and invalid identities, counts and numeric ranges throw RangeError. */
export function validateHouse(data: unknown): HouseDocument {
	const house = readRecord(data, 'house document', houseKeys);
	if (house.version !== 'house/1') throw new TypeError('Expected house/1');
	const { id } = readHouseIdentity(house.id);
	const addedPartCountsByType = readPartCounts(house.addedPartCountsByType);
	const typology = readChoice(house.typology, typologyIds, 'typology');
	let site = readSite(house.site);
	let parts = readHouseParts(house.parts, addedPartCountsByType);
	if (house.base !== undefined) {
		readChoice(house.base, ['authored'] as const, 'legacy house base');
		const prisms = parts.filter(isPrismPart);
		if (site.kind !== 'polygon' || !prisms.length || site.recorded || site.parcelLayout)
			throw new RangeError('Legacy site massing needs recorded polygon prisms');
		site = { ...site, recorded: { typology, prisms } };
		parts = parts.filter((part) => !isPrismPart(part));
	}
	return reserveSitePrisms({
		version: house.version,
		id,
		seed: readSeed(house.seed),
		variation: readCount(house.variation, 'variation'),
		site,
		typology,
		style: readChoice(house.style, styleIds, 'style'),
		structure: readChoice(house.structure, houseStructures, 'structure'),
		inputs: readInputs(house.inputs),
		slots: readSlots(house.slots),
		addedPartCountsByType,
		parts
	});
}

/** Checks decoded scene data and detaches the scene and its houses in insertion order. Invalid
 * shapes throw TypeError. Invalid identities, duplicate houses and stale counters throw RangeError. */
export function validateScene(data: unknown): SceneDocument {
	const { version, seed, highestHouseNumber, houses } = readRecord(data, 'scene document', [
		'version',
		'seed',
		'highestHouseNumber',
		'houses'
	]);
	if (version !== 'scene/1') throw new TypeError('Expected scene/1');
	const sceneSeed = readSeed(seed);
	const counter = readCount(highestHouseNumber, 'highest house number');
	const ids = new Set<string>();
	const checkedHouses = Array.from(readList(houses, 'scene houses'), (entry) => {
		const house = validateHouse(entry);
		const { id, number } = readHouseIdentity(house.id);
		if (ids.has(id)) throw new RangeError(`Duplicate house ${id}`);
		if (number > counter) throw new RangeError(`Scene counter is below ${id}`);
		ids.add(id);
		return house;
	});
	return { version, seed: sceneSeed, highestHouseNumber: counter, houses: checkedHouses };
}

/** Lists detached documents with consecutive variations starting after the given house. */
export function listHouseVariants(
	document: HouseDocument,
	count: number
): readonly HouseDocument[] {
	const house = validateHouse(document);
	const variantCount = readCount(
		count,
		'variant count',
		/* Exact arithmetic: minimum length of a nonempty list. */ 1
	);
	readCount(house.variation + variantCount, 'last variation');
	return Array.from({ length: variantCount }, (_, index) => ({
		...structuredClone(house),
		variation: house.variation + index + 1
	}));
}

/** Lists the available typologies in vocabulary order. */
export function listTypologies(): readonly TypologyId[] {
	return [...typologyIds];
}

/** Lists the available styles in vocabulary order. */
export function listStyles(): readonly StyleId[] {
	return [...styleIds];
}
