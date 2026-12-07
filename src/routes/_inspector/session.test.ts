import { expect, test } from 'bun:test';
import { defineInput } from '$lib/core/params';
import type { DemoResult } from './demo-wire';
import { createSession, toStage, type SessionOptions } from './session';
import type { CodeResult, Frame, Input } from './types';

const schema = defineInput({
	height: { label: 'Height', unit: 'm', min: 1, max: 10, step: 1, default: 2 }
});
const presets = [
	{ id: 'small', label: 'Small', source: '// small', input: { height: 2 } },
	{ id: 'large', label: 'Large', source: '// large', input: { height: 8 } }
] as const;

function frame(input: Input): Frame {
	return {
		kind: 'frame',
		input,
		view: 'iso',
		drawables: [],
		readings: [{ id: 'height', label: 'Height', value: input.height as number }]
	};
}

type ProductionOptions = Extract<SessionOptions, { produce: unknown }>;

function options(overrides: Partial<ProductionOptions> = {}): ProductionOptions {
	return {
		schema,
		presets,
		produce: frame,
		initialFrame: frame(presets[0].input),
		initialView: 'iso',
		...overrides
	};
}

test('publishes synchronously to multiple listeners and skips an unsubscribed listener', async () => {
	const calls: string[] = [];
	const session = createSession(options(), ({ pending }) => calls.push(`publish:${pending}`));
	const stopFirst = session.subscribe(() => {
		calls.push(`first:${session.snapshot.pending}`);
		stopSecond();
	});
	const stopSecond = session.subscribe(() => calls.push('second'));
	session.subscribe(() => calls.push(`third:${session.snapshot.pending}`));
	session.setInput({ height: 3 });
	expect(calls).toEqual(['publish:true', 'first:true', 'third:true']);
	stopFirst();
	await Promise.resolve();
	expect(calls).toEqual([
		'publish:true',
		'first:true',
		'third:true',
		'publish:false',
		'third:false'
	]);
	session.close();
});

test('view changes compose accepted geometry and leave model work current', async () => {
	const pending = Promise.withResolvers<Frame>();
	const session = createSession(options({ produce: () => pending.promise }));
	session.setInput({ height: 3 });
	const { revision, frame: accepted } = session.snapshot;
	session.setView('plan');
	expect(session.snapshot.revision).toBe(revision);
	expect(toStage(session.snapshot)).toEqual({ view: 'plan', drawables: accepted.drawables });
	pending.resolve(frame({ height: 3 }));
	await pending.promise;
	expect(session.snapshot.view).toBe('plan');
	expect(session.snapshot.frame.readings[0].value).toBe(3);
	session.close();
});

test('overlapping edit, slider move and preset switch reject stale replies', async () => {
	const started = Promise.withResolvers<AbortSignal>();
	const code = Promise.withResolvers<CodeResult>();
	const slider = Promise.withResolvers<Frame>();
	const preset = Promise.withResolvers<Frame>();
	let sliderSignal: AbortSignal | undefined;
	const session = createSession(
		options({
			evaluate(_source, _input, signal) {
				started.resolve(signal);
				return code.promise;
			},
			produce(input, signal) {
				if (input.height === 8) return preset.promise;
				sliderSignal = signal;
				return slider.promise;
			}
		})
	);
	session.setCodeOpen(true);
	session.editSource('// keep this comment');
	const codeSignal = await started.promise;
	session.setInput({ height: 5 });
	expect(codeSignal.aborted).toBe(true);
	expect(session.snapshot.source).toBe('// keep this comment');
	expect(session.snapshot.modified).toBe(true);
	const revision = session.snapshot.revision;
	session.selectPreset('large');
	expect(sliderSignal?.aborted).toBe(true);
	expect(session.snapshot.revision).toBe(revision + 1);
	preset.resolve(frame({ height: 8 }));
	await preset.promise;
	code.resolve({ ok: true, output: frame({ height: 7 }) });
	slider.resolve(frame({ height: 5 }));
	await slider.promise;
	expect(session.snapshot.frame.input).toEqual({ height: 8 });
	expect(session.snapshot.source).toBe('// large');
	expect(session.snapshot.modified).toBe(false);
	session.close();
});

