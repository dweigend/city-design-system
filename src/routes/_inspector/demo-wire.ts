import type { InputSchema } from '$lib/core/params';
import type { Diagnostic } from '$lib/ui/code-editor';
import type { WireOutput } from './codec';
import type { DemoTiming, Frame, Input, StageMetadata } from './types';
type Primitive = string | number | boolean | null | undefined;
type Argument = Primitive | readonly Argument[] | { readonly [key: string]: Argument };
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

export type { DemoTiming } from './types';
export type DemoFrame = Frame & { timing: DemoTiming };
type Success<T> = { ok: true; inputs: InputSchema; frame: T };
type Failure = { ok: false; diagnostic: Diagnostic };
type Revision = { revision: number };
export type DemoResult = Success<DemoFrame> | Failure;
type Presentation = { stage: StageMetadata; timing: DemoTiming };
export type DemoFrameReply = Revision & Success<WireOutput> & Presentation;
export type DemoReply = DemoFrameReply | (Revision & Failure);
export type DemoMessage = { loaded: number } | { preview: DemoFrameReply } | DemoReply;
