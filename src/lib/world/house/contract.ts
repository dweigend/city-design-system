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
		types: ['court', 'shaft', 'passage', 'arch', 'recess', 'loggia', 'sink', 'pierce']
	},
	{ kind: 'shell', stage: 'body', types: ['plate', 'perforated', 'band', 'tensile-sail'] },
	{ kind: 'span', stage: 'body', types: ['deck', 'stair', 'ramp', 'tube'] },
	{
		kind: 'frame',
		stage: 'structure',
		types: ['box', 'braced', 'diagrid', 'exoskeleton', 'mast', 'fanned-truss']
	},
	{ kind: 'dress', stage: 'dress', types: ['roof', 'opening', 'field', 'planting', 'asset'] }
] as const;

type KindRow = (typeof partKinds)[number];

/** What a part does: one of the seven kinds. */
export type PartKind = KindRow['kind'];

/** The pipeline stage that applies a kind: body, structure (inside bear) or dress. */
export type PartStage = KindRow['stage'];

/** Which variant of a kind a part is; without an argument, the union over all kinds. */
export type PartType<K extends PartKind = PartKind> = Extract<
	KindRow,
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

/** A role name from `houseRoles`. */
export type RoleName = (typeof houseRoles)[number];

/** The name of a body: a role, numbered when several bodies share it (`wing-1`, `wing-2`). */
export type Role = RoleName | `${RoleName}-${number}`;

/** A named port of a body, such as `wing-1.east`. The port names are open (see house-engine.md). */
export type Port = `${Role}.${string}`;

/** The target of a part: a role or a port. An absent target means the whole house. */
export type PartTarget = Role | Port;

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

type PartBase<K extends PartKind> = { type: PartType<K>; on?: PartTarget };

/** Options of a `mass` part. `role` names the new body; `on` is the body it stands on. */
export type MassOptions = PartBase<'mass'> & {
	role: RoleName;
	through?: readonly Role[];
	width?: number;
	stories?: number;
};

/** Options of a `pose` part. Angles in radians. */
export type PoseOptions = PartBase<'pose'> & {
	yaw?: number;
	pitch?: number;
	roll?: number;
	angle?: number;
};

/** Options of a `cut` part. `story` counts from the ground story. */
export type CutOptions = PartBase<'cut'> & { story?: number };

/** Options of a `shell` part. */
export type ShellOptions = PartBase<'shell'>;

/** Options of a `span` part, from one port to another inside the same house. */
export type SpanOptions = PartBase<'span'> & { from?: Port; to?: Port };

/** Options of a `frame` part. */
export type FrameOptions = PartBase<'frame'>;

/** Options of a `dress` part. `shape` names a roof shape of the style. */
export type DressOptions = PartBase<'dress'> & { shape?: string };

type OptionsByKind = {
	mass: MassOptions;
	pose: PoseOptions;
	cut: CutOptions;
	shell: ShellOptions;
	span: SpanOptions;
	frame: FrameOptions;
	dress: DressOptions;
};

/** The options a part of kind `K` carries: its type, its target and its parameters. */
export type PartOptions<K extends PartKind = PartKind> = OptionsByKind[K];

/** One part without identity, as a typology emits it on every build. */
export type PartSpec = {
	[K in PartKind]: Readonly<{ kind: K; options: Readonly<PartOptions<K>> }>;
}[PartKind];

/** A part identity, assigned from `HouseDocument.nextPart` and never reused. */
export type PartId = string;

/** One user part as the document stores it. */
export type Part = PartSpec & Readonly<{ id: PartId }>;

/** The shared inputs: bounding-box `width` and `height` in meters, `complexity` from 0 to 1. */
export type HouseInputs = Readonly<{ width: number; height: number; complexity: number }>;

/** Where the house stands: parcel cells or a free polygon. Fields are fixed in HE3. */
export type HouseSite = Readonly<Record<string, unknown>>;

/** Per-slot overrides of the style's role slots. The value shape is fixed in HE2. */
export type SlotOverrides = Readonly<Record<string, unknown>>;

/** The one document a house is a pure function of. Typology parts are never stored. */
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
	nextPart: number;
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

/** The read shape of a build. `figures` and `checks` are fixed in HE3 and HE4. */
export type HouseResult = Readonly<{
	figures: unknown;
	checks: unknown;
	parts: readonly PartReading[];
}>;
