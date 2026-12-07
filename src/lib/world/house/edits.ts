import {
	type HouseDocument,
	type HouseEdit,
	type HouseId,
	type Part,
	type SceneDocument,
	type SceneEdit
} from './contract';
import { readCount, readRecord } from './document-fields';
import { createHouseDocument, validateHouse, validateScene } from './documents';
import { applyHouseSettings } from './house-settings';
import { readHouseIdentity, readPartIdentity } from './ids';
import { readPart, readPartKind, readPartSettings, readPartSpec } from './parts';
import { readHouseSeed } from './streams';

function addPart(house: HouseDocument, value: unknown): HouseDocument {
	const spec = readPartSpec(value);
	const { type } = spec.options;
	const number = readCount((house.addedPartCountsByType[type] ?? 0) + 1, `${type} counter`);
	// The id is minted directly from the spec's validated type and next number.
	const part = { id: `${type}-${number}`, ...spec } as Part;
	return {
		...house,
		addedPartCountsByType: { ...house.addedPartCountsByType, [type]: number },
		parts: [...house.parts, part]
	};
}

function findPart(house: HouseDocument, value: unknown): Part {
	const { id } = readPartIdentity(value);
	const part = house.parts.find((candidate) => candidate.id === id);
	if (!part) throw new RangeError(`Unknown part ${id}`);
	return part;
}

function setPart(house: HouseDocument, edit: Record<string, unknown>): HouseDocument {
	const kind = readPartKind(edit.kind);
	const settings = readPartSettings(kind, edit.settings);
	const current = findPart(house, edit.partId);
	if (current.kind !== kind) throw new RangeError(`Part ${current.id} is not a ${kind} part`);
	const { part } = readPart({ ...current, options: { ...current.options, ...settings } });
	return {
		...house,
		parts: house.parts.map((candidate) => (candidate.id === current.id ? part : candidate))
	};
}

function applyHouseEdit(house: HouseDocument, edit: unknown): HouseDocument {
	const { action } = readRecord(edit, 'house edit');
	switch (action) {
		case 'set':
			return applyHouseSettings(
				house,
				readRecord(edit, 'set edit', ['action', 'settings']).settings
			);
		case 'add-part':
			return addPart(house, readRecord(edit, 'add-part edit', ['action', 'part']).part);
		case 'set-part':
			return setPart(
				house,
				readRecord(edit, 'set-part edit', ['action', 'kind', 'partId', 'settings'])
			);
		case 'delete-part': {
			const { partId } = readRecord(edit, 'delete-part edit', ['action', 'partId']);
			const { id } = findPart(house, partId);
			return { ...house, parts: house.parts.filter((part) => part.id !== id) };
		}
		case 'reroll':
			readRecord(edit, 'reroll edit', ['action']);
			return { ...house, variation: readCount(house.variation + 1, 'variation') };
		default:
			throw new TypeError('Unknown house edit action');
	}
}

/** Applies one validated edit to a detached copy. Ids stay fixed and deleted parts stay counted. */
export function createEditedHouse(document: HouseDocument, edit: HouseEdit): HouseDocument {
	return applyHouseEdit(validateHouse(document), edit);
}

function mintHouseId(scene: SceneDocument): { id: HouseId; number: number } {
	const number = readCount(scene.highestHouseNumber + 1, 'highest house number');
	return { id: `house-${number}`, number };
}

function addHouse(scene: SceneDocument, value: unknown): SceneDocument {
	const source = value === undefined ? {} : readRecord(value, 'house source');
	if ('version' in source) {
		const house = validateHouse(source);
		const identity = scene.houses.some(({ id }) => id === house.id)
			? mintHouseId(scene)
			: readHouseIdentity(house.id);
		return {
			...scene,
			highestHouseNumber: Math.max(scene.highestHouseNumber, identity.number),
			houses: [...scene.houses, { ...house, id: identity.id }]
		};
	}
	const { id, number } = mintHouseId(scene);
	const house = applyHouseSettings(
		createHouseDocument({ id, seed: readHouseSeed(id, scene.seed) }),
		source
	);
	return { ...scene, highestHouseNumber: number, houses: [...scene.houses, house] };
}

function findHouse(scene: SceneDocument, value: unknown): HouseDocument {
	const { id } = readHouseIdentity(value);
	const house = scene.houses.find((candidate) => candidate.id === id);
	if (!house) throw new RangeError(`Unknown house ${id}`);
	return house;
}

/** Applies one validated edit to a detached scene. Added houses are appended and adopted
 * houses keep their seed even when their id is taken. */
export function createEditedScene(document: SceneDocument, edit: SceneEdit): SceneDocument {
	const scene = validateScene(document);
	const { action } = readRecord(edit, 'scene edit');
	switch (action) {
		case 'add-house':
			return addHouse(scene, readRecord(edit, 'add-house edit', ['action', 'source']).source);
		case 'edit-house': {
			const { houseId, edit: houseEdit } = readRecord(edit, 'edit-house edit', [
				'action',
				'houseId',
				'edit'
			]);
			const house = findHouse(scene, houseId);
			const editedHouse = applyHouseEdit(house, houseEdit);
			return {
				...scene,
				houses: scene.houses.map((candidate) =>
					candidate.id === house.id ? editedHouse : candidate
				)
			};
		}
		case 'delete-house': {
			const { houseId } = readRecord(edit, 'delete-house edit', ['action', 'houseId']);
			const house = findHouse(scene, houseId);
			return { ...scene, houses: scene.houses.filter(({ id }) => id !== house.id) };
		}
		default:
			throw new TypeError('Unknown scene edit action');
	}
}
