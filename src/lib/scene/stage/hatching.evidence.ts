import { Fn, instanceIndex, instancedArray, vec3, vec4 } from 'three/tsl';
import { Color, OrthographicCamera, Scene, Vector3, WebGPURenderer } from 'three/webgpu';
import { shapeArrays, type Drawable } from '../surface';
import { createContent } from './content';
import { strokeMaterials } from './edges';
import { hatchCoordinate, hatchOctaveBlend } from './hatching';
import { drawingPalette } from './tone';

const width = 640;
const height = 400;
const canvas = document.querySelector('canvas');
if (!canvas) throw new Error('Missing hatch specimen canvas');
const adapter = await navigator.gpu?.requestAdapter();
if (!adapter) throw new Error('Missing WebGPU adapter');
const device = await adapter.requestDevice();
const errors: string[] = [];
device.addEventListener('uncapturederror', (event) => errors.push(event.error.message));
const renderer = new WebGPURenderer({ canvas, device, antialias: true });
await renderer.init();
renderer.setSize(width, height);

type Sample = readonly [number, number, number, number];

async function sampleShader(samples: Sample[]) {
	const inputs = instancedArray(new Float32Array(samples.flat()), 'vec4').toReadOnly();
	const outputs = instancedArray(samples.length, 'vec4');
	const probe = Fn(() => {
		const { xyz: normal, w: octave } = inputs.element(instanceIndex);
		outputs
			.element(instanceIndex)
			.assign(
				vec4(
					hatchCoordinate(vec3(1, 0, 0), normal),
					hatchCoordinate(vec3(0, 1, 0), normal),
					hatchCoordinate(vec3(0, 0, 1), normal),
					hatchOctaveBlend(octave)
				)
			);
	})().compute(samples.length);
	await renderer.computeAsync(probe);
	const buffer = await renderer.getArrayBufferAsync(outputs.value);
	probe.dispose();
	inputs.value.dispose();
	outputs.value.dispose();
	return Array.from(new Float32Array(buffer));
}

const triangle = [7, -1, 0, 2, 4, 0, 2, -1, 5];
const obliqueCenter = new Vector3(11 / 3, 2 / 3, 5 / 3);
const box: Drawable['shape'] = {
	kind: 'box',
	center: [-3, 3, 1.7],
	size: [4, 3, 3.4],
	rotation: 0
};
const oblique: Drawable['shape'] = {
	kind: 'mesh',
	positions: triangle,
	indices: [0, 1, 2]
};

async function renderSpecimens(path: 'Single' | 'Batch', bearing: number, hatch: number) {
	const scene = new Scene();
	scene.background = new Color('#f4f0e7');
	const palette = drawingPalette();
	palette.ink.value.set('#292623');
	const strokes = strokeMaterials();
	strokes.outer.color.copy(palette.ink.value);
	strokes.crease.color.copy(palette.ink.value);
	const content = createContent(strokes, palette, false);
	scene.add(content.group);

	const parts = [
		{ id: 'oblique', shape: oblique, boundaryStroke: true },
		{ id: 'box', shape: box }
	];
	const drawables: Drawable[] = parts.map((part) => ({
		...part,
		color: '--paper',
		finish: 'matte',
		hatch,
		// A zero warp uses the individual fill route with the same authored mesh.
		warp:
			path === 'Single'
				? {
						fill: new Array<number>((shapeArrays(part.shape).positions.length / 3) * 2).fill(0),
						amount: 0
					}
				: undefined
	}));
	content.show(drawables);
	content.update(
		() => ({
			color: new Color('#eee5d4'),
			strokeColor: palette.ink.value,
			opacity: 1,
			strokeOpacity: 1,
			width: 1,
			hidden: 0,
			recede: 0,
			visible: true,
			veil: false,
			scale: 1,
			offset: 0
		}),
		true
	);

	const camera = new OrthographicCamera(-7.2, 7.2, 4.5, -4.5, 0.1, 80);
	const focus = new Vector3(0.5, 1, 1.7);
	camera.position.set(Math.cos(bearing) * 20, Math.sin(bearing) * 20, 12).add(focus);
	camera.up.set(0, 0, 1);
	camera.lookAt(focus);
	camera.updateMatrixWorld();
	camera.getWorldDirection(strokes.eye.value).negate();

	renderer.render(scene, camera);
	const snapshot = new OffscreenCanvas(width, height).getContext('2d');
	if (!snapshot) throw new Error('Missing specimen readback context');
	snapshot.drawImage(renderer.domElement, 0, 0);
	const { x, y } = obliqueCenter.clone().project(camera);
	const centerX = Math.round(((x + 1) * width) / 2);
	const centerY = Math.round(((1 - y) * height) / 2);
	const { data } = snapshot.getImageData(centerX - 18, centerY - 18, 36, 36);
	await device.queue.onSubmittedWorkDone();
	const individualCount = content.parts.filter(({ fill }) => fill).length;
	content.delete();
	for (const material of strokes.materials) material.dispose();

	return { center: Array.from(data.filter((_, index) => index % 4 === 0)), individualCount };
}

Object.assign(window, {
	hatchFixture: {
		renderSpecimens,
		sampleShader,
		errors,
		adapter: adapter.info.description || adapter.info.device || adapter.info.architecture
	}
});
