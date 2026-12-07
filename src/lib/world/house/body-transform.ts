import { displacement, scaled, sum, type Vec3 } from '../../core/geometry';
import { readPorts, type BodyPatch, type ModuleBody } from '../../domain/module-body';
import type { PlacedBody } from './body-state';

export const origin: Vec3 = /* Exact arithmetic: origin of the world frame. */ [0, 0, 0];
export const up: Vec3 = /* Exact arithmetic: basis of the world elevation axis. */ [0, 0, 1];
export const worldEast: Vec3 = /* Exact arithmetic: basis of the world east axis. */ [1, 0, 0];
export const worldNorth: Vec3 = /* Exact arithmetic: basis of the world north axis. */ [0, 1, 0];

const identityAngle = /* Exact arithmetic: zero radians is an identity rotation. */ 0;

export type BodyTransform = Readonly<{
	point: (point: Vec3) => Vec3;
	direction: (direction: Vec3) => Vec3;
}>;

export function readRotation({
	yaw = identityAngle,
	pitch = identityAngle,
	roll = identityAngle
}: {
	yaw?: number;
	pitch?: number;
	roll?: number;
}) {
	const rollCosine = Math.cos(roll);
	const rollSine = Math.sin(roll);
	const pitchCosine = Math.cos(pitch);
	const pitchSine = Math.sin(pitch);
	const yawCosine = Math.cos(yaw);
	const yawSine = Math.sin(yaw);
	return ([east, north, elevation]: Vec3): Vec3 => {
		const rolledNorth = rollCosine * north - rollSine * elevation;
		const rolledHeight = rollSine * north + rollCosine * elevation;
		const pitchedEast = pitchCosine * east + pitchSine * rolledHeight;
		return [
			yawCosine * pitchedEast - yawSine * rolledNorth,
			yawSine * pitchedEast + yawCosine * rolledNorth,
			-pitchSine * east + pitchCosine * rolledHeight
		];
	};
}

export function createBodyTransform(
	direction: BodyTransform['direction'],
	pivot: Vec3,
	offset: Vec3
): BodyTransform {
	return {
		direction,
		point: (point) => sum(sum(pivot, direction(displacement(pivot, point))), offset)
	};
}

function transformPatch(patch: BodyPatch, { point, direction }: BodyTransform): BodyPatch {
	return {
		...patch,
		loop: patch.loop.map(point),
		inset: patch.inset.map(point),
		normal: direction(patch.normal),
		...(patch.holes && { holes: patch.holes.map((ring) => ring.map(point)) }),
		...(patch.trianglesM && {
			trianglesM: patch.trianglesM.map(
				([first, second, third]) => [point(first), point(second), point(third)] as const
			)
		})
	};
}

export function transformModule(module: ModuleBody, transform: BodyTransform): ModuleBody {
	const patches = module.patches.map((patch) => transformPatch(patch, transform));
	const transformFaces = (faces: readonly (readonly Vec3[])[]) =>
		faces.map((face) => face.map(transform.point));
	const physical = module.physical;
	return {
		...module,
		patches,
		ports: readPorts({ id: module.id, patches }),
		...(physical && {
			physical: {
				...physical,
				pieces: physical.pieces.map(transformFaces),
				...(physical.envelope && { envelope: transformFaces(physical.envelope) }),
				...(physical.panels && {
					panels: physical.panels.map((panel) => ({
						...panel,
						envelope: transformFaces(panel.envelope)
					}))
				}),
				...(physical.voids && {
					voids: physical.voids.map((cut) => ({ ...cut, faces: transformFaces(cut.faces) }))
				})
			}
		})
	};
}

export function transformBody(placed: PlacedBody, transform: BodyTransform): PlacedBody {
	const { pose } = placed;
	return {
		...placed,
		module: transformModule(placed.module, transform),
		pose: {
			origin: transform.point(pose.origin),
			east: transform.direction(pose.east),
			north: transform.direction(pose.north),
			up: transform.direction(pose.up)
		}
	};
}

export function readBodyDirection({ pose }: PlacedBody, [east, north, elevation]: Vec3): Vec3 {
	return sum(sum(scaled(pose.east, east), scaled(pose.north, north)), scaled(pose.up, elevation));
}

export function readBodyPoint(placed: PlacedBody, point: Vec3): Vec3 {
	return sum(placed.pose.origin, readBodyDirection(placed, point));
}
