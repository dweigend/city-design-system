import { expect, test } from 'bun:test';
import {
	houseStructures,
	styleIds,
	typologyIds,
	type HouseResult,
	type HouseSettings,
	type PartKind,
	type PartOptions,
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
	set(options: Partial<PartOptions<K>>): void;
	delete(): void;
};
/** A house handle. `gui`: the document fields plus `reroll` and `delete`; children: parts. */
type HouseHandle = {
	set(settings: HouseSettings): void;
	add<K extends PartKind>(kind: K, options: PartOptions<K>): PartHandle<K>;
	read(): HouseResult;
	reroll(): void;
	delete(): void;
};
type SceneJson = Readonly<Record<string, unknown>>;
/** A scene handle. Children: its houses. */
type Scene = {
	addHouse(settings?: HouseSettings): HouseHandle;
	toJSON(): SceneJson;
};
declare const createScene: (source?: Readonly<{ seed?: number }> | SceneJson) => Scene;

const memphisCourtyard: HouseSettings = { typology: 'courtyard', style: 'memphis' };

/** The edits of the target syntax, applied to one house. */
function addEdits(house: HouseHandle) {
	const wing = house.add('mass', { type: 'box', role: 'wing' });
	house.add('cut', { type: 'loggia', on: 'wing-1', story: 2 });
	house.add('dress', { type: 'roof', on: 'core', shape: 'dome' });
	house.add('pose', { type: 'turn', on: 'wing-1', yaw: 0.3 });
	wing.set({ type: 'capsule' });
}

test.todo('a zero-argument house builds and applies all its typology parts', () => {
	const house = createScene().addHouse();
	const { parts } = house.read();
	expect(parts.length).toBeGreaterThan(0);
	expect(parts.every((reading) => reading.status === 'applied')).toBe(true);
});

test.todo('switching style A → B → A restores the identical house', () => {
	const scene = createScene({ seed: 7 });
	const house = scene.addHouse(memphisCourtyard);
	addEdits(house);
	const before = { house: house.read(), scene: scene.toJSON() };
	house.set({ style: 'archigram' });
	house.set({ style: 'memphis' });
	expect({ house: house.read(), scene: scene.toJSON() }).toEqual(before);
});

test.todo('switching typology A → B → A without edits restores the identical house', () => {
	const scene = createScene({ seed: 7 });
	const house = scene.addHouse(memphisCourtyard);
	addEdits(house);
	const before = { house: house.read(), scene: scene.toJSON() };
	house.set({ typology: 'tower' });
	house.set({ typology: 'courtyard' });
	expect({ house: house.read(), scene: scene.toJSON() }).toEqual(before);
});

test.todo('edits made in typology B equal a replay of the final document', () => {
	const switched = createScene({ seed: 7 });
	const house = switched.addHouse(memphisCourtyard);
	house.set({ typology: 'tower' });
	addEdits(house);
	house.set({ typology: 'courtyard' });

	const replayed = createScene({ seed: 7 });
	addEdits(replayed.addHouse(memphisCourtyard));
	expect(switched.toJSON()).toEqual(replayed.toJSON());
	expect(createScene(switched.toJSON()).toJSON()).toEqual(replayed.toJSON());
});

test.todo('a copy taken with toJSON mid-sequence continues identically', () => {
	const scene = createScene({ seed: 7 });
	scene.addHouse(memphisCourtyard).set({ width: 12, height: 10.5, complexity: 0.4 });
	const copy = createScene(scene.toJSON());
	expect(copy.toJSON()).toEqual(scene.toJSON());

	const original = scene.addHouse({ typology: 'tower' });
	const copied = copy.addHouse({ typology: 'tower' });
	addEdits(original);
	addEdits(copied);
	original.reroll();
	copied.reroll();
	expect(copied.read()).toEqual(original.read());
	expect(copy.toJSON()).toEqual(scene.toJSON());
	original.delete();
	copied.delete();
	expect(copy.toJSON()).toEqual(scene.toJSON());
});

test.todo('a part without its target is skipped with a reason and draws no random numbers', () => {
	const plain = createScene({ seed: 7 }).addHouse({ typology: 'tower', style: 'organic' });
	const house = createScene({ seed: 7 }).addHouse({ typology: 'tower', style: 'organic' });
	const annex = house.add('mass', { type: 'box', role: 'annex', on: 'wing-9' });
	house.add('pose', { type: 'turn', on: 'annex', yaw: 0.3 });
	const { parts, figures } = house.read();
	const isUserPart = (reading: PartReading) => 'id' in reading.part;
	const outcome = (reading: PartReading) =>
		reading.status === 'skipped' ? reading.reason : reading.status;
	expect(parts.filter(isUserPart).map(outcome)).toEqual(['missing-target', 'skipped-target']);
	expect(parts.filter((reading) => !isUserPart(reading))).toEqual([...plain.read().parts]);
	expect(figures).toEqual(plain.read().figures);
	annex.delete();
	expect(house.read().parts.filter(isUserPart).map(outcome)).toEqual(['missing-target']);
});

for (const typology of typologyIds)
	for (const structure of houseStructures)
		test.todo(`typology ${typology} builds on structure ${structure}`, () => {
			const house = createScene({ seed: 7 }).addHouse({ typology, structure });
			for (const style of styleIds) {
				house.set({ style });
				const { parts } = house.read();
				expect(parts.every((reading) => reading.status === 'applied')).toBe(true);
			}
		});

test.todo('a loaded roof conserves force from the roof to the ground');

for (let index = 1; index <= 27; index += 1)
	test.todo(`test house th-${String(index).padStart(2, '0')} builds as a typology fixture`);
