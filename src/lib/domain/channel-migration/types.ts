import type { Migration, Neck } from './migration';

export type ChannelInterval = Readonly<{
	fromYear: number;
	toYear: number;
	from: Int32Array;
	to: Int32Array;
}>;

export type ChannelCutoff = Neck & Readonly<{ id: `cutoff/${number}`; year: number }>;

export type ChannelHistory = Readonly<{
	revision: number;
	startYear: number;
	anchorYear: number;
	endYear: number;
	width: number;
	depth: number;
	stepYears: number;
	intervals: readonly ChannelInterval[];
	cutoffs: readonly ChannelCutoff[];
	termination: 'complete' | 'step-limit';
}>;

export type ChannelStep = Readonly<{
	year: number;
	nodesMm: Int32Array;
	beforeCutMm: Int32Array;
	cutoffs: readonly ChannelCutoff[];
}>;

export type ChannelState = Readonly<{
	year: number;
	xy: Float64Array;
	curvature: Float64Array;
	oxbows: readonly ChannelCutoff[];
}>;

export type ChannelStepContext = Readonly<{
	readResistance: NonNullable<Migration['readResistance']>;
	addStep: (step: ChannelStep) => void;
	/** Copies accepted state so a continuation only processes new frames. */
	copy?: () => ChannelStepContext;
	/** Publishes the context's completed output under the returned history identity. */
	onComplete?: (history: ChannelHistory) => void;
}>;

export type ChannelMigrationOptions = Readonly<{
	xy: ArrayLike<number>;
	width: number;
	depth: number;
	startYear: number;
	endYear: number;
	rate?: number;
	spacing?: number;
	stepYears?: number;
	keyIntervalYears?: number;
	readResistance?: Migration['readResistance'];
	/** Creates fresh state for a resistance reader that depends on previous accepted steps. */
	createStepContext?: () => ChannelStepContext;
	/** Validates the accepted frame and its approach from the preceding chain. */
	validateStep?: (step: ChannelStep, previousNodesMm?: Int32Array) => void;
	onStep?: (step: ChannelStep) => void;
}>;

export type Integration = Readonly<{
	migration: Migration;
	stepYears: number;
	depth: number;
	startYear: number;
	keySteps: number;
	validateStep?: ChannelMigrationOptions['validateStep'];
	createStepContext?: ChannelMigrationOptions['createStepContext'];
}>;