test('a sheet switch carries shared values and view across input schemas', async () => {
	const session = createSession({
		schema,
		presets: presets.map((preset) => ({ ...preset, inputs: schema })),
		initialFrame: frame(presets[0].input),
		initialView: 'iso',
		async run(job) {
			return {
				ok: true,
				inputs: schema,
				frame: {
					...frame({ height: Number(job.values.height ?? 8) }),
					timing: { setupMs: 0, drawMs: 0, encodeMs: 0, triangles: 0 }
				}
			};
		}
	});
	session.setView('plan');
	session.selectPreset('large', { height: 6, formerSheet: 'court' });
	await Promise.resolve();
	expect(session.snapshot.input).toEqual({ height: 6 });
	expect(session.snapshot.view).toBe('plan');
	expect(session.snapshot.source).toBe('// large');
	session.reset();
	await Promise.resolve();
	expect(session.snapshot.input).toEqual({ height: 8 });
	session.close();
});

test('reset restores authored source, input and the inspector marker', async () => {
	const session = createSession(options());
	session.setCodeOpen(true);
	session.editSource('// user comment');
	session.setInput({ height: 6 });
	await Promise.resolve();
	expect(session.snapshot.frame.input).toEqual({ height: 6 });
	expect(session.snapshot.modified).toBe(true);
	expect(session.snapshot.source).toBe('// user comment');
	session.reset();
	await Promise.resolve();
	expect(session.snapshot.frame.input).toEqual({ height: 2 });
	expect(session.snapshot.modified).toBe(false);
	expect(session.snapshot.source).toBe('// small');
	session.close();
});

test('diagnostics retain the last accepted frame and its readings', async () => {
	const result = Promise.withResolvers<CodeResult>();
	const started = Promise.withResolvers<void>();
	const session = createSession(
		options({
			evaluate: () => {
				started.resolve();
				return result.promise;
			}
		})
	);
	const { frame } = session.snapshot;
	session.setCodeOpen(true);
	session.editSource('broken');
	await started.promise;
	result.resolve({ ok: false, diagnostic: { message: 'Unexpected token', from: 0, to: 1 } });
	await result.promise;
	expect(session.snapshot.frame).toBe(frame);
	expect(session.snapshot.diagnostics[0].message).toBe('Unexpected token');
	expect(session.snapshot.modified).toBe(false);
	expect(session.snapshot.canReset).toBe(true);
	session.reset();
	expect(session.snapshot.canReset).toBe(false);
	session.close();
});

for (const timing of ['during-debounce', 'during-evaluation']) {
	test(`keeps-source-current-when-switching-to-inspector-${timing}`, async () => {
		const started = Promise.withResolvers<AbortSignal>();
		const code = Promise.withResolvers<CodeResult>();
		const output = { ...frame({ height: 7 }), view: 'plan' } as const;
		const sources: string[] = [];
		const session = createSession(
			options({
				evaluate(source, _input, signal) {
					sources.push(source);
					started.resolve(signal);
					return code.promise;
				}
			})
		);
		try {
			const source = `export default () => (${JSON.stringify(output)})`;
			session.setCodeOpen(true);
			session.editSource(source);
			if (timing === 'during-evaluation') await started.promise;
			session.setCodeOpen(false);
			expect(session.snapshot.codeOpen).toBe(false);
			expect(session.snapshot.pending).toBe(true);
			expect((await started.promise).aborted).toBe(false);
			code.resolve({ ok: true, output });
			await code.promise;
			expect(session.snapshot.source).toBe(source);
			expect(session.snapshot.frame).toBe(output);
			expect(toStage(session.snapshot)).toEqual({ view: 'plan', drawables: output.drawables });
			expect(session.snapshot.input).toEqual({ height: 7 });
			expect(session.snapshot.pending).toBe(false);
			session.setCodeOpen(true);
			expect(sources).toEqual([source]);
		} finally {
			session.close();
		}
	});
}

