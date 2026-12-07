import { defaults } from '../../../config/stage';
import {
	DoubleSide,
	MeshBasicNodeMaterial,
	StorageBufferAttribute,
	type Color,
	type Node
} from 'three/webgpu';
import {
	Fn,
	If,
	attribute,
	mix,
	normalWorldGeometry,
	positionLocal,
	positionGeometry,
	storage,
	uint,
	vec2,
	vec3,
	varying
} from 'three/tsl';
import { sectionMask, sectionPlane, type verticalTransform } from './dissection';
import { edgeSilhouette, explicitStroke, lineEndpointContext, type strokeMaterials } from './edges';
import { pencilFill } from './material';
import { timeBounds, timedVertex } from './time';
import { levels, type drawingPalette } from './tone';
import type { Drawable } from '../surface';

// The seven vec4s per part store fill, faces, Z transform and grain, ink, stroke flags,
// section, and timeline. The spare timeline component addresses a sparse XY transform.
const vectorsPerPart = /* Exact arithmetic: seven packed Vec4 fields per part. */ 7;
const components = /* Exact arithmetic: components per Vec4 field. */ 4;
const rowSize = vectorsPerPart * components;
const timeRow = /* Exact arithmetic: the timeline occupies the seventh field. */ 6;
const planarStride = /* Exact arithmetic: two vec4 fields per planar transform. */ 2 * components;

function createPlanarRows() {
	const buffer = storage(
		new StorageBufferAttribute(
			/* Exact arithmetic: reserve the identity and one live planar transform. */ 2 * planarStride,
			components
		),
		'vec4',
		/* Exact arithmetic: initial storage offset. */ 0
	).toReadOnly();
	const owners = new Map<number, number>();
	const free: number[] = [];
	let next = /* Exact arithmetic: zero selects the identity instead of a stored transform. */ 1;
	function release(row: number) {
		const id = owners.get(row);
		if (id === undefined) return;
		free.push(id);
		owners.delete(row);
	}
	return {
		at: (index: Node<'uint'>) => buffer.element(index),
		release,
		write(row: number, planar: PartLook['planar']) {
			if (!planar) {
				release(row);
				return 0;
			}
			const id = owners.get(row) ?? free.pop() ?? next++;
			owners.set(row, id);
			const offset = id * planarStride;
			const old = buffer.value;
			if (offset + planarStride > old.array.length) {
				const array = new Float32Array(Math.max(offset + planarStride, old.array.length * 2));
				array.set(old.array);
				buffer.value = new StorageBufferAttribute(array, components);
				old.dispose();
			}
			const [a, b, c, d, x, y] = planar;
			const { value } = buffer;
			const inverse = /* Exact arithmetic: reciprocal of the XY determinant. */ 1 / (a * d - b * c);
			value.array.set(
				[a, c, x, inverse, b, d, y, /* Exact arithmetic: padding to a vec4. */ 0],
				offset
			);
			value.addUpdateRange(offset, planarStride);
			value.needsUpdate = true;
			return offset / components;
		},
		delete() {
			buffer.value.dispose();
		}
	};
}

export type PartLook = {
	color: Color;
	strokeColor: Color;
	opacity: number;
	strokeOpacity: number;
	hidden: number;
	recede: number;
	width: number;
	visible: boolean;
	veil: boolean;
	scale: number;
	offset: number;
	planar?: ReturnType<typeof verticalTransform>['planar'];
};

