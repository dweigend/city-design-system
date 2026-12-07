import { defaults } from '../../../config/tectonic-studies';
import type { Vec2, Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import type { FreeBodyParameters } from '../../domain/module-body';
import type { BodyExtensionNode, HollowParameters } from '../architecture-graph';

export const version = 'body-model/1';
export const origin = /* Exact arithmetic: origin of the world frame. */ [0, 0, 0] as const;
export const ground = origin[2];
export const xAxis = /* Exact arithmetic: unit vector along X. */ [1, 0, 0] as const;
export const xDirection = /* Exact arithmetic: unit vector in the plan along X. */ [1, 0] as const;
export const pair = /* Exact arithmetic: two members in a pair. */ 2;
export const half = /* Exact arithmetic: midpoint factor. */ 0.5;
export const side = (index: number) => encodeKey(['side', String(index)]);
export const compass = /* Exact arithmetic: box side order south, east, north, west. */ [
	0, 1, 2, 3
] as const;
export const [south, east, north, west] = compass;
export const quadrant = Math.PI * half;
export const unit = /* Exact arithmetic: unit factor. */ 1;
export const port = (module: string, socket: string) => ({ module, socket });
export const round =
	/* Exact arithmetic: an eight-vertex carrier profile in normalized coordinates. */ [
		[0.25, 0],
		[0.75, 0],
		[1, 0.25],
		[1, 0.75],
		[0.75, 1],
		[0.25, 1],
		[0, 0.75],
		[0, 0.25]
	] as const;
export const capsule =
	/* Exact arithmetic: two elongated sides and faceted end caps in unit coordinates. */ [
		[0.2, 0],
		[0.8, 0],
		[0.94, 0.15],
		[1, 0.5],
		[0.94, 0.85],
		[0.8, 1],
		[0.2, 1],
		[0.06, 0.85],
		[0, 0.5],
		[0.06, 0.15]
	] as const;

export function body(
	id: string,
	originM: Vec3,
	sizeM: Vec3,
	overrides: Partial<Omit<FreeBodyParameters, 'body' | 'originM' | 'sizeM'>> = {}
): Extract<BodyExtensionNode, { op: 'body-free' }> {
	return {
		id,
		op: 'body-free',
		params: { version, body: id, originM, sizeM, frame: 'world', bearing: 'ground', ...overrides }
	};
}

export function hollow(
	id: string,
	params: HollowParameters
): Extract<BodyExtensionNode, { op: 'body-hollow' }> {
	return { id, op: 'body-hollow', params: { version, ...params } };
}

export function openingRim(center: Vec2, width: number, height: number, arch: boolean) {
	const radius = width * half;
	const sill = center[1] - height * half;
	const head = sill + height;
	const [u] = center;
	const shoulders = head - radius * half;
	const crown: readonly Vec2[] = arch
		? [
				[u + radius, shoulders],
				[u, head],
				[u - radius, shoulders]
			]
		: [
				[u + radius, head],
				[u - radius, head]
			];
	return [[u - radius, sill], [u + radius, sill], ...crown] as const;
}

export function frontOpening(
	id: string,
	host: ReturnType<typeof body>,
	kind: 'arch' | 'passage' | 'recess',
	offset = half
) {
	const {
		body,
		originM: [x, y, z],
		sizeM: [width, , height]
	} = host.params;
	const rimM = openingRim(
		[x + width * offset, z + height * half],
		defaults.portalM,
		defaults.portalM,
		kind === 'arch'
	).map(([u, v]): Vec3 => [u, y, v]);
	const face = side(south);
	const cut =
		kind === 'recess'
			? { face, mode: 'sink' as const, rimM, depthM: defaults.recessM }
			: { face, mode: 'pierce' as const, rimM, exit: side(north) };
	return hollow(id, { body, kind, cut: { ...cut, marginM: defaults.edgeMarginM } });
}