test('a live frame can return a request on the next change and hand subsequent inputs to the model', async () => {
	const evaluated = Promise.withResolvers<void>();
	const completed = Promise.withResolvers<void>();
	const productions: string[] = [];
	let evaluations = 0;
	const session = createSession(
		options({
			evaluate(_source, input) {
				evaluations++;
				if (input.height === 2) {
					evaluated.resolve();
					return Promise.resolve({ ok: true, output: frame(input) });
				}
				return Promise.resolve({ ok: true, output: { kind: 'request', input } });
			},
			produce(input, _signal, { kind }) {
				productions.push(kind);
				return frame(input);
			}
		})
	);
	session.setCodeOpen(true);
	session.editSource('// edited frame');
	await evaluated.promise;
	await Promise.resolve();
	let forwarded = false;
	const stop = session.subscribe(() => {
		if (!forwarded && !session.snapshot.pending && session.snapshot.input.height === 3) {
			forwarded = true;
			session.setInput({ height: 4 });
		} else if (forwarded && !session.snapshot.pending && session.snapshot.input.height === 4) {
			completed.resolve();
		}
	});
	session.setInput({ height: 3 });
	await completed.promise;
	stop();
	expect(productions).toEqual(['request', 'request']);
	expect(evaluations).toBe(2);
	expect(session.snapshot.frame.input).toEqual({ height: 4 });
	session.close();
});

test('evaluates an unapplied source edit on reopen after an inspector change cancelled debounce', async () => {
	const calls: Array<{
		source: string;
		input: Readonly<Record<string, string | number | boolean>>;
	}> = [];
	const evaluated = Promise.withResolvers<void>();
	const session = createSession(
		options({
			evaluate(source, input) {
				calls.push({ source, input });
				evaluated.resolve();
				return Promise.resolve({ ok: true, output: frame(input) });
			},
			produce(input) {
				return frame(input);
			}
		})
	);
	session.setCodeOpen(true);
	session.editSource('// unapplied edit');
	session.setInput({ height: 5 });
	await Promise.resolve();
	session.setCodeOpen(false);
	session.setCodeOpen(true);
	await evaluated.promise;
	await Promise.resolve();
	expect(calls).toEqual([{ source: '// unapplied edit', input: { height: 5 } }]);
	expect(session.snapshot.pending).toBe(false);
	session.close();
});

test('clears modified badge when slider returns to the preset value with unchanged source', async () => {
	const session = createSession(options());
	session.setInput({ height: 5 });
	await Promise.resolve();
	expect(session.snapshot.modified).toBe(true);
	expect(session.snapshot.canReset).toBe(true);
	session.setInput({ height: 2 });
	await Promise.resolve();
	expect(session.snapshot.modified).toBe(false);
	expect(session.snapshot.canReset).toBe(false);
	session.close();
});

for (const failure of ['detail failed', 'Preset detail timed out.']) {
	test(`restores the last final frame when a preview ends with "${failure}"`, async () => {
		const timing = { setupMs: 0, drawMs: 0, encodeMs: 0, triangles: 0 };
		const accepted = { ...frame({ height: 3 }), timing };
		const previewFrame = { ...frame({ height: 5 }), timing };
		const detail = Promise.withResolvers<DemoResult>();
		const released = Promise.withResolvers<void>();
		const session = createSession(
			{
				schema,
				presets: presets.map((preset) => ({ ...preset, inputs: schema })),
				initialFrame: frame(presets[0].input),
				initialView: 'iso',
				async run(job, _signal, publishPreview) {
					if (job.values.height === 3) return { ok: true, inputs: schema, frame: accepted };
					publishPreview(previewFrame);
					await detail.promise;
					if (failure === 'Preset detail timed out.') throw new Error(failure);
					return { ok: false, diagnostic: { message: failure } };
				}
			},
			(snapshot) => {
				if (!snapshot.pending && snapshot.diagnostics.length) released.resolve();
			}
		);
		try {
			session.setInput({ height: 3 });
			await Promise.resolve();
			expect(session.snapshot.frame).toBe(accepted);
			session.setInput({ height: 5 });
			expect(session.snapshot.frame).toBe(previewFrame);
			expect(session.snapshot.pending).toBe(true);
			detail.resolve({ ok: false, diagnostic: { message: failure } });
			await released.promise;
			expect(session.snapshot.frame).toBe(accepted);
			expect(session.snapshot.diagnostics).toEqual([{ message: failure }]);
		} finally {
			session.close();
		}
	});
}
