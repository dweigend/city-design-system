import { expect, test } from 'bun:test';
import {
	houseStructures,
	partKinds,
	styleIds,
	typologyIds,
	type HouseDocument,
	type HouseResult,
	type HouseSettings,
	type Part,
	type PartKind,
	type PartOptions,
	type PartReading,
	type PartSettings,
	type SceneDocument
} from './index';

// Accepted public examples of the house engine (C-43, house-engine.md "Contract examples").
// They are written in the target syntax before any runtime exists and stay `test.todo` until
// their milestone (the prefix of each name) lands. HE5 moves this file to
// `src/lib/facade/catalog`, replaces the declarations below with
// `import { createScene } from '#lib/catalog'` and turns each `test.todo` into `test`.
// Run them early with `bun test --todo`.

// Facade handle shapes the examples rely on; owned by `facade/catalog` from HE5. Every handle
// calls the world functions of `world/house` and holds no rule. GUI seam (house-engine.md
// "Handles and the GUI seam", reference only): each handle also gets `gui`, a `GuiTarget` from
// `core/gui` (#343). Scene and house handles are `GuiContainer`s whose `children()` are their
// houses and parts; parts are never flattened into `house.gui`.

/** A part handle edits its own options only. `gui`: the part options plus `delete`. */
type PartHandle<K extends PartKind> = {
	read(): Part;
	set(settings: PartSettings<K>): void;
	delete(): void;
};
/** A house handle. `gui`: the document fields plus `reroll` and `delete`; children: parts. */
type HouseHandle = {
	set(settings: HouseSettings): void;
	add<K extends PartKind>(kind: K, options: PartOptions<K>): PartHandle<K>;
	listParts(): readonly PartHandle<PartKind>[];
	read(): HouseResult;
	reroll(): void;
	/** Detached documents with variations `variation + 1` … `variation + count`. */
	variants(count: number): readonly HouseDocument[];
	delete(): void;
};
/** A scene handle. Children: its houses. `addHouse(document)` adopts a document. */
type Scene = {
	addHouse(source?: HouseSettings | HouseDocument): HouseHandle;
	listHouses(): readonly HouseHandle[];
	toJSON(): SceneDocument;
};
declare const createScene: (source?: Readonly<{ seed?: number }> | SceneDocument) => Scene;

const memphisCourtyardSettings: HouseSettings = {
	typology: 'courtyard',
	style: 'memphis',
	width: 12,
	height: 10.5,
	complexity: 0.4
};

/** The edits of the target syntax, applied to one house. */
function addTargetSyntaxEdits(house: HouseHandle) {
	const wingPart = house.add('mass', { type: 'box', role: 'wing' });
	house.add('cut', { type: 'loggia', on: 'wing-1', story: 2 });
	house.add('dress', { type: 'roof', on: 'core-1', shape: 'dome' });
	house.add('dress', { type: 'asset', on: 'core-1', asset: 'porthole' });
	house.add('pose', { type: 'turn', on: 'wing', yaw: 0.3 });
	wingPart.set({ stories: 3 });
}

/** A scene with one memphis courtyard carrying the target-syntax edits. */
function createEditedCourtyardScene() {
	const scene = createScene({ seed: 7 });
	const courtyardHouse = scene.addHouse(memphisCourtyardSettings);
	addTargetSyntaxEdits(courtyardHouse);
	return { scene, courtyardHouse };
}

/** Whether a reading belongs to a user part; typology parts carry no id. */
const isUserPart = (reading: PartReading) => 'id' in reading.part;

/** The status of a reading, or its skip reason. */
const readOutcome = (reading: PartReading) =>
	reading.status === 'skipped' ? reading.reason : reading.status;

/** The ids of the user parts in application order. */
const readUserPartIds = (house: HouseHandle) =>
	house.read().parts.flatMap(({ part }) => ('id' in part ? [part.id] : []));

test.todo('HE5: a zero-argument house builds and applies all its typology parts', () => {
	const defaultHouse = createScene().addHouse();
	const { parts } = defaultHouse.read();
	expect(parts.length).toBeGreaterThan(0);
	expect(parts.every((reading) => reading.status === 'applied')).toBe(true);
});

test.todo('HE5: the target-syntax parts all apply on the memphis courtyard', () => {
	const { courtyardHouse } = createEditedCourtyardScene();
	const userReadings = courtyardHouse.read().parts.filter(isUserPart);
	expect(userReadings).toHaveLength(5);
	expect(userReadings.map(readOutcome)).toEqual(Array(5).fill('applied'));
});

test.todo('HE5: switching style A → B → A changes the house and restores it exactly', () => {
	const { scene, courtyardHouse } = createEditedCourtyardScene();
	const untouchedCourtyard = createEditedCourtyardScene();
	courtyardHouse.set({ style: 'archigram' });
	expect(scene.toJSON().houses[0].style).toBe('archigram');
	expect(courtyardHouse.read()).not.toEqual(untouchedCourtyard.courtyardHouse.read());
	courtyardHouse.set({ style: 'memphis' });
	expect(courtyardHouse.read()).toEqual(untouchedCourtyard.courtyardHouse.read());
	expect(scene.toJSON()).toEqual(untouchedCourtyard.scene.toJSON());
});

