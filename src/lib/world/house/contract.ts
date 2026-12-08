// House engine contract (HE1, issue #336): vocabulary as data, document and read shapes, and the
// world function signatures.

import type { Bounds3, Vec2, Vec3 } from '../../core/geometry';
import type { CellRef } from '../../domain/address-space';
import type { AddressLatticeVariant } from '../../domain/city-volume';
import type { ArchitectureSite, ArchitectureSizing, SiteEdge } from '../architecture-site';
import type { BodyFace, ModuleInfrastructurePort, WaterStorage } from '../../domain/module-body';
import type { DressField } from '../../domain/house-dress';
import { frameBarTypes, type FrameBar, type StructuralChecks } from '../architecture-structure';
import type { Anchor } from '../../core/object';
import type { ParcelHouseLayout } from './parcel-layout';
import type { Random } from '../../core/random';

/** The seven part kinds in application order (phase, then kind), each with its phase and its types. */
export const partKinds = [
	{
		kind: 'mass',
		phase: 'body',
		types: ['box', 'round', 'chamfer', 'capsule', 'pod', 'ribbon', 'basement', 'prism']
	},
	{
		kind: 'pose',
		phase: 'body',
		types: ['turn', 'polar', 'twist', 'setback', 'cantilever', 'hang']
	},
	{
		kind: 'cut',
		phase: 'body',
		types: ['court', 'well', 'passage', 'arch', 'recess', 'loggia', 'sink', 'pierce', 'trim']
	},
	{ kind: 'shell', phase: 'body', types: ['plate', 'perforated', 'band', 'tensile-sail'] },
	{ kind: 'span', phase: 'body', types: ['deck', 'stair', 'ramp', 'tube'] },
	{
		kind: 'frame',
		phase: 'structure',
		types: frameBarTypes
	},
	{ kind: 'dress', phase: 'dress', types: ['roof', 'opening', 'field', 'planting', 'asset'] }
] as const;

type PartKindRow = (typeof partKinds)[number];

/** What a part does: one of the seven kinds. */
export type PartKind = PartKindRow['kind'];

/** The pipeline phase that applies a kind: body, structure (inside bear) or dress. Not the
 * render stage of `scene/stage`. */
export type PartPhase = PartKindRow['phase'];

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

/** The one shared list of body roles, the same in every typology and style. `world/house` owns
 * the names; `domain/house-dress` (HE2) keys its per-role rows by the same plain strings. */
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

/** The shape vocabularies: body profiles, roofs, openings and rims per body role. `world/house` owns
 * the names; `domain/house-dress` (HE2) keys its style rows by the same plain strings. */
export const styleIds = ['neutral', 'memphis', 'archigram', 'organic'] as const;

/** A style from `styleIds`. */
export type StyleId = (typeof styleIds)[number];

/** The load paths. `frame` here is the load path, separate from a deletable `frame` part. */
export const houseStructures = ['stack', 'frame'] as const;

/** A load path from `houseStructures`. */
export type HouseStructure = (typeof houseStructures)[number];

/** Why a part, or one of its target bodies, was skipped. `missing-target`: a named role, body or
 * port does not exist. `skipped-target`: it names a body whose `mass` part, typology or user, was
 * skipped. `no-fit` and `collision`: the part does not fit the body. Draws are keyed per body, so
 * a `missing-target` or `skipped-target` body causes no draw for that body; a body evaluated for
 * fit may draw its geometry parameters. */
export const skipReasons = ['missing-target', 'skipped-target', 'no-fit', 'collision'] as const;

/** A reason from `skipReasons`. */
export type SkipReason = (typeof skipReasons)[number];

/** A part's target `on`: a bare role addresses every body of that role, a body or a port one body.
 * Absent, a `pose`, `cut`, `shell`, `frame` or `dress` part acts on every body of the house,
 * exactly like a bare role covering all roles. */
