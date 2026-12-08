import { createGui, createObjectTarget, type Gui } from '../../core/gui';
import {
	createEditedScene,
	createSceneDocument,
	validateScene,
	type HouseBuildContextOptions,
	type HouseDocument,
	type HouseId,
	type SceneDocument,
	type SceneDocumentOptions,
	type SceneEdit
} from '../../world/house';
import { createHouseEntry } from './house';
import type { SceneHandle } from './types';

/** Opens a live scene. Omit the source for world defaults, supply seed options for an empty
 * scene, or supply a document to validate and detach. Build reads resolve sites against the
 * current scene and the supplied context options. Invalid documents throw world errors.
 */
export function createScene(
	source?: SceneDocumentOptions | SceneDocument,
	contextOptions?: HouseBuildContextOptions
): SceneHandle {
	let document =
		source && typeof source === 'object' && 'version' in source
			? validateScene(source)
			: createSceneDocument(source);
	const id = 'scene';
	const label = 'Scene';
	const listeners = new Set<() => void>();
	const entries = new Map<HouseId, ReturnType<typeof createHouseEntry>>();
	let gui: Gui | undefined;
	function apply(edit: SceneEdit) {
		document = createEditedScene(document, edit);
		return document;
	}
	function changed() {
		for (const listener of [...listeners]) if (listeners.has(listener)) listener();
	}
	function entryFor(house: HouseDocument) {
		const entry =
			entries.get(house.id) ??
			createHouseEntry(
				house,
				() => document,
				apply,
				() => {
					entries.delete(house.id);
					changed();
				},
				contextOptions
			);
		entries.set(house.id, entry);
		return entry;
	}
	const scene: SceneHandle = {
		id,
		seed: document.seed,
		addHouse(source) {
			const house = apply({ action: 'add-house', source }).houses.at(-1);
			if (!house) throw new Error('Scene edit did not append a house');
			const entry = entryFor(house);
			changed();
			return entry.house;
		},
		read: () => ({
			document: scene.toJSON(),
			houses: scene.houses().map((house) => ({ id: house.id, build: house.readBuild() }))
		}),
		houses: () => document.houses.map((house) => entryFor(house).house),
		toJSON: () => validateScene(document),
		get gui() {
			if (gui) return gui;
			const target = createObjectTarget({}, undefined, {
				id,
				label,
				actions: { addHouse: { label: 'Add house', run: () => scene.addHouse() } }
			});
			gui = createGui({
				id,
				label,
				children: () => [
					{ gui: target },
					...document.houses.map((house) => ({ gui: entryFor(house).target }))
				],
				subscribe(listener) {
					listeners.add(listener);
					return () => void listeners.delete(listener);
				}
			});
			return gui;
		}
	};
	return scene;
}
