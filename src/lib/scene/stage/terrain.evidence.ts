import { float } from 'three/tsl';
import {
	FloatType,
	Mesh,
	MeshBasicNodeMaterial,
	OrthographicCamera,
	PlaneGeometry,
	RenderTarget,
	Scene,
	WebGPURenderer
} from 'three/webgpu';
import { projectTerrainField } from './field';
import { terrainColor } from './terrain';
import { drawingPalette } from './tone';

const canvas = document.querySelector('canvas');
if (!canvas) throw new Error('Missing terrain specimen canvas');
const adapter = await navigator.gpu?.requestAdapter();
if (!adapter) throw new Error('Missing WebGPU adapter');
const device = await adapter.requestDevice();
const errors: string[] = [];
device.addEventListener('uncapturederror', (event) => errors.push(event.error.message));
const renderer = new WebGPURenderer({ canvas, device, antialias: false });
await renderer.init();

const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
camera.position.z = 2;
const geometry = new PlaneGeometry(2, 2);
const scene = new Scene();
const target = new RenderTarget(16, 16, { type: FloatType });
type Texel = readonly [number, number, number, number];

async function render(base: Texel, epoch: Texel, blend: number, shade: boolean) {
	const raster = (rgba: Texel) => new Float32Array([...rgba, ...rgba, ...rgba, ...rgba]);
	const atlas = projectTerrainField({
		columns: 2,
		rows: 2,
		width: 2,
		depth: 2,
		samples: raster(base),
		displacement: { epoch: raster(epoch) }
	});
	atlas.blend.value = blend;
	const material = new MeshBasicNodeMaterial();
	material.color.set('#e3d1bb');
	if (shade) material.colorNode = terrainColor(drawingPalette(), float(1), atlas.sample);
	else material.fragmentNode = atlas.sample;
	const mesh = new Mesh(geometry, material);
	scene.add(mesh);
	try {
		renderer.setRenderTarget(target);
		renderer.render(scene, camera);
		const pixels = await renderer.readRenderTargetPixelsAsync(target, 8, 8, 1, 1);
		return Array.from(pixels);
	} finally {
		renderer.setRenderTarget(null);
		scene.remove(mesh);
		material.dispose();
		atlas.dispose();
	}
}

Object.assign(window, { terrainFixture: { render, errors } });