test.todo('HE5: switching typology A → B → A without edits restores the house exactly', () => {
	const { scene, courtyardHouse } = createEditedCourtyardScene();
	const untouchedCourtyard = createEditedCourtyardScene();
	courtyardHouse.set({ typology: 'tower' });
	expect(scene.toJSON().houses[0].typology).toBe('tower');
	expect(courtyardHouse.read()).not.toEqual(untouchedCourtyard.courtyardHouse.read());
	courtyardHouse.set({ typology: 'courtyard' });
	expect(courtyardHouse.read()).toEqual(untouchedCourtyard.courtyardHouse.read());
	expect(scene.toJSON()).toEqual(untouchedCourtyard.scene.toJSON());
});

test.todo('HE5: edits made in typology B equal a replay of the final document', () => {
	const switchedScene = createScene({ seed: 7 });
	const switchedHouse = switchedScene.addHouse(memphisCourtyardSettings);
	switchedHouse.set({ typology: 'tower' });
	addTargetSyntaxEdits(switchedHouse);
	switchedHouse.set({ typology: 'courtyard' });

	const replayed = createEditedCourtyardScene();
	expect(switchedHouse.read()).toEqual(replayed.courtyardHouse.read());
	expect(switchedScene.toJSON()).toEqual(replayed.scene.toJSON());
	expect(createScene(switchedScene.toJSON()).toJSON()).toEqual(replayed.scene.toJSON());
});

test.todo('HE5: reroll changes the house; variants are the next variations', () => {
	const { scene, courtyardHouse } = createEditedCourtyardScene();
	const resultBeforeReroll = courtyardHouse.read();
	courtyardHouse.reroll();
	expect(courtyardHouse.read()).not.toEqual(resultBeforeReroll);
	const sceneBeforeVariants = scene.toJSON();
	const [courtyardDocument] = sceneBeforeVariants.houses;
	const courtyardVariants = courtyardHouse.variants(3);
	expect(scene.toJSON()).toEqual(sceneBeforeVariants);
	expect(courtyardVariants.map(({ variation }) => variation)).toEqual([
		courtyardDocument.variation + 1,
		courtyardDocument.variation + 2,
		courtyardDocument.variation + 3
	]);
	for (const courtyardVariant of courtyardVariants)
		expect({ ...courtyardVariant, variation: courtyardDocument.variation }).toEqual(
			courtyardDocument
		);
	scene.addHouse(courtyardVariants[0]);
	expect(scene.listHouses()).toHaveLength(2);
});

test.todo('HE5: a scene restored from toJSON mid-sequence continues identically', () => {
	const originalScene = createScene({ seed: 7 });
	originalScene.addHouse(memphisCourtyardSettings);
	originalScene.addHouse({ typology: 'row' }).delete();
	const restoredScene = createScene(originalScene.toJSON());
	expect(restoredScene.toJSON()).toEqual(originalScene.toJSON());
	expect(originalScene.toJSON()).toMatchObject({ version: 'scene/1', addedHouseCount: 2 });

	const originalTower = originalScene.addHouse({ typology: 'tower' });
	const restoredTower = restoredScene.addHouse({ typology: 'tower' });
	addTargetSyntaxEdits(originalTower);
	addTargetSyntaxEdits(restoredTower);
	originalTower.reroll();
	restoredTower.reroll();
	expect(restoredTower.read()).toEqual(originalTower.read());
	expect(restoredScene.toJSON()).toEqual(originalScene.toJSON());
	expect(restoredScene.toJSON().houses.map(({ id }) => id)).toEqual(['house-1', 'house-3']);
});

test.todo('HE5: a restored scene lists its houses and their parts as handles', () => {
	const { scene, courtyardHouse } = createEditedCourtyardScene();
	const restoredScene = createScene(scene.toJSON());
	const [restoredCourtyard] = restoredScene.listHouses();
	expect(restoredCourtyard.read()).toEqual(courtyardHouse.read());
	const restoredParts = restoredCourtyard.listParts();
	expect(restoredParts.map((partHandle) => partHandle.read().id)).toEqual([
		'box-1',
		'loggia-1',
		'roof-1',
		'asset-1',
		'turn-1'
	]);
	restoredParts[1].delete();
	expect(restoredCourtyard.listParts()).toHaveLength(4);
});

test.todo('HE5: parts apply by kind, then typology before user, then insertion order', () => {
	const house = createScene({ seed: 7 }).addHouse(memphisCourtyardSettings);
	house.add('pose', { type: 'turn', on: 'box-1', yaw: 0.3 });
	house.add('mass', { type: 'box', role: 'annex' });
	const { parts } = house.read();
	const kindOrder = partKinds.map(({ kind }) => kind);
	const kindRanks = parts.map(({ part }) => kindOrder.indexOf(part.kind));
	expect(kindRanks).toEqual(kindRanks.toSorted((first, second) => first - second));
	const massReadings = parts.filter(({ part }) => part.kind === 'mass');
	expect(massReadings.map(isUserPart)).toEqual([
		...Array<boolean>(massReadings.length - 1).fill(false),
		true
	]);
	const userReadings = parts.filter(isUserPart);
	expect(userReadings.map(({ part }) => part.kind)).toEqual(['mass', 'pose']);
	expect(userReadings.map(readOutcome)).toEqual(['applied', 'applied']);
});

