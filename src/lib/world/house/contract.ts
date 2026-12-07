// House engine contract (HE1, issue #336): vocabulary as data, document and read shapes, and the
// signatures of the world functions HE4 delivers. No rule runs here yet. The target design lives
// in docs/development/house-engine.md; every name here is defined there.

import type { Random } from '../../core/random';

/** The seven part kinds in application order (stage, then kind), each with its stage and its types. */
export const partKinds = [
	{
		kind: 'mass',
		stage: 'body',
		types: ['box', 'round', 'chamfer', 'capsule', 'pod', 'ribbon', 'basement']
	},
	{
		kind: 'pose',
		stage: 'body',
		types: ['turn', 'polar', 'twist', 'setback', 'cantilever', 'hang']
	},
	{
		kind: 'cut',
		stage: 'body',
		types: ['court', 'well', 'passage', 'arch', 'recess', 'loggia', 'sink', 'pierce']
	},
	{ kind: 'shell', stage: 'body', types: ['plate', 'perforated', 'band', 'tensile-sail'] },
	{ kind: 'span', stage: 'body', types: ['deck', 'stair', 'ramp', 'tube'] },
	{
		kind: 'frame',
		stage: 'structure',
		types: ['grid', 'braced', 'diagrid', 'exoskeleton', 'mast', 'fanned-truss']
	},
	{ kind: 'dress', stage: 'dress', types: ['roof', 'opening', 'field', 'planting', 'asset'] }
] as const;

type PartKindRow = (typeof partKinds)[number];

/** What a part does: one of the seven kinds. */
export type PartKind = PartKindRow['kind'];

/** The pipeline stage that applies a kind: body, structure (inside bear) or dress. */
export type PartStage = PartKindRow['stage'];

/** Which variant of a kind a part is; without an argument, the union over all kinds. */
export type PartType<K extends PartKind = PartKind> = Extract<
	PartKindRow,
	{ kind: K }
>['types'][number];

/** Types of the `mass` kind. */
export type MassType = PartType<'mass'>;
/** Types of the `pose` kind. */
export type PoseType = PartType<'pose'>;
/** Types of the `cut` kind. */
export type CutType = PartType<'cut'>;
/** Types of the `shell` kind. */
export type ShellType = PartType<'shell'>;
/** Types of the `span` kind. */
export type SpanType = PartType<'span'>;
/** Types of the `frame` kind. */
export type FrameType = PartType<'frame'>;
/** Types of the `dress` kind. */
export type DressType = PartType<'dress'>;

/** The one shared list of body roles, the same in every typology and style. */
export const houseRoles = ['base', 'core', 'wing', 'shaft', 'crown', 'annex'] as const;

/** A role from `houseRoles`. As a target, a bare role addresses all bodies of that role. */
export type Role = (typeof houseRoles)[number];

/** A body a typology emits: its role and its number per role in emission order (`wing-1`). */
export type TypologyBodyId = `${Role}-${number}`;

/** A body a user adds: the id of the `mass` part that created it (`capsule-1`). */
export type UserBodyId = `${MassType}-${number}`;

/** One body of a house, emitted by its typology or added by a user. */
export type BodyId = TypologyBodyId | UserBodyId;

/** The sides a port can sit on. */
export const portSides = ['north', 'east', 'south', 'west', 'top', 'bottom'] as const;

/** A side from `portSides`. */
export type PortSide = (typeof portSides)[number];

/** A port of one body, such as `wing-1.east` or `capsule-1.top`. */
export type Port = `${BodyId}.${PortSide}`;

/** The target of a part: a role (all its bodies), one body or one port. Absent: the whole house. */
export type PartTarget = Role | BodyId | Port;

/** The typologies: functions that emit the base parts of a house. */
export const typologyIds = ['courtyard', 'row', 'tower', 'hall'] as const;

/** A typology from `typologyIds`. */
export type TypologyId = (typeof typologyIds)[number];

/** The shape vocabularies: body profiles, roofs, openings, rims and role slots. */
export const styleIds = ['neutral', 'memphis', 'archigram', 'organic'] as const;

/** A style from `styleIds`. */
export type StyleId = (typeof styleIds)[number];

/** The load paths. `frame` here is the load path, separate from a deletable `frame` part. */
export const houseStructures = ['stack', 'frame'] as const;

/** A load path from `houseStructures`. */
export type HouseStructure = (typeof houseStructures)[number];

/** Why a part was skipped. A skipped part draws no random numbers and skips its dependants. */
export const skipReasons = ['missing-target', 'skipped-target', 'no-fit', 'collision'] as const;

/** A reason from `skipReasons`. */
export type SkipReason = (typeof skipReasons)[number];

type PartOptionsBase<K extends PartKind> = { type: PartType<K>; on?: PartTarget };

/** Options of a `mass` part. `role` is fixed at add; the body is addressed by the part id. */
export type MassOptions = PartOptionsBase<'mass'> & {
	role: Role;
	through?: readonly (Role | BodyId)[];
	width?: number;
	stories?: number;
};

