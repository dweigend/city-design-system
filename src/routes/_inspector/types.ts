import type { CityBodyData, CityStageData } from '$lib/scene/city-volume-projection';
import type { Vec3 } from '$lib/core/geometry';
import type { Display, View, ViewFit } from '$lib/scene/stage';
import type { Drawable } from '$lib/scene/surface';
import type { Diagnostic } from '$lib/ui/code-editor';
import type { KpiReading } from '$lib/ui/inspector';

export type Input = Readonly<Record<string, number | boolean | string>>;
export type FrameDrawable = Drawable & { readonly cityBody?: CityBodyData };
export type StageMetadata = Readonly<{
	label: string;
	display: Display;
	fit?: ViewFit;
	points?: readonly Vec3[];
	landscape?: boolean;
	city?: CityStageData;
}>;

export type DemoTiming = { setupMs: number; drawMs: number; encodeMs: number; triangles: number };
export type Frame = Readonly<{
	kind: 'frame';
	input: Input;
	view?: View;
	drawables: readonly FrameDrawable[];
	readings: readonly KpiReading[];
	stage?: StageMetadata;
	timing?: DemoTiming;
}>;
export type PresetOutput = Readonly<{ kind: 'request'; input: Input }> | Frame;
type PresetSource = { id: string; label: string; source: string };
export type Preset = Readonly<PresetSource & { input: Input; view?: View }>;

export type CodeResult = { ok: true; output: PresetOutput } | { ok: false; diagnostic: Diagnostic };
