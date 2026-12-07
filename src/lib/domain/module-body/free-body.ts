import {
	isFiniteVector,
	isConvexCounterclockwise,
	isSimpleRing,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { readPorts, type ModuleBody } from './body';
import { readBodyFramePoint, worldBodyFrame, type ResolvedBodyFrame } from './local-frame';
import { joinedRingFaces, physicalPatch } from './physical-face';
import type { ModulePassport } from './site';

export type FreeBodyParameters = Readonly<{
	body: string;
	frame: string;
	/** Lower-left origin and XYZ dimensions of the prism in the named frame. */
	originM: Vec3;
	sizeM: Vec3;
	/** Optional strictly convex CCW plan ring in unit coordinates. Default is a rectangle. */
	profile?: readonly Vec2[];
	bearing: 'ground' | 'attached';
	passport?: ModulePassport;
}>;

const rectangle: readonly Vec2[] = /* Exact arithmetic: corners of the unit square. */ [
	[0, 0],
	[1, 0],
	[1, 1],
	[0, 1]
];

const isArray = (value: unknown): boolean => Array.isArray(value);

function validateProfile(profile: readonly Vec2[]) {
	if (
		!isArray(profile) ||
		!profile.every((point) => isFiniteVector(point, 2) && point.every((x) => x >= 0 && x <= 1))
	)
		throw new RangeError('Free body profile must use finite unit coordinates');
	if (!isSimpleRing(profile) || !isConvexCounterclockwise(profile))
		throw new RangeError('Free body profile must be simple, convex and counterclockwise');
}

function validateDimensions(params: FreeBodyParameters, frame: ResolvedBodyFrame) {
	if (
		!params.body ||
		params.frame !== frame.frame ||
		!isFiniteVector(params.originM, 3) ||
		!isFiniteVector(params.sizeM, 3) ||
		params.sizeM.some((n) => n <= 0)
	)
		throw new RangeError(
			'Free body requires an identity, a resolved frame and positive dimensions'
		);
	if (params.bearing !== 'ground' && params.bearing !== 'attached')
		throw new RangeError('Free body requires a ground or attached bearing');
}

export function buildFreeBody(params: FreeBodyParameters, frame = worldBodyFrame): ModuleBody {
	validateDimensions(params, frame);
	const {
		body,
		originM: [x, y, z],
		sizeM: [width, depth, height],
		bearing,
		passport
	} = params;
	const profile = params.profile ?? rectangle;
	validateProfile(profile);
	const ring = (elevation: number) =>
		profile.map(([u, v]) => readBodyFramePoint(frame, [x + u * width, y + v * depth, elevation]));
	const envelope = joinedRingFaces(ring(z), ring(z + height));
	const keys = ['base', 'top', ...profile.map((_, i) => encodeKey(['side', String(i)]))];
	const patches = envelope.map((face, i) => physicalPatch(keys[i], face));
	return {
		id: body,
		cells: [],
		patches,
		ports: readPorts({ id: body, patches }),
		physical: { free: bearing, envelope, pieces: [envelope] },
		...(passport && { passport })
	};
}