type PartOptionsBase<K extends PartKind> = { type: PartType<K>; on?: PartTarget };

/** Options of a `mass` part. `role` is fixed at add; the body is addressed by the part id.
 * `on: '<body>'` stands on top of that body, `on: '<body>.<side>'` is attached at that side; never
 * a bare role. Absent, the body stands on the site. `through` lists the bodies the mass runs
 * through; a mass applies only when its `on` and every `through` body resolve and it fits. */
export type MassOptions = Omit<PartOptionsBase<'mass'>, 'on'> & {
	on?: BodyId | Port;
	role: Role;
	through?: readonly BodyId[];
	width?: number;
	depth?: number;
	stories?: number;
	offsetM?: Vec2;
	elevationM?: number;
	insetM?: number;
	/** Convex CCW footprint in polygon-site coordinates, required by prism. */
	outlineM?: readonly Vec2[];
	/** Exact height of an addressed prism in meters. */
	heightM?: number;
};

/** Options of a `pose` part. Angles in radians. */
export type PoseOptions = PartOptionsBase<'pose'> & {
	yaw?: number;
	pitch?: number;
	roll?: number;
	angle?: number;
	pivot?: Vec3;
	offset?: Vec3;
	stepM?: number;
	reachM?: number;
	dropM?: number;
	radiusM?: number;
};

/** Options of a `cut` part. `story` counts architectural stories from 1, the ground floor. */
export type CutOptions = PartOptionsBase<'cut'> & {
	story?: number;
	depthM?: number;
	widthM?: number;
	heightM?: number;
	rimM?: number;
	side?: PortSide;
};

/** Options of a `shell` part. */
export type ShellOptions = PartOptionsBase<'shell'> & {
	thicknessM?: number;
	bandHeightM?: number;
	pitchM?: number;
	bandCount?: number;
	sagRatio?: number;
};

/** Options of a `span` part, from one port to another of the same house. A span names its two
 * ports and never a single target; it applies only when both ports resolve and it fits. */
export type SpanOptions = Omit<PartOptionsBase<'span'>, 'on'> & {
	on?: never;
	from: Port;
	to: Port;
	maxSpanM?: number;
	widthM?: number;
	clearanceM?: number;
};

/** Options of a `frame` part. */
export type FrameOptions = PartOptionsBase<'frame'> & { bayM?: number; offsetM?: number };

/** Options of a `dress` part. `shape` names a roof shape of the style; `asset` is the asset id
 * of an `asset` part. */
export type DressOptions = PartOptionsBase<'dress'> & {
	shape?: string;
	asset?: string;
	family?: string;
	forceKN?: number;
	side?: PortSide;
	pitchM?: number;
	sizeM?: number;
};

type PartOptionsByKind = {
	mass: MassOptions;
	pose: PoseOptions;
	cut: CutOptions;
	shell: ShellOptions;
	span: SpanOptions;
	frame: FrameOptions;
	dress: DressOptions;
};

/** The options a part of kind `K` carries: type, target and parameters. */
export type PartOptions<K extends PartKind = PartKind> = PartOptionsByKind[K];

type PartSpecOfKind<K extends PartKind> = Readonly<{ kind: K; options: Readonly<PartOptions<K>> }>;

/** One part without identity, with resolved numbers, as a build reads a typology part. */
export type PartSpec = { [K in PartKind]: PartSpecOfKind<K> }[PartKind];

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

/** The id of a part of kind `K`, such as `loggia-1` for a `cut`. */
export type PartIdOfKind<K extends PartKind> = `${PartType<K>}-${number}`;

/** Every option key of every kind. */
type PartOptionKey = { [K in PartKind]: keyof PartOptions<K> }[PartKind];

type PartSettingsOfKind<K extends PartKind> = Partial<Omit<PartOptions<K>, 'type' | 'role'>> & {
	type?: never;
	role?: never;
} & { [F in Exclude<PartOptionKey, keyof PartOptions<K>>]?: never };

