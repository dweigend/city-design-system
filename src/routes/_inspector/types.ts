import type { Vec3 } from '$lib/core/geometry';
import type { Display, View, ViewFit } from '$lib/scene/stage';
import type { Drawable } from '$lib/scene/surface';
import type { Diagnostic } from '$lib/ui/code-editor';
import type { KpiReading } from '$lib/ui/inspector';

export type Input = Readonly<Record<string, number | boolean | string>>;

export type StageMetadata = Readonly<{
	label: string;
	display: Display;
	fit?: ViewFit;
	points?: readonly Vec3[];
	landscape?: boolean;
}>;

export type Frame = Readonly<{
	kind: 'frame';
	input: Input;
	view?: View;
	drawables: readonly Drawable[];
	readings: readonly KpiReading[];
	stage?: StageMetadata;
}>;

export type PresetOutput = Readonly<{ kind: 'request'; input: Input }> | Frame;

export type Preset = Readonly<{
	id: string;
	label: string;
	source: string;
	input: Input;
	view?: View;
}>;

export type CodeResult = { ok: true; output: PresetOutput } | { ok: false; diagnostic: Diagnostic };