export function createRows() {
	const buffer = storage(
		new StorageBufferAttribute(components, components),
		'vec4',
		/* Exact arithmetic: initial uniform offset. */ 0
	).toReadOnly();
	const planar = createPlanarRows();
	const free: number[] = [];
	let size = 0;
	const partIndex = attribute('aPartIndex', 'uint').mul(vectorsPerPart);
	const index = varying(partIndex, 'partRow').setInterpolation('flat');
	let start = Infinity;
	let end = 0;

	function mark(offset: number) {
		start = Math.min(start, offset);
		end = Math.max(end, offset + rowSize);
	}

	return {
		buffer,
		planar,
		at: (row: number) => buffer.element(index.add(row)),
		inVertex: (row: number) => buffer.element(partIndex.add(row)),
		allocate() {
			const id = free.pop() ?? size++;
			const length = (id + 1) * rowSize;
			if (length > buffer.value.array.length) {
				const old = buffer.value;
				const array = new Float32Array(Math.max(length, old.array.length * 2));
				array.set(old.array);
				buffer.value = new StorageBufferAttribute(array, components);
				old.dispose();
			}
			return id;
		},
		release(id: number) {
			free.push(id);
			planar.release(id);
		},
		write(id: number, part: Drawable, look: PartLook) {
			const base = id * rowSize;
			const { color, strokeColor, opacity, strokeOpacity, hidden, recede, scale, offset } = look;
			const { top, lit, shadow } = part.faces ?? levels;
			// The fields below follow the storage layout above.
			const array = buffer.value.array;
			let i = base;
			array[i++] = color.r;
			array[i++] = color.g;
			array[i++] = color.b;
			array[i++] = opacity;
			array[i++] = top;
			array[i++] = lit;
			array[i++] = shadow;
			array[i++] = Number(part.flat === true);
			array[i++] = scale;
			array[i++] = offset;
			array[i++] = part.grain?.amount ?? 0;
			array[i++] = part.grain?.cellM ?? 1;
			array[i++] = strokeColor.r;
			array[i++] = strokeColor.g;
			array[i++] = strokeColor.b;
			array[i++] = strokeOpacity;
			array[i++] = hidden;
			array[i++] = recede;
			array[i++] = part.hatch ?? 0;
			array[i++] = look.visible ? (part.strokeSegments ? look.width : 1) : 0;
			array.set(sectionPlane(part.section), i);
			i += components;
			const [born, died] = timeBounds(part.time);
			array[i++] = born;
			array[i++] = died;
			array[i] = planar.write(id, look.planar);
			mark(base);
		},
		flush() {
			if (end === 0) return;
			buffer.value.addUpdateRange(start, end - start);
			buffer.value.needsUpdate = true;
			start = Infinity;
			end = /* Exact arithmetic: empty storage starts at the first row. */ 0;
		},
		delete() {
			buffer.value.dispose();
			planar.delete();
		}
	};
}

