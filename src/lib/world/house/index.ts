/** Module: Fixes the house engine contract: part vocabulary, house document and read shapes. */
export {
	/** The seven part kinds in application order, each with its stage and its types. */
	partKinds,
	/** The one shared list of body roles, the same in every typology and style. */
	houseRoles,
	/** The sides a port can sit on. */
	portSides,
	/** The house figures, each a function that returns base parts. */
	typologyIds,
	/** The shape vocabularies: body profiles, roofs, openings, rims and role slots. */
	styleIds,
	/** The load paths, separate from a deletable `frame` part. */
	houseStructures,
	/** Why a part was skipped; a skipped part draws no random numbers. */
	skipReasons,
	/** What a part does: one of the seven kinds. */
	type PartKind,
	/** The pipeline stage that applies a kind: body, structure or dress. */
	type PartStage,
	/** Which variant of a kind a part is. */
	type PartType,
	/** Types of the `mass` kind. */
	type MassType,
	/** Types of the `pose` kind. */
	type PoseType,
	/** Types of the `cut` kind. */
	type CutType,
	/** Types of the `shell` kind. */
	type ShellType,
	/** Types of the `span` kind. */
	type SpanType,
	/** Types of the `frame` kind. */
	type FrameType,
	/** Types of the `dress` kind. */
	type DressType,
	/** A role from `houseRoles`; as a target it addresses all bodies of that role. */
	type Role,
	/** One body: its role and its number, counted from 1 (`wing-1`). */
	type BodyId,
	/** A side from `portSides`. */
	type PortSide,
	/** A port of one body, such as `wing-1.east`. */
	type Port,
	/** The target of a part: a role, a body or a port; absent means the whole house. */
	type PartTarget,
	/** A typology from `typologyIds`. */
	type TypologyId,
	/** A style from `styleIds`. */
	type StyleId,
	/** A load path from `houseStructures`. */
	type HouseStructure,
	/** A reason from `skipReasons`. */
	type SkipReason,
	/** Options of a `mass` part. */
	type MassOptions,
	/** Options of a `pose` part, angles in radians. */
	type PoseOptions,
	/** Options of a `cut` part. */
	type CutOptions,
	/** Options of a `shell` part. */
	type ShellOptions,
	/** Options of a `span` part between two ports of the same house. */
	type SpanOptions,
	/** Options of a `frame` part. */
	type FrameOptions,
	/** Options of a `dress` part. */
	type DressOptions,
	/** The options a part of one kind carries: type, target and parameters. */
	type PartOptions,
	/** The options `part.set` may change: everything except `type`. */
	type PartSettings,
	/** One part without identity, as a typology emits it on every build. */
	type PartSpec,
	/** A part identity `<type>-<n>`, such as `loggia-1`, counted per type; never reused. */
	type PartId,
	/** One user part as the document stores it. */
	type Part,
	/** The shared inputs `width`, `height` (meters) and `complexity` (0 to 1). */
	type HouseInputs,
	/** Where the house stands: parcel cells or a free polygon. */
	type HouseSite,
	/** Per-slot overrides of the style's role slots. */
	type SlotOverrides,
	/** The one document a house is a pure function of. */
	type HouseDocument,
	/** The fields a caller may set on a house in one call. */
	type HouseSettings,
	/** Whether a part applied, or why it was skipped. */
	type PartStatus,
	/** One part of a build in application order with its status. */
	type PartReading,
	/** The read shape of a build: figures, checks and part readings. */
	type HouseResult
} from './contract';
