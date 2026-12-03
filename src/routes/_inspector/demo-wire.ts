import type { InputSchema } from '$lib/core/params';
import type { Diagnostic } from '$lib/ui/code-editor';
import type { WireOutput } from './codec';
import type { Frame, Input, StageMetadata } from './types';

export type DemoRun = {
	revision: number;
	preset: string;
	source?: string;
	context?: unknown;
	values: Input;
	inputKinds: Readonly<Record<string, string>>;
};

export type DemoTiming = { setupMs: number; drawMs: number; encodeMs: number; triangles: number };

export type DemoResult =
	| { ok: true; inputs: InputSchema; frame: Frame & { timing: DemoTiming } }
	| { ok: false; diagnostic: Diagnostic };

export type DemoReply = { revision: number } & (
	| { ok: true; inputs: InputSchema; frame: WireOutput; stage: StageMetadata; timing: DemoTiming }
	| { ok: false; diagnostic: Diagnostic }
);

export type DemoMessage = { loaded: number } | DemoReply;
