import { expect, test } from 'bun:test';
import {
	houseStructures,
	styleIds,
	typologyIds,
	type HouseDocument,
	type HouseResult,
	type HouseSettings,
	type PartKind,
	type PartOptions,
	type PartSettings,
	type PartReading
} from './index';

// Accepted public examples of the house engine (C-43, house-engine.md "Contract examples").
// They are written in the target syntax before any runtime exists and stay `test.todo` until
// the engine (HE4) and the facade (HE5) land. HE5 moves this file to `src/lib/facade/catalog`,
// replaces the declarations below with `import { createScene } from '#lib/catalog'` and turns
// each `test.todo` into `test`. Run them early with `bun test --todo`.

// Facade handle shapes the examples rely on; owned by `facade/catalog` from HE5. GUI seam
// (house-engine.md "Handles and the GUI seam", reference only): each handle also gets `gui`, a
// `GuiTarget` from `core/gui` (#343). Scene and house handles are `GuiContainer`s whose
// `children()` are their houses and parts; parts are never flattened into `house.gui`.

/** A part handle edits its own options only. `gui`: the part options plus `delete`. */
type PartHandle<K extends PartKind> = {
	set(settings: PartSettings<K>): void;
	delete(): void;
};
/** A house handle. `gui`: the document fields plus `reroll` and `delete`; children: parts. */
type HouseHandle = {
	set(settings: HouseSettings): void;
	add<K extends PartKind>(kind: K, options: PartOptions<K>): PartHandle<K>;
	read(): HouseResult;
	reroll(): void;
	/** Detached documents that differ only in `variation`; adds nothing to the scene. */
	variants(count: number): readonly HouseDocument[];
	delete(): void;
};
/** The scene as `toJSON` writes it and `createScene` restores it. */
type SceneDocument = Readonly<{
	version: 'scene/1';
	seed: number;
	houses: readonly HouseDocument[];
}>;
/** A scene handle. Children: its houses. `addHouse(document)` adopts a document. */
type Scene = {
	addHouse(source?: HouseSettings | HouseDocument): HouseHandle;
	toJSON(): SceneDocument;
};
declare const createScene: (source?: Readonly<{ seed?: number }> | SceneDocument) => Scene;

const memphisCourtyardSettings: HouseSettings = { typology: 'courtyard', style: 'memphis' };

/** The edits of the target syntax, applied to one house. */
function addTargetSyntaxEdits(house: HouseHandle) {
	const wingPart = house.add('mass', { type: 'box', role: 'wing' });
	house.add('cut', { type: 'loggia', on: 'wing-1', story: 2 });
	house.add('dress', { type: 'roof', on: 'core-1', shape: 'dome' });
	house.add('dress', { type: 'asset', on: 'core-1', asset: 'porthole' });
	house.add('pose', { type: 'turn', on: 'wing', yaw: 0.3 });
	wingPart.set({ stories: 3 });
}

/** Whether a reading belongs to a user part; typology parts carry no id. */
const isUserPart = (reading: PartReading) => 'id' in reading.part;

/** The status of a reading, or its skip reason. */
const readOutcome = (reading: PartReading) =>
	reading.status === 'skipped' ? reading.reason : reading.status;

test.todo('a zero-argument house builds and applies all its typology parts', () => {
	const defaultHouse = createScene().addHouse();
	const { parts } = defaultHouse.read();
	expect(parts.length).toBeGreaterThan(0);
	expect(parts.every((reading) => reading.status === 'applied')).toBe(true);
});

test.todo('switching style A → B → A restores the identical house', () => {
	const scene = createScene({ seed: 7 });
	const house = scene.addHouse(memphisCourtyardSettings);
	addTargetSyntaxEdits(house);
	const stateBeforeSwitch = { house: house.read(), scene: scene.toJSON() };
	house.set({ style: 'archigram' });
	house.set({ style: 'memphis' });
	expect({ house: house.read(), scene: scene.toJSON() }).toEqual(stateBeforeSwitch);
});

test.todo('switching typology A → B → A without edits restores the identical house', () => {
	const scene = createScene({ seed: 7 });
	const house = scene.addHouse(memphisCourtyardSettings);
	addTargetSyntaxEdits(house);
	const stateBeforeSwitch = { house: house.read(), scene: scene.toJSON() };
	house.set({ typology: 'tower' });
	house.set({ typology: 'courtyard' });
	expect({ house: house.read(), scene: scene.toJSON() }).toEqual(stateBeforeSwitch);
});

test.todo('edits made in typology B equal a replay of the final document', () => {
	const switchedScene = createScene({ seed: 7 });
	const switchedHouse = switchedScene.addHouse(memphisCourtyardSettings);
	switchedHouse.set({ typology: 'tower' });
	addTargetSyntaxEdits(switchedHouse);
	switchedHouse.set({ typology: 'courtyard' });

	const replayedScene = createScene({ seed: 7 });
	addTargetSyntaxEdits(replayedScene.addHouse(memphisCourtyardSettings));
	expect(switchedScene.toJSON()).toEqual(replayedScene.toJSON());
	expect(createScene(switchedScene.toJSON()).toJSON()).toEqual(replayedScene.toJSON());
});

