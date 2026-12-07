import { houseCourtScale } from '../../domain/house-court';
import { dotProduct, type Vec2, type Vec3 } from '../../core/geometry';
import {
	readExposedWall,
	readWallFrame,
	type AdjoiningWall,
	type WallFrame,
	type WallRectangle
} from '../../domain/house-dress';
import { required } from '../../core/invariant';
import type { BodyPatch } from '../../domain/module-body';
import type { PlacedBody } from './body-state';
import type { HouseBuildContext, PortSide } from './contract';
import { readSideDirection } from './targets';

const tolerance = houseCourtScale.faceToleranceM;

export type BodyWall = Readonly<{
	frame: WallFrame;
	face: BodyPatch;
	bottom: number;
	top: number;
}>;

export function readBodyWalls(body: PlacedBody): BodyWall[] {
	return body.module.patches.flatMap((face) => {
		const { inset, normal } = face;
		if (face.physical?.pocket || Math.abs(normal[2]) > tolerance) return [];
		const bottom = Math.min(...inset.map((point) => point[2]));
		const top = Math.max(...inset.map((point) => point[2]));
		const along = ([east, north]: Vec3) => -east * normal[1] + north * normal[0];
		const low = inset
			.filter((point) => point[2] - bottom <= tolerance)
			.toSorted((a, b) => along(a) - along(b));
		const high = inset
			.filter((point) => top - point[2] <= tolerance)
			.toSorted((a, b) => along(a) - along(b));
		if (low.length < 2 || high.length < 2) return [];
		const start = along(low[0]) > along(high[0]) ? low[0] : high[0];
		const lowEnd = required(low.at(-1), 'bottom wall endpoint');
		const highEnd = required(high.at(-1), 'top wall endpoint');
		const end = along(lowEnd) < along(highEnd) ? lowEnd : highEnd;
		if (along(end) - along(start) <= tolerance) return [];
		const ring: Vec2[] = [
			[start[0], start[1]],
			[end[0], end[1]]
		];
		return [
			{
				frame: readWallFrame(ring, /* Exact arithmetic: first and only wall edge. */ 0),
				face,
				bottom,
				top
			}
		];
	});
}

function readSiblingWall({ normal, inset, physical }: BodyPatch): AdjoiningWall | undefined {
	if (physical?.pocket || Math.abs(normal[2]) > tolerance) return;
	const along = ([east, north]: Vec3) => -east * normal[1] + north * normal[0];
	const ordered = inset.toSorted((first, second) => along(first) - along(second));
	const first = ordered[0];
	const last = required(ordered.at(-1), 'adjoining wall endpoint');
	const elevations = inset.map((point) => point[2]);
	return {
		a: [first[0], first[1]],
		b: [last[0], last[1]],
		bottom: Math.min(...elevations),
		top: Math.max(...elevations)
	};
}

export function readAdjoiningWalls(
	context: HouseBuildContext,
	siblings: readonly PlacedBody[]
): AdjoiningWall[] {
	return [
		...context.neighborFaces.map(({ from, to, baseZ, topZ }) => ({
			a: from,
			b: to,
			bottom: baseZ,
			top: topZ
		})),
		...siblings.flatMap(({ module }) =>
			module.patches.flatMap((patch) => readSiblingWall(patch) ?? [])
		)
	];
}

function readHoleWall(hole: readonly Vec3[], { a, rotation }: WallFrame): AdjoiningWall {
	const direction: Vec2 = [Math.cos(rotation), Math.sin(rotation)];
	const along = ([east, north]: Vec3) =>
		(east - a[0]) * direction[0] + (north - a[1]) * direction[1];
	const positions = hole.map(along);
	const at = (meter: number): Vec2 => [a[0] + meter * direction[0], a[1] + meter * direction[1]];
	return {
		a: at(Math.max(...positions)),
		b: at(Math.min(...positions)),
		bottom: Math.min(...hole.map((point) => point[2])),
		top: Math.max(...hole.map((point) => point[2]))
	};
}

export function readWallExposure(wall: BodyWall, neighbors: readonly AdjoiningWall[]) {
	const { frame, face, bottom, top } = wall;
	const cuts = face.holes?.map((hole) => readHoleWall(hole, frame)) ?? [];
	return {
		rectangles: readExposedWall([...neighbors, ...cuts], frame, bottom, top, tolerance),
		toleranceM: tolerance
	};
}

export function readWallRectangle(
	wall: WallFrame,
	[left, bottom, right, top]: WallRectangle
): Vec3[] {
	const start = wall.at(left / wall.length, 0);
	const end = wall.at(right / wall.length, 0);
	return [
		[...start, bottom],
		[...end, bottom],
		[...end, top],
		[...start, top]
	];
}

export function matchesDressSide(body: PlacedBody, face: BodyPatch, side?: PortSide) {
	return (
		side === undefined || dotProduct(face.normal, readSideDirection(body, side)) > Math.SQRT1_2
	);
}