/** The options `part.set` may change. Kind, type and, for `mass`, role are fixed at add;
 * to change them, delete the part and add a new one. Option keys of other kinds are excluded, so
 * settings of kinds with different option keys never pass for each other. Distributes over the
 * kinds. */
export type PartSettings<K extends PartKind = PartKind> = K extends PartKind
	? PartSettingsOfKind<K>
	: never;

/** The shared inputs: bounding-box `width` and `height` in meters, `complexity` from 0 to 1. */
export type HouseInputs = Readonly<{ width: number; height: number; complexity: number }>;

/** Reads neighbor faces by default. Both forms of `false` suppress them. */
export type HouseAlignment = false | Readonly<{ neighbors?: boolean }>;

/** Parcel plan cells in a shared block, or a CCW footprint in local XY meters. The polygon
 * is turned about its local origin in radians then translated by `at` in world XY meters. */
export type HouseSite = Readonly<
	| { kind: 'parcel'; cells: readonly string[]; align?: HouseAlignment }
	| {
			kind: 'polygon';
			at?: Vec2;
			rotate?: number;
			footprint?: readonly Vec2[];
			/** Repeatable fine-cell source for this site's courtyard typology. */
			parcelLayout?: ParcelHouseLayout;
			/** Geometry already recorded at this site, bound to its original typology. */
			recorded?: Readonly<{
				typology: TypologyId;
				prisms: readonly Extract<Part, { id: `prism-${number}` }>[];
			}>;
			align?: HouseAlignment;
	  }
>;

/** Per-slot overrides of the style's material role slots. Planned seam: value shape fixed in HE5. */
export type SlotOverrides = Readonly<Record<string, unknown>>;

/** A house id `house-<n>` with a positive integer `n`; never reused within a scene. */
export type HouseId = `house-${number}`;

/** The one document a house is a pure function of. Typology parts are never stored. `seed`
 * starts the house stream `Random.create({ seed })`; typology, dress and user-part streams derive
 * from it by identity.
 * `addedPartCountsByType` counts every part ever added per type, deleted ones included; the
 * next part of a type gets the id `<type>-<count + 1>`. A new part is appended to `parts`. */
