import { defaults } from '../../../config/module-body';
import {
	dotProduct,
	isConvexCounterclockwise,
	isFiniteVector,
	isSimpleRing,
	measurePolygon,
	scaled,
	sum,
	unitVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { readPorts, type ModuleBody } from './body';
import { readBodyFramePoint, worldBodyFrame } from './local-frame';
import { joinedRingFaces, physicalPatch } from './physical-face';

export type RibbonUse = 'floor' | 'ramp' | 'wall' | 'roof';

export type RibbonParameters = Readonly<{
	body: string;
	frame: string;
	/** Ordered section centreline in local XZ metres, extruded along local Y. */
	pathM: readonly Vec2[];
	uses: readonly RibbonUse[];
	widthM: number;
	thicknessM?: number;
	bearing: 'ground' | 'attached';
}>;

const half = /* Exact arithmetic: half the plate thickness on either side. */ 0.5;
const zero = /* Exact arithmetic: section vectors lie in the XZ plane and local Y starts at zero. */ 0;
const one = /* Exact arithmetic: unit normal and positive offset sign. */ 1;
const reverse = /* Exact arithmetic: opposite offset direction. */ -1;
const sectionSize = /* Exact arithmetic: X and Z in a section point. */ 2;
const segmentStart = (i: number) => i === 0;
const topFace = /* Exact arithmetic: two caps precede the segment quad sides. */ 2;
const underside = /* Exact arithmetic: the second skin follows the first joint face. */ 4;
const faceKey = (segment: number, use: RibbonUse, face: number) =>
	encodeKey(['ribbon', String(segment), face === topFace ? use : 'edge', String(face)]);

function normals(path: readonly Vec2[]) {
	return path.slice(1).map(([x, z], i) => {
		const [a, b] = path[i];
		const [nx, , nz] = unitVector([b - z, zero, x - a]);
		return [nx, zero, nz] as Vec3;
	});
}

function readMiter(path: readonly Vec2[], thickness: number) {
	const directions = normals(path);
	const offset = path.map(([x, z], i) => {
		const before = directions[i - 1] ?? directions[i];
		const after = directions[i] ?? before;
		const projection = one + dotProduct(before, after);
		if (projection <= defaults.cutGridM)
			throw new RangeError('Ribbon reverses direction at a fold');
		return {
			at: [x, zero, z] as Vec3,
			offset: scaled(sum(before, after), (half * thickness) / projection)
		};
	});
	const side = (sign: number) =>
		offset.map(({ at, offset }) => {
			const [x, , z] = sum(at, scaled(offset, sign));
			return [x, z] as Vec2;
		});
	const a = side(one);
	const b = side(reverse);
	if (!isSimpleRing([...a, ...b.toReversed()]))
		throw new RangeError('Folded ribbon section intersects itself');
	return { a, b };
}

function validateRibbonUse(use: RibbonUse, from: Vec2, to: Vec2) {
	const horizontal = Math.abs(to[1] - from[1]) <= defaults.cutGridM;
	const vertical = Math.abs(to[0] - from[0]) <= defaults.cutGridM;
	const aligned = {
		floor: horizontal,
		ramp: !horizontal && !vertical,
		wall: vertical,
		roof: !vertical
	};
	if (!Object.hasOwn(aligned, use) || !aligned[use])
		throw new RangeError(`Ribbon segment orientation does not match use ${String(use)}`);
}

function readSegmentFaces(
	{ a, b }: ReturnType<typeof readMiter>,
	params: RibbonParameters,
	frame: typeof worldBodyFrame
) {
	return params.uses.map((use, i) => {
		validateRibbonUse(use, params.pathM[i], params.pathM[i + 1]);
		const ring = [a[i], a[i + 1], b[i + 1], b[i]];
		const ccw = measurePolygon(ring).area > 0;
		if (!isConvexCounterclockwise(ccw ? ring : ring.toReversed()))
			throw new RangeError('Fold consumes the entire adjoining ribbon segment');
		const at = (y: number) => ring.map(([x, z]) => readBodyFramePoint(frame, [x, y, z]));
		const faces = joinedRingFaces(at(zero), at(params.widthM));
		return { use, faces };
	});
}

function validateRibbon(params: RibbonParameters, frame: typeof worldBodyFrame, thickness: number) {
	if (
		!params.body ||
		params.frame !== frame.frame ||
		!Number.isFinite(params.widthM) ||
		params.widthM <= 0 ||
		!Number.isFinite(thickness) ||
		thickness <= 0
	)
		throw new RangeError('Ribbon requires a body ID, resolved frame and positive stock dimensions');
}

function validateRibbonPath(params: RibbonParameters) {
	const { pathM, uses, bearing } = params;
	if (
		!Array.isArray(pathM) ||
		!Array.isArray(uses) ||
		!uses.length ||
		pathM.length !== uses.length + 1 ||
		!pathM.every((point) => isFiniteVector(point, sectionSize))
	)
		throw new RangeError('Ribbon requires an ordered path with one use per segment');
	if (bearing !== 'ground' && bearing !== 'attached')
		throw new RangeError('Ribbon requires a ground or attached bearing');
}

export function buildRibbonBody(params: RibbonParameters, frame = worldBodyFrame): ModuleBody {
	const thickness = params.thicknessM ?? defaults.ribbonThicknessM;
	validateRibbon(params, frame, thickness);
	validateRibbonPath(params);
	const segments = readSegmentFaces(readMiter(params.pathM, thickness), params, frame);
	const patches = segments.flatMap(({ faces, use }, i) => {
		const next = /* Exact arithmetic: joint face at the end of the quad. */ 3;
		const previous = /* Exact arithmetic: joint face at the start of the quad. */ 5;
		return faces.flatMap((face, faceIndex) => {
			if (faceIndex === next && i < segments.length - 1) return [];
			if (faceIndex === previous && !segmentStart(i)) return [];
			return [physicalPatch(faceKey(i, use, faceIndex), face)];
		});
	});
	return {
		id: params.body,
		cells: [],
		patches,
		ports: readPorts({ id: params.body, patches }),
		physical: {
			free: params.bearing,
			panels: segments.map(({ faces, use }, i) => ({
				skins: [faceKey(i, use, topFace), faceKey(i, use, underside)],
				envelope: faces
			})),
			pieces: segments.map(({ faces }) => faces)
		}
	};
}
