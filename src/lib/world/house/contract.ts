// House engine contract (HE1, issue #336). Vocabulary and read shapes only: the pipeline that
// builds a HouseDocument arrives in HE4. The target design lives in
// docs/development/house-engine.md; every name here is defined there.

/** The seven part kinds in application order, each with its stage and its types. */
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

/** One body: its role and its number, counted from 1 per role (`wing-1`, `core-1`). */
export type BodyId = `${Role}-${number}`;

/** The sides a port can sit on. */
export const portSides = ['north', 'east', 'south', 'west', 'top', 'bottom'] as const;

/** A side from `portSides`. */
export type PortSide = (typeof portSides)[number];

/** A port of one body, such as `wing-1.east`. */
export type Port = `${BodyId}.${PortSide}`;

/** The target of a part: a role (all its bodies), a body or a port. Absent: the whole house. */
export type PartTarget = Role | BodyId | Port;

/** The house figures, each a function that returns base parts. */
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

/** Options of a `mass` part. `role` gives the new body its role and next number; `on` is what it stands on. */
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

/** Options of a `span` part, from one port to another inside the same house. */
export type SpanOptions = PartOptionsBase<'span'> & { from?: Port; to?: Port };

/** Options of a `frame` part. */
export type FrameOptions = PartOptionsBase<'frame'>;

/** Options of a `dress` part. `shape` names a roof shape of the style; `asset` is the asset id of an `asset` part. Per-type parameters are fixed in HE4. */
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

/** The options a part of kind `K` carries: its type, its target and its parameters. Planned seam: the full per-type parameters are fixed in HE4. */
export type PartOptions<K extends PartKind = PartKind> = PartOptionsByKind[K];

/** One part without identity, as a typology emits it on every build. */
export type PartSpec = {
	[K in PartKind]: Readonly<{ kind: K; options: Readonly<PartOptions<K>> }>;
}[PartKind];

/** A part identity `<type>-<n>`, such as `loggia-1` or `stair-2`, counted per type in the document.
 * Assigned when the part is added and never reused; kind and type never change, so it always names the type. */
export type PartId = `${PartType}-${number}`;

/** The options `part.set` may change: everything except `type`. Kind and type are fixed when a
 * part is added; to change the type, delete the part and add a new one. */
export type PartSettings<K extends PartKind = PartKind> = Partial<Omit<PartOptions<K>, 'type'>>;

/** One user part as the document stores it. */
export type Part = PartSpec & Readonly<{ id: PartId }>;

/** The shared inputs: bounding-box `width` and `height` in meters, `complexity` from 0 to 1. */
export type HouseInputs = Readonly<{ width: number; height: number; complexity: number }>;

/** Where the house stands: parcel cells or a free polygon. Planned seam: fields are fixed in HE3. */
export type HouseSite = Readonly<Record<string, unknown>>;

/** Per-slot overrides of the style's role slots. Planned seam: the value shape is fixed in HE5. */
export type SlotOverrides = Readonly<Record<string, unknown>>;

/** The one document a house is a pure function of. Typology parts are never stored.
 * `addedPartCountsByType` counts every part ever added per type, deleted ones included; the next
 * part of a type gets the id `<type>-<count + 1>`. */
export type HouseDocument = Readonly<{
	version: 'house/1';
	id: string;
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
	Readonly<{ typology: TypologyId; style: StyleId; structure: HouseStructure } & HouseInputs>
>;

/** Whether a part applied, or why it was skipped. */
export type PartStatus = Readonly<
	{ status: 'applied' } | { status: 'skipped'; reason: SkipReason }
>;

/** One part of a build in application order; user parts carry their `id`, typology parts do not. */
export type PartReading = PartStatus & Readonly<{ part: PartSpec | Part }>;

/** The read shape of a build. Planned seams: `checks` is fixed in HE3, `figures` in HE4. */
export type HouseResult = Readonly<{
	figures: unknown;
	checks: unknown;
	parts: readonly PartReading[];
}>;
