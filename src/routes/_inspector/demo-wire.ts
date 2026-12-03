import type { InputSchema } from '$lib/core/params';
import type { Diagnostic } from '$lib/ui/code-editor';
import type { WireOutput } from './codec';
import type { Frame, Input, StageMetadata } from './types';

type Argument =
	| string
	| number
	| boolean
	| null
	| undefined
	| readonly Argument[]
	| { readonly [key: string]: Argument };

/** Structured capture URL values consumed explicitly by preset source. */
export type DemoCapture = Readonly<Record<string, Argument>>;

export type DemoRun = {
	revision: number;
	preset: string;
	source?: string;
	capture?: DemoCapture;
	values: Input;
	inputKinds: Readonly<Record<string, string>>;
};

export type DemoCommand = DemoRun | { cancel: number };

export type DemoTiming = { setupMs: number; drawMs: number; encodeMs: number; triangles: number };

export type DemoFrame = Frame & { timing: DemoTiming };

export type DemoResult =
	{ ok: true; inputs: InputSchema; frame: DemoFrame } | { ok: false; diagnostic: Diagnostic };

export type DemoReply = { revision: number } & (
	| { ok: true; inputs: InputSchema; frame: WireOutput; stage: StageMetadata; timing: DemoTiming }
	| { ok: false; diagnostic: Diagnostic }
);

export type DemoFrameReply = Extract<DemoReply, { ok: true }>;
export type DemoMessage = { loaded: number } | { preview: DemoFrameReply } | DemoReply;
