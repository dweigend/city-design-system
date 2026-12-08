import type { Gui } from '../../core/gui';
import {
	buildHouse,
	createHouseBuildContext,
	listHouseVariants,
	readHouse,
	validateHouse,
	type HouseBuildContextOptions,
	type HouseDocument,
	type HouseEdit,
	type Part,
	type PartKind,
	type PartOptions,
	type PartSpec,
	type SceneDocument,
	type SceneEdit
} from '../../world/house';
import { createEditorGui, createPartGui, houseTarget } from './gui';
import type { HouseHandle, PartHandle } from './types';

export function createHouseEntry(
	initial: HouseDocument,
	readScene: () => SceneDocument,
	apply: (edit: SceneEdit) => SceneDocument,
	houseDeleted: () => void,
	contextOptions: HouseBuildContextOptions | undefined
) {
	const { id } = initial;
	const listeners = new Set<() => void>();
	const partEntries = new Map<Part['id'], ReturnType<typeof createPartEntry>>();
	let alive = true;
	let gui: Gui | undefined;

	function currentHouse() {
		const house = alive ? readScene().houses.find((house) => house.id === id) : undefined;
		if (!house) throw new RangeError(`Unknown house ${id}`);
		return house;
	}
	function currentBuild() {
		const house = currentHouse();
		return buildHouse(house, createHouseBuildContext(readScene(), id, contextOptions));
	}
	function subscribe(listener: () => void) {
		listeners.add(listener);
		return () => void listeners.delete(listener);
	}
	function changed() {
		for (const listener of [...listeners]) if (listeners.has(listener)) listener();
	}
	function editHouse(edit: HouseEdit) {
		currentHouse();
		return apply({ action: 'edit-house', houseId: id, edit });
	}
	function createPartEntry(initialPart: Part) {
		const { id: partId, kind, options } = initialPart;
		let partGui: Gui | undefined;
		function currentPart() {
			const part = currentHouse().parts.find(({ id }) => id === partId);
			if (!part) throw new RangeError(`Unknown part ${partId}`);
			return part;
		}
		const part: PartHandle = {
			id: partId,
			kind,
			type: options.type,
			set(settings) {
				// The world validates the edit against the kind and id of the stored part.
				editHouse({ action: 'set-part', kind, partId, settings } as HouseEdit);
				changed();
			},
			delete() {
				editHouse({ action: 'delete-part', partId });
				partEntries.delete(partId);
				partGui?.delete();
				changed();
			},
			read() {
				currentPart();
				const reading = currentBuild().parts.find(({ part }) => 'id' in part && part.id === partId);
				if (!reading) throw new RangeError(`No reading for part ${partId}`);
				// The matched reading belongs to a stored user part.
				return structuredClone(reading) as ReturnType<PartHandle['read']>;
			},
			get gui() {
				return (partGui ??= createPartGui(
					`${id}/${partId}`,
					currentPart,
					part.set,
					subscribe,
					part.delete
				));
			}
		};
		return { part, closeGui: () => partGui?.delete() };
	}
	function handleFor(part: Part) {
		const entry = partEntries.get(part.id) ?? createPartEntry(part);
		partEntries.set(part.id, entry);
		return entry.part;
	}
	const house: HouseHandle = {
		id,
		set(settings) {
			editHouse({ action: 'set', settings });
			changed();
		},
		add<K extends PartKind>(kind: K, options: PartOptions<NoInfer<K>>) {
			// The world validates the kind and options together before appending the part.
			const scene = editHouse({ action: 'add-part', part: { kind, options } as PartSpec });
			const part = scene.houses.find((house) => house.id === id)?.parts.at(-1);
			if (!part || part.kind !== kind) throw new Error('House edit did not append the part');
			const handle = handleFor(part) as PartHandle<K>;
			changed();
			return handle;
		},
		delete() {
			currentHouse();
			apply({ action: 'delete-house', houseId: id });
			alive = false;
			gui?.delete();
			for (const entry of partEntries.values()) entry.closeGui();
			partEntries.clear();
			listeners.clear();
			houseDeleted();
		},
		reroll() {
			editHouse({ action: 'reroll' });
			changed();
		},
		variants: (count) => listHouseVariants(currentHouse(), count),
		read: () => readHouse(currentBuild()),
		readBuild: () => structuredClone(currentBuild()),
		readDocument: () => validateHouse(currentHouse()),
		parts: () => currentHouse().parts.map(handleFor),
		get gui() {
			currentHouse();
			return (gui ??= createEditorGui(target));
		}
	};
	const target = houseTarget(id, currentHouse, house.set, subscribe, {
		reroll: { label: 'Reroll', run: house.reroll },
		delete: { label: 'Delete house', run: house.delete }
	});
	return { house, target };
}