test.todo('a scene restored from toJSON mid-sequence continues identically', () => {
	const originalScene = createScene({ seed: 7 });
	originalScene
		.addHouse(memphisCourtyardSettings)
		.set({ width: 12, height: 10.5, complexity: 0.4 });
	const restoredScene = createScene(originalScene.toJSON());
	expect(restoredScene.toJSON()).toEqual(originalScene.toJSON());
	expect(originalScene.toJSON().version).toBe('scene/1');

	const originalTower = originalScene.addHouse({ typology: 'tower' });
	const restoredTower = restoredScene.addHouse({ typology: 'tower' });
	addTargetSyntaxEdits(originalTower);
	addTargetSyntaxEdits(restoredTower);
	originalTower.reroll();
	restoredTower.reroll();
	expect(restoredTower.read()).toEqual(originalTower.read());
	expect(restoredScene.toJSON()).toEqual(originalScene.toJSON());
	originalTower.delete();
	restoredTower.delete();
	expect(restoredScene.toJSON()).toEqual(originalScene.toJSON());
});

test.todo('part ids name their type, count per type and are never reused', () => {
	const house = createScene({ seed: 7 }).addHouse(memphisCourtyardSettings);
	const firstLoggiaPart = house.add('cut', { type: 'loggia', on: 'wing-1', story: 1 });
	house.add('cut', { type: 'loggia', on: 'wing-1', story: 2 });
	house.add('dress', { type: 'roof', on: 'core-1', shape: 'dome' });
	firstLoggiaPart.delete();
	house.add('cut', { type: 'loggia', on: 'wing-1', story: 3 });
	const userPartIds = house.read().parts.flatMap(({ part }) => ('id' in part ? [part.id] : []));
	expect(userPartIds).toEqual(['loggia-2', 'loggia-3', 'roof-1']);
});

test.todo('a part without its target is skipped with a reason and draws no random numbers', () => {
	const towerSettings: HouseSettings = { typology: 'tower', style: 'organic' };
	const untouchedTower = createScene({ seed: 7 }).addHouse(towerSettings);
	const editedTower = createScene({ seed: 7 }).addHouse(towerSettings);
	const annexPart = editedTower.add('mass', { type: 'box', role: 'annex', on: 'wing-9' });
	editedTower.add('pose', { type: 'turn', on: 'annex-1', yaw: 0.3 });
	const { parts, figures } = editedTower.read();
	expect(parts.filter(isUserPart).map(readOutcome)).toEqual(['missing-target', 'skipped-target']);
	expect(parts.filter((reading) => !isUserPart(reading))).toEqual([...untouchedTower.read().parts]);
	expect(figures).toEqual(untouchedTower.read().figures);
	annexPart.delete();
	expect(editedTower.read().parts.filter(isUserPart).map(readOutcome)).toEqual(['missing-target']);
});

test.todo('an adopted document keeps its id when free and gets a fresh id otherwise', () => {
	const sourceScene = createScene({ seed: 7 });
	sourceScene.addHouse(memphisCourtyardSettings);
	const [courtyardDocument] = sourceScene.toJSON().houses;

	const emptyScene = createScene({ seed: 7 });
	emptyScene.addHouse(courtyardDocument);
	expect(emptyScene.toJSON().houses.map(({ id }) => id)).toEqual([courtyardDocument.id]);

	sourceScene.addHouse(courtyardDocument);
	const [sourceHouseId, adoptedHouseId] = sourceScene.toJSON().houses.map(({ id }) => id);
	expect(sourceHouseId).toBe(courtyardDocument.id);
	expect(adoptedHouseId).not.toBe(courtyardDocument.id);
});

test.todo('variants are detached documents that differ only in variation', () => {
	const scene = createScene({ seed: 7 });
	const courtyardHouse = scene.addHouse(memphisCourtyardSettings);
	addTargetSyntaxEdits(courtyardHouse);
	const sceneBeforeVariants = scene.toJSON();
	const [courtyardDocument] = sceneBeforeVariants.houses;
	const courtyardVariants = courtyardHouse.variants(3);
	expect(courtyardVariants).toHaveLength(3);
	expect(scene.toJSON()).toEqual(sceneBeforeVariants);
	for (const courtyardVariant of courtyardVariants)
		expect({ ...courtyardVariant, variation: 0 }).toEqual({ ...courtyardDocument, variation: 0 });
	expect(new Set(courtyardVariants.map(({ variation }) => variation)).size).toBe(3);
	scene.addHouse(courtyardVariants[0]);
	expect(scene.toJSON().houses).toHaveLength(2);
});

for (const typology of typologyIds)
	for (const structure of houseStructures)
		test.todo(`typology ${typology} builds on structure ${structure} in every style`, () => {
			const house = createScene({ seed: 7 }).addHouse({ typology, structure });
			for (const style of styleIds) {
				house.set({ style });
				const { parts } = house.read();
				expect(parts.every((reading) => reading.status === 'applied')).toBe(true);
			}
		});

test.todo('a loaded roof conserves force from the roof to the ground');

const testHouseCount = 27;
for (let testHouseNumber = 1; testHouseNumber <= testHouseCount; testHouseNumber += 1)
	test.todo(
		`test house th-${String(testHouseNumber).padStart(2, '0')} builds as a typology fixture`
	);