/** Options of a `pose` part. Angles in radians. */
export type PoseOptions = PartOptionsBase<'pose'> & {
	yaw?: number;
	pitch?: number;
	roll?: number;
	angle?: number;
};

/** Options of a `cut` part. `story` counts from the ground story. */
export type CutOptions = PartOptionsBase<'cut'> & { story?: number };

/** Options of a `shell` part. */
export type ShellOptions = PartOptionsBase<'shell'>;

/** Options of a `span` part, from one port to another of the same house. */
export type SpanOptions = PartOptionsBase<'span'> & { from: Port; to: Port };

/** Options of a `frame` part. */
export type FrameOptions = PartOptionsBase<'frame'>;

/** Options of a `dress` part. `shape` names a roof shape of the style; `asset` is the asset id
 * of an `asset` part. */
export type DressOptions = PartOptionsBase<'dress'> & { shape?: string; asset?: string };

type PartOptionsByKind = {
	mass: MassOptions;
	pose: PoseOptions;
	cut: CutOptions;
	shell: ShellOptions;
	span: SpanOptions;
	frame: FrameOptions;
	dress: DressOptions;
};

/** The options a part of kind `K` carries: type, target and parameters. Planned seam: the full
 * per-type parameters are fixed in HE4. */
export type PartOptions<K extends PartKind = PartKind> = PartOptionsByKind[K];

/** One part without identity, with resolved numbers, as a build reads a typology part. */
export type PartSpec = {
	[K in PartKind]: Readonly<{ kind: K; options: Readonly<PartOptions<K>> }>;
}[PartKind];

/** A part identity `<type>-<n>`, such as `loggia-1`, counted per type and never reused. */
export type PartId = `${PartType}-${number}`;

type PartOfKind<K extends PartKind> = {
	[T in PartType<K>]: Readonly<{
		id: `${T}-${number}`;
		kind: K;
		options: Readonly<PartOptions<K> & { type: T }>;
	}>;
}[PartType<K>];

/** One user part as the document stores it. Kind, `options.type` and the id prefix agree. */
export type Part = { [K in PartKind]: PartOfKind<K> }[PartKind];

type PartSettingsOfKind<K extends PartKind> = Partial<Omit<PartOptions<K>, 'type' | 'role'>> & {
	type?: never;
	role?: never;
};

/** The options `part.set` may change. Kind, type and, for `mass`, role are fixed at add;
 * to change them, delete the part and add a new one. Distributes over the kinds. */
export type PartSettings<K extends PartKind = PartKind> = K extends PartKind
	? PartSettingsOfKind<K>
	: never;

/** The shared inputs: bounding-box `width` and `height` in meters, `complexity` from 0 to 1. */
export type HouseInputs = Readonly<{ width: number; height: number; complexity: number }>;

/** Where the house stands: parcel cells or a free polygon. Planned seam: fields fixed in HE3. */
export type HouseSite = Readonly<Record<string, unknown>>;

/** Per-slot overrides of the style's role slots. Planned seam: value shape fixed in HE5. */
export type SlotOverrides = Readonly<Record<string, unknown>>;

/** A house id `house-<n>`, minted from the scene's `addedHouseCount` and never reused. */
export type HouseId = `house-${number}`;

/** The one document a house is a pure function of. Typology parts are never stored.
 * `addedPartCountsByType` counts every part ever added per type, deleted ones included; the
 * next part of a type gets the id `<type>-<count + 1>`. A new part is appended to `parts`. */
export type HouseDocument = Readonly<{
	version: 'house/1';
	id: HouseId;
	seed: number;
	variation: number;
	site: HouseSite;
	typology: TypologyId;
	style: StyleId;
	structure: HouseStructure;
	inputs: HouseInputs;
	slots: SlotOverrides;
	addedPartCountsByType: Readonly<Partial<Record<PartType, number>>>;
	parts: readonly Part[];
}>;

/** The fields a caller may set on a house in one call; omitted fields keep their value. */
export type HouseSettings = Partial<
	Readonly<
		{
			typology: TypologyId;
			style: StyleId;
			structure: HouseStructure;
			site: HouseSite;
			slots: SlotOverrides;
		} & HouseInputs
	>
>;

/** The scene document: its seed, the house counter and the houses in insertion order.
 * House ids are `house-<addedHouseCount + 1>`; minting skips ids already in the scene. */
export type SceneDocument = Readonly<{
	version: 'scene/1';
	seed: number;
	addedHouseCount: number;
	houses: readonly HouseDocument[];
}>;

/** One body a part on a bare role did not fit, with the reason. */
export type SkippedBody = Readonly<{ body: BodyId; reason: SkipReason }>;

/** Whether a part applied, or why it was skipped. A part on a bare role applies when it fits at
 * least one body and lists the bodies it did not fit. */
