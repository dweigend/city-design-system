import { bodyDefaults } from '../../../config/house';
import {
	crossProduct,
	displacement,
	dotProduct,
	scaled,
	sum,
	unitVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { readLoopCenter } from '../../domain/address-space';
import type { BodyPatch } from '../../domain/module-body';
import type { PlacedBody } from './body-state';
import { readBodyPoint } from './body-transform';
import type { CutOptions, PortSide } from './contract';
import { storyPatchPrefix } from './pose-stories';
import { readSideDirection } from './targets';

export function readCutFace(
	placed: PlacedBody,
	side: PortSide,
	story?: number
): BodyPatch | undefined {
	const direction = readSideDirection(placed, side);
	const height = placed.dimensions[2] / placed.stories;
	const center =
		story === undefined
			? undefined
			: readBodyPoint(
					placed,
					/* Exact arithmetic: point on the story axis. */ [0, 0, (story - 0.5) * height]
				);
	const horizontal = side === 'top' || side === 'bottom';
	const faces = placed.module.patches.filter(
		(patch) => !patch.physical?.pocket && dotProduct(patch.normal, direction) > 0
	);
	const matchingStory =
		!horizontal && story !== undefined
			? faces.filter(({ id }) => id.startsWith(storyPatchPrefix(story)))
			: [];
	return (matchingStory.length ? matchingStory : faces).toSorted((first, second) => {
		const alignment = dotProduct(second.normal, direction) - dotProduct(first.normal, direction);
		if (Math.abs(alignment) > Number.EPSILON) return alignment;
		const firstCenter = readLoopCenter(first.inset);
		const secondCenter = readLoopCenter(second.inset);
		if (horizontal) return dotProduct(displacement(firstCenter, secondCenter), direction);
		if (!center) return 0;
		const distance = (point: Vec3) =>
			Math.abs(dotProduct(displacement(center, point), placed.pose.up));
		return distance(firstCenter) - distance(secondCenter);
	})[0];
}

function readCutAxes(placed: PlacedBody, normal: Vec3, horizontal: boolean) {
	const axis = horizontal
		? sum(placed.pose.east, scaled(normal, -dotProduct(placed.pose.east, normal)))
		: crossProduct(placed.pose.up, normal);
	const across = unitVector(axis);
	return { across, over: crossProduct(normal, across) };
}

function readArch(width: number, height: number): Vec2[] {
	const halfWidth = width / 2;
	const halfHeight = height / 2;
	const arch = Array.from({ length: bodyDefaults.bodyArchSegments + 1 }, (_, index): Vec2 => {
		const position = (Math.PI * index) / bodyDefaults.bodyArchSegments;
		return [Math.cos(position) * halfWidth, Math.sin(position) * halfHeight];
	});
	return [[-halfWidth, -halfHeight], [halfWidth, -halfHeight], ...arch];
}

function readRectangle(width: number, height: number): Vec2[] {
	return [
		[-width / 2, -height / 2],
		[width / 2, -height / 2],
		[width / 2, height / 2],
		[-width / 2, height / 2]
	];
}

function readOpeningSize(availableHeight: number, availableWidth: number, options: CutOptions) {
	const width = options.widthM ?? availableWidth * bodyDefaults.bodyCutWidthRatio;
	const height = options.heightM ?? availableHeight * bodyDefaults.bodyCutHeightRatio;
	const margin = options.rimM ?? bodyDefaults.bodyCutRimM;
	if (width + margin + margin > availableWidth || height + margin + margin > availableHeight)
		throw new RangeError('Cut needs a rim on every side of its opening');
	return { width, height };
}

export function readCutRim(
	placed: PlacedBody,
	entry: BodyPatch,
	side: PortSide,
	options: CutOptions
) {
	const horizontal = side === 'bottom' || side === 'top';
	const { across, over } = readCutAxes(placed, entry.normal, horizontal);
	const center = readLoopCenter(entry.inset);
	const extents = (axis: Vec3) => {
		const projection = entry.inset.map((point) => dotProduct(displacement(center, point), axis));
		return [Math.min(...projection), Math.max(...projection)] as const;
	};
	const [minAcross, maxAcross] = extents(across);
	const [minOver, maxOver] = extents(over);
	const availableWidth = maxAcross - minAcross;
	const faceHeight = maxOver - minOver;
	const storyHeight = placed.dimensions[2] / placed.stories;
	const { width, height } = readOpeningSize(
		horizontal ? faceHeight : Math.min(faceHeight, storyHeight),
		availableWidth,
		options
	);
	const overCenter =
		!horizontal && options.story !== undefined
			? dotProduct(
					displacement(
						center,
						readBodyPoint(
							placed,
							/* Exact arithmetic: point on the story axis. */ [
								0,
								0,
								(options.story - 0.5) * storyHeight
							]
						)
					),
					over
				)
			: (minOver + maxOver) / 2;
	const opening = options.type === 'arch' ? readArch(width, height) : readRectangle(width, height);
	return opening.map(([along, rise]) =>
		sum(
			center,
			sum(scaled(across, (minAcross + maxAcross) / 2 + along), scaled(over, overCenter + rise))
		)
	);
}