export type HouseDocument = Readonly<{
	version: 'house/1';
	id: HouseId;
	seed: number;
	/** Starts at 0; `reroll()` increments it. */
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

/** The scene document (`scene/1`): its seed, the house counter and the houses in insertion order.
 * A new house gets `house-<highestHouseNumber + 1>`. Minting or adopting `house-<k>` sets
 * `highestHouseNumber` to `max(highestHouseNumber, k)`, so no id is minted twice. Adoption keeps a free
 * id and mints the next one otherwise. Not the `scene` layer. */
export type SceneDocument = Readonly<{
	version: 'scene/1';
	seed: number;
	highestHouseNumber: number;
	houses: readonly HouseDocument[];
}>;

/** How a part fared on one body it targets. No body reads `applied` inside a skipped part. */
export type BodyReading = Readonly<
	{ body: BodyId } & ({ status: 'applied' } | { status: 'skipped'; reason: SkipReason })
>;

/** Whether a part applied, or why it was skipped, with one `bodies` entry per target body.
 * Order: the `on` body first, then `through` in listed order; a `span` lists `from`, then `to`
 * (one entry when both are on one body); a role, or no `on`, lists its bodies in application order.
 * The part's `reason` is the reason of its first non-applied entry.
 * - Any-target parts (a bare role, or no `on` for `pose`, `cut`, `shell`, `frame`, `dress`): every
 *   body of the role or house, skipped masses' bodies included (`skipped-target`); the part applies
 *   when it fits at least one body. A role without bodies lists none: `missing-target`.
 * - One body or port: that one entry.
 * - All-target parts (`span`, `mass` with `on` or `through`): when a target fails or the part fails
 *   as a whole, every entry reads `skipped`: failed targets with their own reason, resolved bodies
 *   with the part's reason (the first failed target's, else `no-fit` or `collision`).
 * - A `mass` without `on` and `through` stands on the site and lists none. */
export type PartStatus = Readonly<
	| { status: 'applied'; bodies: readonly BodyReading[] }
	| { status: 'skipped'; reason: SkipReason; bodies: readonly BodyReading[] }
>;

/** The body a reading names: required on a `mass` reading, absent on every other kind. */
type ReadingBody<K extends PartKind> = K extends 'mass' ? { body: BodyId } : { body?: never };

type PartReadingOfKind<K extends PartKind> = Readonly<
	{ part: PartSpecOfKind<K> | PartOfKind<K> } & ReadingBody<K>
>;

/** One part of a build in application order. User parts carry their `id`, typology parts do not.
 * A `mass` reading carries `body`, the body it creates (`wing-1`, `box-2`); other readings carry
 * none. Drawn numbers appear resolved; a part skipped before its draws shows none. */
export type PartReading = PartStatus & { [K in PartKind]: PartReadingOfKind<K> }[PartKind];

/** The reading of one user part, as `part.read()` returns it. */
export type UserPartReading = PartStatus &
	{ [K in PartKind]: Readonly<{ part: PartOfKind<K> } & ReadingBody<K>> }[PartKind];

/** Counts and metric measurements of a built house. */
export type HouseFigures = Readonly<{
	bodyCount: number;
	partCount: number;
	appliedPartCount: number;
	skippedPartCount: number;
	footprintAreaM2: number;
	grossFloorAreaM2: number;
	heightM: number;
	stories: number;
	volumeM3: number;
	totalLoadKN: number;
}>;

/** Placed body surfaces, metric extent and plan outline. */
export type HouseBodyGeometry = Readonly<{
	id: BodyId;
	role: Role;
	type: MassType;
	slot: string;
	bounds: Bounds3;
	footprintM: readonly Vec2[];
	elevationM: number;
	heightM: number;
	stories: number;
	faces: readonly BodyFace[];
	polygonalFaces: readonly (readonly Vec3[])[];
	infrastructurePorts: readonly ModuleInfrastructurePort[];
	waterStorage: readonly WaterStorage[];
}>;

/** Body shell or surveyed shell, expressed as world-space polygons. */
export type HouseShellGeometry = Readonly<{
	id: string;
	body: BodyId;
	type: ShellType;
	slot: string;
	thicknessM: number;
	faces: readonly (readonly Vec3[])[];
}>;

/** Fitted span between two named ports, expressed as world-space polygons. */
export type HouseSpanGeometry = Readonly<{
	id: string;
	type: SpanType;
	from: Port;
	to: Port;
	slot: string;
	faces: readonly (readonly Vec3[])[];
}>;

export type DressSurface = Readonly<{
	id: string;
	body: BodyId;
	slot: string;
	faces: readonly (readonly Vec3[])[];
}>;

export type HouseRoofGeometry = DressSurface &
	Readonly<{
		shape: 'wedge' | 'cone' | 'dome';
	}>;

/** An exterior cladding field with its measured area and material surface. */
export type HouseFieldGeometry = Omit<DressSurface, 'faces'> & DressField;

/** A registered asset placement on a body, in world meters and radians. */
export type HouseAssetGeometry = Omit<DressSurface, 'faces'> &
	Readonly<{
		asset: string;
		positionM: Vec3;
		yaw: number;
		seed: number;
	}>;

/** Anchored and surfaced dress geometry grouped by its part type. */
export type HouseDressGeometry = Readonly<{
	roofs: readonly HouseRoofGeometry[];
	rims: readonly DressSurface[];
	canopies: readonly DressSurface[];
	openings: readonly DressSurface[];
	fields: readonly HouseFieldGeometry[];
	plantings: readonly DressSurface[];
	assets: readonly HouseAssetGeometry[];
}>;

/** The metric geometry projected by the scene layer. */
export type HouseGeometry = Readonly<{
	bodies: readonly HouseBodyGeometry[];
	shells: readonly HouseShellGeometry[];
	spans: readonly HouseSpanGeometry[];
	frameBars: readonly FrameBar[];
	/** Load-bearing frame segments. Empty for stack. */
	structureBars: readonly FrameBar[];
	dress: HouseDressGeometry;
}>;

/** The detached read shape of a build. */
export type HouseResult = Readonly<{
	figures: HouseFigures;
	checks: StructuralChecks;
	parts: readonly PartReading[];
}>;

/** A built house: its read shape plus the geometry projectHouse draws. */
export type HouseBuild = HouseResult &
	Readonly<{
		geometry: HouseGeometry;
		anchors: readonly Anchor[];
		parcel?: Readonly<{
			columns: readonly Readonly<{ id: string; bodies: readonly BodyId[]; fromStorey: number }>[];
			sharedCourtAccessible: boolean;
		}>;
	}>;

/** Source for the parcel sites of the scene and settings for its free polygons. */
export type HouseBuildContextOptions = Readonly<{
	block?: ArchitectureSite;
	sizing?: ArchitectureSizing;
	lattice?: AddressLatticeVariant;
	engineRevision?: string;
}>;

/** An outward edge of another house, with its scene or city address and elevation range. */
export type HouseNeighborFace = SiteEdge & Readonly<{ house: string; topZ: number }>;

/** Shared address space, selected cell IDs and document-derived neighbors. A build's cache key
 * includes the document and its whole context. The address space and lattice are references to
 * the block when supplied for a parcel. Cell IDs and neighbor faces are detached readings. */
export type HouseBuildContext = Readonly<{
	engineRevision: string;
	addressSpace: ArchitectureSite['space'];
	lattice: ArchitectureSite['lattice'];
	/** Available for reservation checks even when the house uses its own polygon cells. */
	blockSpace?: ArchitectureSite['space'];
	siteCells: readonly CellRef[];
	rights?: ArchitectureSite['rights'];
	neighborFaces: readonly HouseNeighborFace[];
}>;

/** A typology number drawn only when its part's target check passed. */
export type DrawnNumber = () => number;

/** Typology part options: every number may be a `DrawnNumber`; options that must stay absent
 * (`span` `on`) are never widened. */
export type TypologyPartOptions<K extends PartKind> = {
	[F in keyof PartOptions<K>]: [NonNullable<PartOptions<K>[F]>] extends [never]
		? PartOptions<K>[F]
		: PartOptions<K>[F] extends number | undefined
			? PartOptions<K>[F] | DrawnNumber
			: PartOptions<K>[F];
};

/** One part as a typology emits it; numbers may be drawn lazily. */
export type TypologyPart = {
	[K in PartKind]: Readonly<{ kind: K; options: Readonly<TypologyPartOptions<K>> }>;
}[PartKind];

/** What a typology reads: the inputs, `stories` derived from `height` and the story height of
 * the address space, and `random`, the house stream's child `typology/<typologyId>/<variation>`.
 * A typology derives one child `<bodyId>/<purpose>` per body and drawn number. */
export type TypologyInput = HouseInputs &
	Readonly<{
		/** Fitted section depth in meters. Width is the fitted section width. */
		depth: number;
		/** Fitted section center in site-local XY meters. */
		offsetM: Vec2;
		stories: number;
		random: Random;
	}>;

/** A typology: a pure step list that emits the base parts of a house in order. */
export type Typology = (input: TypologyInput) => readonly TypologyPart[];

/** Options for a new house document. `id` defaults to `house-1`; `seed` defaults to
 * `Random.create().derive('house/<id>').seed`, the seed a scene with the default scene seed
 * gives that id; omitted settings take the engine defaults (HE4). */
export type HouseDocumentOptions = Readonly<{
	id?: HouseId;
	seed?: number;
	settings?: HouseSettings;
}>;

/** Options for a new scene document. `seed` defaults to 1, the default of `core/random`. */
export type SceneDocumentOptions = Readonly<{ seed?: number }>;

type SetPartEdit = {
	[K in PartKind]: Readonly<{
		action: 'set-part';
		kind: K;
		partId: PartIdOfKind<K>;
		settings: PartSettings<K>;
	}>;
}[PartKind];

/** One edit of a house document. */
export type HouseEdit =
	| Readonly<{ action: 'set'; settings: HouseSettings }>
	| Readonly<{ action: 'add-part'; part: PartSpec }>
	| SetPartEdit
	| Readonly<{ action: 'delete-part'; partId: PartId }>
	| Readonly<{ action: 'reroll' }>;

/** One edit of a scene document. A new house is appended to `houses`. A house added without a
 * source or from settings gets the seed `Random.create({ seed: scene.seed }).derive('house/<id>')
 * .seed`; an adopted document keeps its seed. A `HouseDocument` source is told apart from
 * `HouseSettings` by its `version`. */
export type SceneEdit =
	| Readonly<{ action: 'add-house'; source?: HouseSettings | HouseDocument }>
	| Readonly<{ action: 'edit-house'; houseId: HouseId; edit: HouseEdit }>
	| Readonly<{ action: 'delete-house'; houseId: HouseId }>;

/** The world functions HE4 exports from `world/house`. They own every document rule and every
 * default; the facade only calls them. All are pure and return detached data. Every function that
 * takes a document or an edit validates it like `validateHouse`: `TypeError` for a malformed
 * shape or settings of the wrong kind, `RangeError` for an unknown or malformed house or part id
 * and for an invalid count. */
export type HouseFunctions = Readonly<{
	/** Creates a house document; see `HouseDocumentOptions` for the defaults. */
	createHouseDocument(options?: HouseDocumentOptions): HouseDocument;
	/** Creates the document after one edit: part ids, counters, switching, reroll. */
	createEditedHouse(document: HouseDocument, edit: HouseEdit): HouseDocument;
	/** Creates an empty scene document; see `SceneDocumentOptions` for the default seed. */
	createSceneDocument(options?: SceneDocumentOptions): SceneDocument;
	/** Creates the scene after one edit: house ids, house seeds, adoption, deletion. */
	createEditedScene(scene: SceneDocument, edit: SceneEdit): SceneDocument;
	/** Lists `count` (an integer of at least 1) detached documents with variations
	 * `variation + 1` … `variation + count`. */
	listHouseVariants(document: HouseDocument, count: number): readonly HouseDocument[];
	/** Creates the build context of one house of a scene: the address space of its site and the
	 * neighbor faces from the other houses' documents, never their builds. */
	createHouseBuildContext(
		scene: SceneDocument,
		houseId: HouseId,
		options?: HouseBuildContextOptions
	): HouseBuildContext;
	/** Builds a house from its document and context; equal arguments give equal builds. */
	buildHouse(document: HouseDocument, context: HouseBuildContext): HouseBuild;
	/** Reads the detached read shape of a build. */
	readHouse(build: HouseBuild): HouseResult;
	/** Validates decoded data as a house document; only `house-<n>` ids pass. Throws TypeError or
	 * RangeError. */
	validateHouse(data: unknown): HouseDocument;
	/** Validates decoded data as a scene document; throws TypeError or RangeError. */
	validateScene(data: unknown): SceneDocument;
	/** Lists the typology ids in `typologyIds` order. */
	listTypologies(): readonly TypologyId[];
	/** Lists the style ids in `styleIds` order. */
	listStyles(): readonly StyleId[];
	/** Creates one typology part; used inside typology step lists. */
	createTypologyPart<K extends PartKind>(kind: K, options: TypologyPartOptions<K>): TypologyPart;
}>;