export type PartStatus = Readonly<
	| { status: 'applied'; skippedBodies: readonly SkippedBody[] }
	| { status: 'skipped'; reason: SkipReason }
>;

/** One part of a build in application order. User parts carry their `id`, typology parts do not.
 * Drawn typology numbers appear resolved; a skipped part shows none, because it never drew. */
export type PartReading = PartStatus & Readonly<{ part: PartSpec | Part }>;

/** The read shape of a build. Planned seams: `checks` is fixed in HE3, `figures` in HE4. */
export type HouseResult = Readonly<{
	figures: unknown;
	checks: unknown;
	parts: readonly PartReading[];
}>;

/** A built house: its read shape plus the geometry `projectHouse` draws. Planned seam: HE4. */
export type HouseBuild = HouseResult & Readonly<{ geometry: unknown }>;

/** What a build reads beyond the document. Planned seam: the address space and neighbor faces
 * are fixed in HE3. The cache key of a build is the document and this whole context. */
export type HouseBuildContext = Readonly<{
	engineRevision: string;
	addressSpace: unknown;
	neighborFaces: unknown;
}>;

/** A typology number drawn only when its part's target check passed. */
export type DrawnNumber = () => number;

/** Typology part options: every number may be a `DrawnNumber`. */
export type TypologyPartOptions<K extends PartKind> = {
	[F in keyof PartOptions<K>]: PartOptions<K>[F] extends number | undefined
		? PartOptions<K>[F] | DrawnNumber
		: PartOptions<K>[F];
};

/** One part as a typology emits it; numbers may be drawn lazily. */
export type TypologyPart = {
	[K in PartKind]: Readonly<{ kind: K; options: Readonly<TypologyPartOptions<K>> }>;
}[PartKind];

/** What a typology reads: the inputs, `stories` derived from `height` and the story height of
 * the address space, and `random`, the stream keyed `typology/<typologyId>/<variation>`. */
export type TypologyInput = HouseInputs & Readonly<{ stories: number; random: Random }>;

/** A typology: a pure step list that emits the base parts of a house in order. */
export type Typology = (input: TypologyInput) => readonly TypologyPart[];

/** Options for a new house document; omitted settings take the engine defaults (HE4). */
export type HouseDocumentOptions = Readonly<{
	id: HouseId;
	sceneSeed: number;
	settings?: HouseSettings;
}>;

/** One edit of a house document. */
export type HouseEdit =
	| Readonly<{ action: 'set'; settings: HouseSettings }>
	| Readonly<{ action: 'add-part'; part: PartSpec }>
	| Readonly<{ action: 'set-part'; partId: PartId; settings: PartSettings }>
	| Readonly<{ action: 'delete-part'; partId: PartId }>
	| Readonly<{ action: 'reroll' }>;

/** One edit of a scene document. A new house is appended to `houses`. */
export type SceneEdit =
	| Readonly<{ action: 'add-house'; source?: HouseSettings | HouseDocument }>
	| Readonly<{ action: 'edit-house'; houseId: HouseId; edit: HouseEdit }>
	| Readonly<{ action: 'delete-house'; houseId: HouseId }>;

/** The world functions HE4 exports from `world/house`. They own every document rule; the facade
 * only calls them. All are pure and return detached data. */
export type HouseFunctions = Readonly<{
	/** Creates a house document; `seed` defaults to `Random.create({ seed: sceneSeed }).derive('house/' + id).seed`. */
	createHouseDocument(options: HouseDocumentOptions): HouseDocument;
	/** Creates the document after one edit: id minting, counters, switching, reroll. */
	createEditedHouse(document: HouseDocument, edit: HouseEdit): HouseDocument;
	/** Creates an empty scene document. */
	createSceneDocument(options: Readonly<{ seed: number }>): SceneDocument;
	/** Creates the scene after one edit: house ids, adoption, deletion. */
	createEditedScene(scene: SceneDocument, edit: SceneEdit): SceneDocument;
	/** Lists `count` detached documents with variations `variation + 1` … `variation + count`. */
	listHouseVariants(document: HouseDocument, count: number): readonly HouseDocument[];
	/** Builds a house from its document and context; equal arguments give equal builds. */
	buildHouse(document: HouseDocument, context: HouseBuildContext): HouseBuild;
	/** Reads the detached read shape of a build. */
	readHouse(build: HouseBuild): HouseResult;
	/** Validates decoded data as a house document; throws TypeError or RangeError. */
	validateHouse(data: unknown): HouseDocument;
	/** Validates decoded data as a scene document; throws TypeError or RangeError. */
	validateScene(data: unknown): SceneDocument;
	/** Lists the typology ids in `typologyIds` order. */
	listTypologies(): readonly TypologyId[];
	/** Lists the style ids in `styleIds` order. */
	listStyles(): readonly StyleId[];
	/** Creates one typology part; used inside typology step lists. */
	createPart<K extends PartKind>(kind: K, options: TypologyPartOptions<K>): TypologyPart;
}>;
