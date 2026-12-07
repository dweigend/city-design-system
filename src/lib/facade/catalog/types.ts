import type { Gui } from '../../core/gui';
import type {
	HouseBuild,
	HouseDocument,
	HouseId,
	HouseResult,
	HouseSettings,
	PartIdOfKind,
	PartKind,
	PartOptions,
	PartSettings,
	PartType,
	SceneDocument,
	UserPartReading
} from '../../world/house';

/** A detached scene document and its builds, both in house insertion order. */
export interface SceneReading {
	readonly document: SceneDocument;
	readonly houses: readonly Readonly<{ id: HouseId; build: HouseBuild }>[];
}

/** Live owner of a scene document and its houses. */
export interface SceneHandle {
	/** The scene GUI's local identity. */
	readonly id: string;
	/** The scene seed used by the world to derive seeds for new houses. */
	readonly seed: number;
	/** Adds a house from settings or adopts a detached copy of a house document. */
	addHouse(source?: HouseSettings | HouseDocument): HouseHandle;
	/** Reads fresh, detached builds and the document they came from. */
	read(): SceneReading;
	/** Lists live house handles in insertion order. */
	houses(): readonly HouseHandle[];
	/** Serializes a detached document, including the house and part counters. */
	toJSON(): SceneDocument;
	/** Scene actions and house controls in insertion order. */
	readonly gui: Gui;
}

/** Live editor for one house in a scene. Operations on a deleted house throw RangeError. */
export interface HouseHandle {
	/** The house's scene-local identity. */
	readonly id: HouseId;
	/** Applies a partial edit in world document units. Omitted fields keep their values. */
	set(this: void, settings: HouseSettings): void;
	/** Appends a user part of the given kind and returns its live handle. */
	add<K extends PartKind>(kind: K, options: PartOptions<NoInfer<K>>): PartHandle<K>;
	/** Deletes the house and invalidates its part handles. */
	delete(this: void): void;
	/** Advances the current house variation by one. */
	reroll(this: void): void;
	/** Reads detached documents for the next count variations without advancing the current one. */
	variants(count: number): readonly HouseDocument[];
	/** Reads detached figures, checks and ordered part readings from the current build. */
	read(): HouseResult;
	/** Reads detached geometry and results from the current build in scene context. */
	readBuild(): HouseBuild;
	/** Reads a detached document with the current settings, variation and part counters. */
	readDocument(): HouseDocument;
	/** Lists live user part handles in document insertion order. */
	parts(): readonly PartHandle[];
	/** Edits this house's inputs and templates, and dispatches its actions. */
	readonly gui: Gui;
}

/** Live editor for a user part. Operations on a deleted part or house throw RangeError. */
export interface PartHandle<K extends PartKind = PartKind> {
	/** The part's house-local identity. */
	readonly id: PartIdOfKind<K>;
	/** The part kind, fixed when added. */
	readonly kind: K;
	/** The part type, fixed when added. */
	readonly type: PartType<K>;
	/** Applies a partial edit in world document units, preserving identity. */
	set(this: void, settings: PartSettings<K>): void;
	/** Deletes the part from its house. */
	delete(this: void): void;
	/** Reads the detached applied or skipped result from the current house build. */
	read(): UserPartReading;
	/** The part's own controls and actions. */
	readonly gui: Gui;
}
