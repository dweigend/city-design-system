import { expect, test } from 'bun:test';
import { openDemandRenderer } from './renderer';

test('keeps the renderer tick synchronous and leaves frame scheduling to the stage', async () => {
	const events: string[] = [];
	let context: Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'> | undefined;
	const renderer = {
		_animation: {
			stop() {
				events.push('stop');
			},
			setContext(clock: typeof context) {
				events.push('set context');
				context = clock;
			}
		},
		init: async () => {
			events.push('init');
		},
		dispose: async () => {
			events.push('dispose');
		}
	};
	const gpu = await openDemandRenderer(renderer, () => events.push('release device'));
	expect(events).toEqual(['init', 'stop', 'set context']);
	if (!context) throw new Error('Expected the renderer animation context');
	const onFrame = () => events.push('next frame');
	const handle = context.requestAnimationFrame(onFrame);
	expect(typeof handle).toBe('number');
	context.cancelAnimationFrame(handle);
	gpu.stop();
	await gpu.delete();
	expect(events).toEqual(['init', 'stop', 'set context', 'stop', 'dispose', 'release device']);
});