test.todo('HE5: part ids name their type, count per type and are never reused', () => {
	const house = createScene({ seed: 7 }).addHouse(memphisCourtyardSettings);
	const firstLoggiaPart = house.add('cut', { type: 'loggia', on: 'wing-1', story: 1 });
	house.add('cut', { type: 'loggia', on: 'wing-1', story: 2 });
	house.add('dress', { type: 'roof', on: 'core-1', shape: 'dome' });
	firstLoggiaPart.delete();
	house.add('cut', { type: 'loggia', on: 'wing-1', story: 3 });
	expect(readUserPartIds(house)).toEqual(['loggia-2', 'loggia-3', 'roof-1']);
});

test.todo('HE5: a part without its target is skipped with a reason and draws nothing', () => {
	const towerSettings: HouseSettings = { typology: 'tower', style: 'organic' };
	const untouchedTower = createScene({ seed: 7 }).addHouse(towerSettings);
	const editedTower = createScene({ seed: 7 }).addHouse(towerSettings);
	const annexPart = editedTower.add('mass', { type: 'box', role: 'annex', on: 'wing-9' });
	editedTower.add('pose', { type: 'turn', on: 'box-1', yaw: 0.3 });
	const { parts, figures } = editedTower.read();
	expect(parts.filter(isUserPart).map(readOutcome)).toEqual(['missing-target', 'skipped-target']);
	expect(parts.filter((reading) => !isUserPart(reading))).toEqual([...untouchedTower.read().parts]);
	expect(figures).toEqual(untouchedTower.read().figures);
	annexPart.delete();
	expect(editedTower.read().parts.filter(isUserPart).map(readOutcome)).toEqual(['missing-target']);
});

test.todo(
	'HE5: deleting the first of two user bodies keeps the second one’s parts in place',
	() => {
		const house = createScene({ seed: 7 }).addHouse(memphisCourtyardSettings);
		const firstBoxPart = house.add('mass', { type: 'box', role: 'annex' });
		house.add('mass', { type: 'box', role: 'annex' });
		house.add('cut', { type: 'loggia', on: 'box-2', story: 1 });
		firstBoxPart.delete();
		const loggiaReading = house
			.read()
			.parts.find(({ part }) => 'id' in part && part.id === 'loggia-1');
		expect(loggiaReading?.status).toBe('applied');
		expect(loggiaReading?.part.options.on).toBe('box-2');
	}
);

test.todo('HE5: switching to a typology with more wings moves no user part', () => {
	const house = createScene({ seed: 7 }).addHouse({ typology: 'tower' });
	house.add('mass', { type: 'capsule', role: 'wing' });
	house.add('cut', { type: 'loggia', on: 'capsule-1', story: 1 });
	const partsBeforeSwitch = house.listParts().map((partHandle) => partHandle.read());
	house.set({ typology: 'courtyard' });
	expect(house.listParts().map((partHandle) => partHandle.read())).toEqual(partsBeforeSwitch);
	expect(house.read().parts.filter(isUserPart).map(readOutcome)).toEqual(['applied', 'applied']);
});

test.todo('HE5: an adopted document keeps its id when free and gets a fresh id otherwise', () => {
	const sourceScene = createScene({ seed: 7 });
	sourceScene.addHouse(memphisCourtyardSettings);
	const [courtyardDocument] = sourceScene.toJSON().houses;

	const emptyScene = createScene({ seed: 7 });
	emptyScene.addHouse(courtyardDocument);
	expect(emptyScene.toJSON().houses.map(({ id }) => id)).toEqual(['house-1']);

	sourceScene.addHouse(courtyardDocument);
	expect(sourceScene.toJSON().houses.map(({ id }) => id)).toEqual(['house-1', 'house-2']);
});

for (const typology of typologyIds)
	for (const structure of houseStructures)
		test.todo(`HE4: typology ${typology} builds on structure ${structure} in every style`, () => {
			const house = createScene({ seed: 7 }).addHouse({ typology, structure });
			for (const style of styleIds) {
				house.set({ style });
				const { parts } = house.read();
				expect(parts.some((reading) => !isUserPart(reading) && reading.part.kind === 'mass')).toBe(
					true
				);
				expect(parts.every((reading) => reading.status === 'applied')).toBe(true);
			}
		});

test.todo('HE4: a loaded roof conserves force from the roof to the ground');

const testHouseCount = 27;
for (let testHouseNumber = 1; testHouseNumber <= testHouseCount; testHouseNumber += 1)
	test.todo(
		`HE4: test house th-${String(testHouseNumber).padStart(2, '0')} builds as a typology fixture`
	);
