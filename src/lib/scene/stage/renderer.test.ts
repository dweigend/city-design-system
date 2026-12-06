import { expect, test } from 'bun:test';
import { OrthographicCamera, Scene } from 'three/webgpu';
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

test.each(['r187', 'hooks removed', 'stop changed'] as const)(
	'initializes, submits one demand frame and releases the renderer (%s)',
	async (version) => {
		const events: string[] = [];
		const scene = new Scene();
		const camera = new OrthographicCamera();
		const submitted: Array<[Scene, OrthographicCamera]> = [];
		let tickPending = false;
		const hooks: { _getFallback?: unknown; _animation?: unknown } =
			version === 'r187'
				? {
						_getFallback: () => events.push('fallback'),
						_animation: {
							stop() {
								tickPending = false;
								events.push('stop');
							}
						}
					}
				: version === 'stop changed'
					? { _animation: { stop: false } }
					: {};
		const renderer = {
			...hooks,
			init() {
				if (typeof this._getFallback === 'function') this._getFallback();
				events.push('init');
				return Promise.resolve();
			},
			render(model: Scene, view: OrthographicCamera) {
				submitted.push([model, view]);
				tickPending = true;
				events.push('render');
			},
			dispose() {
				events.push('dispose');
				return Promise.resolve();
			}
		};
		const gpu = await openDemandRenderer(renderer, () => events.push('release device'));
		renderer.render(scene, camera);
		gpu.stop();
		expect(tickPending).toBe(version !== 'r187');
		expect(submitted).toEqual([[scene, camera]]);
		await gpu.delete();
		expect(events).toEqual(
			version === 'r187'
				? ['init', 'render', 'stop', 'dispose', 'release device']
				: ['init', 'render', 'dispose', 'release device']
		);
	}
);

test('releases the device if strict WebGPU initialization fails', async () => {
	const events: string[] = [];
	await expect(
		openDemandRenderer(
			{
				_getFallback: () => events.push('fallback'),
				init() {
					if (typeof this._getFallback === 'function') this._getFallback();
					return Promise.reject(new Error('Device lost'));
				},
				dispose() {
					events.push('dispose');
					return Promise.resolve();
				}
			},
			() => events.push('release device')
		)
	).rejects.toThrow('Device lost');
	expect(events).toEqual(['release device']);
});
