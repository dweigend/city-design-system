import {
	DataTexture,
	DataUtils,
	HalfFloatType,
	LinearFilter,
	RGBAFormat,
	Vector2,
	type Node,
	type WebGPURenderer
} from 'three/webgpu';
import { positionGeometry, positionWorld, uniform, vec2 } from 'three/tsl';
import type { TerrainField } from '../surface';
import { terrainFieldColor } from './individual-materials';
import { terrainVertexElevation } from './warp';

const channels = /* Exact arithmetic: RGBA channels per texel. */ 4;
const zero = /* Exact arithmetic: first index or disabled blend. */ 0;
const one = /* Exact arithmetic: unit interval and adjacent indices. */ 1;
const half = /* Exact arithmetic: half the frame width. */ 0.5;
type TexelRect = { left: number; bottom: number; right: number; top: number };

function fieldTexture(data: Uint16Array, width: number, height: number) {
	const image = new DataTexture(data, width, height, RGBAFormat, HalfFloatType);
	image.minFilter = image.magFilter = LinearFilter;
	image.needsUpdate = true;
	return image;
}

function union(a: TexelRect, b: TexelRect): TexelRect {
	return {
		left: Math.min(a.left, b.left),
		bottom: Math.min(a.bottom, b.bottom),
		right: Math.max(a.right, b.right),
		top: Math.max(a.top, b.top)
	};
}

function encodeField(samples: Float32Array, columns: number, rows: number) {
	if (samples.length !== columns * rows * channels)
		throw new RangeError('Terrain field sample count does not match its window');
	return Uint16Array.from(samples, (sample) => DataUtils.toHalfFloat(sample));
}

function updateTexels(
	data: Uint16Array<ArrayBuffer>,
	previous: Float32Array,
	next: Float32Array,
	columns: number
) {
	if (next.length !== data.length)
		throw new RangeError('Terrain field sample count does not match its window');
	let changed: Uint16Array<ArrayBuffer> | undefined;
	let left = Infinity;
	let bottom = Infinity;
	let right = -Infinity;
	let top = -Infinity;
	for (let i = 0; i < next.length; i++) {
		if (next[i] === previous[i]) continue;
		const encoded = DataUtils.toHalfFloat(next[i]);
		if (encoded === data[i]) continue;
		changed ??= data.slice();
		changed[i] = encoded;
		const texel = Math.floor(i / channels);
		const column = texel % columns;
		const row = Math.floor(texel / columns);
		left = Math.min(left, column);
		bottom = Math.min(bottom, row);
		right = Math.max(right, column + one);
		top = Math.max(top, row + one);
	}
	return changed && { data: changed, rect: { left, bottom, right, top } };
}

function projectRaster(samples: Float32Array, columns: number, rows: number) {
	let source = samples;
	let data = encodeField(samples, columns, rows);
	const image = fieldTexture(data, columns, rows);
	let uploaded = false;
	let pending: TexelRect | undefined;
	image.onUpdate = () => {
		uploaded = true;
	};
	return {
		image,
		get data() {
			return data;
		},
		update(next: Float32Array) {
			if (next === source) return;
			const changed = updateTexels(data, source, next, columns);
			source = next;
			if (!changed) return;
			data = changed.data;
			image.image.data = data;
			const rect = pending ? union(pending, changed.rect) : changed.rect;
			if (!uploaded || (rect.right - rect.left === columns && rect.top - rect.bottom === rows)) {
				pending = undefined;
				uploaded = false;
				image.needsUpdate = true;
			} else {
				pending = rect;
			}
		},
		flush(renderer: Pick<WebGPURenderer, 'copyTextureToTexture'>) {
			if (!pending) return;
			const { left, bottom, right, top } = pending;
			const width = right - left;
			const height = top - bottom;
			const stride = width * channels;
			const patch = new Uint16Array(stride * height);
			for (let row = zero; row < height; row++) {
				const start = ((bottom + row) * columns + left) * channels;
				patch.set(data.subarray(start, start + stride), row * stride);
			}
			// r187 ignores updateRanges for DataTexture. Upload the patch, then copy it on the GPU.
			const staging = fieldTexture(patch, width, height);
			try {
				renderer.copyTextureToTexture(staging, image, null, new Vector2(left, bottom));
				pending = undefined;
			} finally {
				staging.dispose();
			}
		}
	};
}

export function sameTerrainWindow(a: TerrainField, b: TerrainField) {
	return a.columns === b.columns && a.rows === b.rows && a.width === b.width && a.depth === b.depth;
}

export function projectTerrainField(field: TerrainField) {
	const { samples, columns, rows, width, depth, displacement } = field;
	const base = projectRaster(samples, columns, rows);
	const epoch = displacement?.epoch && projectRaster(displacement.epoch, columns, rows);
	const blend = uniform(zero);
	const scale = uniform(one);
	const size = vec2(columns, rows);
	const extent = vec2(width, depth);
	const texelIndex = (xy: Node<'vec2'>) => xy.div(extent).add(half).mul(size.sub(one));
	const elevation = terrainVertexElevation(
		texelIndex(positionGeometry.xy),
		size,
		base.image,
		epoch?.image,
		blend,
		scale
	);
	const colorPoint = displacement ? positionGeometry.xy.toVarying() : positionWorld.xy;
	const point = texelIndex(colorPoint);
	return {
		image: base.image,
		sample: terrainFieldColor(point, size, base.image, epoch?.image, blend),
		elevation,
		blend,
		scale,
		update(samples: Float32Array, nextEpoch?: Float32Array) {
			if (nextEpoch && nextEpoch.length !== columns * rows * channels)
				throw new RangeError('Terrain epoch sample count does not match its window');
			base.update(samples);
			if (epoch && nextEpoch) epoch.update(nextEpoch);
		},
		elevationSnapshot() {
			return {
				window: { columns, rows, width, depth },
				base: base.data,
				epoch: epoch?.data,
				blend: blend.value,
				scale: scale.value
			};
		},
		flush(renderer: Pick<WebGPURenderer, 'copyTextureToTexture'>) {
			base.flush(renderer);
			epoch?.flush(renderer);
		},
		dispose() {
			base.image.dispose();
			epoch?.image.dispose();
		}
	};
}