export function batchMaterials(
	rows: ReturnType<typeof createRows>,
	palette: ReturnType<typeof drawingPalette>,
	strokes: ReturnType<typeof strokeMaterials>,
	landscape: boolean,
	year: Node<'float'>
) {
	const [fill, faces, grain, ink, flags, plane] =
		/* Exact arithmetic: offsets of the six packed row fields. */ [0, 1, 2, 3, 4, 5].map(rows.at);
	const inside = sectionMask(plane);
	const time = rows.inVertex(timeRow);
	const vertex = timedVertex(year, time.xy);
	const transform = rows.inVertex(/* Exact arithmetic: transform column offset. */ 2);
	const planarIndex = uint(time.z);
	const vertexPlanar = planarIndex.greaterThan(/* Exact arithmetic: zero is identity. */ 0);
	const fragmentPlanarIndex = varying(planarIndex, 'partPlanar').setInterpolation('flat');
	const fragmentPlanar = fragmentPlanarIndex.greaterThan(
		/* Exact arithmetic: zero is identity. */ 0
	);
	const secondRow = /* Exact arithmetic: adjacent XY coefficient row. */ 1;
	const transformPoint = Fn(([point]: [Node<'vec3'>]) => {
		const xy = vec2(point.xy).toVar();
		If(vertexPlanar, () => {
			const x = rows.planar.at(planarIndex);
			const y = rows.planar.at(planarIndex.add(secondRow));
			xy.assign(vec2(x.xy.dot(point.xy).add(x.z), y.xy.dot(point.xy).add(y.z)));
		});
		return vec3(xy, point.z.mul(transform.x).add(transform.y));
	});
	const position = transformPoint(positionLocal);
	const scale = grain.x
		.lessThan(/* Exact arithmetic: test vertical scale sign. */ 0)
		.select(
			grain.x.min(-defaults.stageBatchNormalScaleFloor),
			grain.x.max(defaults.stageBatchNormalScaleFloor)
		);
	const transformNormal = Fn(([base]: [Node<'vec3'>]) => {
		const xy = vec2(base.xy).toVar();
		If(fragmentPlanar, () => {
			const x = rows.planar.at(fragmentPlanarIndex);
			const y = rows.planar.at(fragmentPlanarIndex.add(secondRow));
			const u = vec2(y.y, y.x.negate()).dot(base.xy);
			const v = vec2(x.y.negate(), x.x).dot(base.xy);
			xy.assign(vec2(u, v).mul(x.w));
		});
		return vec3(xy, base.z.mul(scale.reciprocal())).normalize();
	});
	const normal = transformNormal(normalWorldGeometry);
	const color = mix(
		pencilFill(palette, fill.rgb, normal, faces.xyz, grain.z, grain.w, flags.z),
		fill.rgb,
		faces.w
	);

	function body(transparent: boolean, polygonOffset: boolean, instanced = false) {
		const material = new MeshBasicNodeMaterial({
			side: DoubleSide,
			forceSinglePass: true,
			transparent,
			depthWrite: !transparent,
			polygonOffset,
			polygonOffsetFactor: defaults.stageFillDepthFactor,
			polygonOffsetUnits: defaults.stageFillDepthBias
		});
		material.positionNode = instanced
			? transformPoint(positionLocal.add(attribute('aTemplateOrigin', 'vec3')))
			: position;
		material.colorNode = color;
		material.maskNode = inside;
		if (transparent) material.opacityNode = fill.a;
		else
			material.maskNode = inside.and(
				fill.a.greaterThanEqual(/* Exact arithmetic: unit opacity is opaque. */ 1)
			);
		return material;
	}

	const opaque = body(false, !landscape);
	const alpha = body(true, !landscape);
	const glass = landscape ? alpha : body(true, false);
	const veil = new MeshBasicNodeMaterial({ colorWrite: false });
	veil.positionNode = position;
	veil.maskNode = inside;
	const instanceOpaque = body(false, !landscape, true);
	const instanceAlpha = body(true, !landscape, true);
	const instanceGlass = landscape ? instanceAlpha : body(true, false, true);
	const instanceVeil = new MeshBasicNodeMaterial({ colorWrite: false });
	instanceVeil.positionNode = instanceOpaque.positionNode;
	instanceVeil.maskNode = inside;
	const outer = strokes.outer.clone();
	const crease = strokes.crease.clone();
	const grid = strokes.grid.clone();
	const rim = strokes.gridBoundary.clone();
	// Line2 can write RGB even at zero alpha. Discard hidden rows before they cover an alpha fill.
	const visible = inside.and(flags.w.greaterThan(/* Exact arithmetic: zero means hidden. */ 0));
	const frontNormal = attribute('edgeFront', 'vec3');
	const backNormal = attribute('edgeBack', 'vec3');
	const silhouette = Fn(() => {
		const shown = strokes.silhouette.toVar();
		If(fragmentPlanar, () => {
			shown.assign(
				edgeSilhouette(strokes.eye, transformNormal(frontNormal), transformNormal(backNormal))
			);
		});
		return shown;
	})();
	outer.maskNode = silhouette.and(visible);
	crease.maskNode = silhouette.not().and(visible);
	for (const pencil of [grid, rim]) {
		pencil.maskNode = visible;
		pencil.colorNode = ink.rgb;
	}
	const transformEndpoint = (name: string) => transformPoint(attribute(name, 'vec3'));
	const start = transformEndpoint('baseStart');
	const end = transformEndpoint('baseEnd');
	const endpoints = lineEndpointContext(start, end);
	const front = explicitStroke(strokes.depth, false, { color: ink.rgb, recede: flags.y }).material;
	const back = explicitStroke(strokes.depth, true, { color: ink.rgb, recede: flags.y }).material;
	front.opacityNode = ink.a;
	back.opacityNode = ink.a.mul(flags.x);
	front.maskNode = visible;
	back.maskNode = visible;
	for (const pencil of [outer, crease, grid, rim, front, back]) pencil.contextNode = endpoints;
	// Line2 expands a one-pixel ribbon around each endpoint. In an orthographic stage,
	// scaling that offset preserves the CSS width, round caps and centerline depth.
	const endpoint = positionGeometry.y
		.lessThan(/* Exact arithmetic: split the normalized line at its midpoint. */ 0.5)
		.select(start, end);
	const width = rows.inVertex(/* Exact arithmetic: flags column offset. */ 4).w;
	front.positionNode = mix(endpoint, positionLocal, width);
	back.positionNode = mix(endpoint, positionLocal, width.mul(defaults.stageHiddenStrokeWidthRatio));

	const materials = {
		opaque,
		alpha,
		glass,
		veil,
		instanceOpaque,
		instanceAlpha,
		instanceGlass,
		instanceVeil,
		outer,
		crease,
		grid,
		rim,
		front,
		back
	};
	const unique = new Set(Object.values(materials));
	for (const material of unique) material.vertexNode = vertex;
	return {
		...materials,
		count: unique.size,
		delete() {
			for (const material of unique) material.dispose();
		}
	};
}
