import { defaults } from '../../../config/house-dress';
import type { Vec2, Vec3 } from '../../core/geometry';
import { sweepWallFigure, type DressFaces } from './solids';
import type { OpeningShape } from './styles';
import {
	fitsOpening,
	type DressBox,
	type WallExposure,
	type WallFrame,
	type WallRectangle
} from './wall';

const {
	windowPitchM,
	windowWidthM,
	windowHeightM,
	windowSillM,
	groundOpeningHeightM,
	openingDepthM,
	curveSegments,
	figureDepthM,
	collarShareRatio,
	figureOpeningClearanceDivisor
} = defaults;

export type WindowBandOptions = Readonly<{
	elevationM: number;
	heightM: number;
	ground: boolean;
	scale: number;
	pitchM?: number;
	sizeM?: number;
	visible?: WallExposure;
}>;

export type DressWindow = Readonly<{ rect: WallRectangle; box: DressBox }>;

export function buildWindowBand(wall: WallFrame, options: WindowBandOptions): DressWindow[] {
	const { elevationM, heightM, ground, scale, visible } = options;
	const count = Math.floor(wall.length / ((options.pitchM ?? windowPitchM) * scale));
	const sill = ground ? 0 : windowSillM * scale;
	const nominalHeight = (ground ? groundOpeningHeightM : windowHeightM) * scale;
	const nominalWidth = (options.sizeM ?? windowWidthM) * scale;
	const height = Math.min(nominalHeight, heightM - sill);
	if (!(height > 0) || count === 0) return [];
	const width = Math.min(nominalWidth, wall.length / count);
	const bottom = elevationM + sill;
	return Array.from({ length: count }, (_, index) => (index + 0.5) / count).flatMap((fraction) => {
		const alongM = fraction * wall.length;
		const rect: WallRectangle = [alongM - width / 2, bottom, alongM + width / 2, bottom + height];
		if (visible && !fitsOpening(visible.rectangles, rect, visible.toleranceM)) return [];
		const [east, north] = wall.at(fraction, 0);
		const box: DressBox = {
			center: [east, north, bottom + height / 2],
			size: [width, openingDepthM, height],
			rotation: wall.rotation
		};
		return [{ rect, box }];
	});
}

export type FigureOpeningOptions = Readonly<{
	readShape: (paneIndex: number) => OpeningShape;
	centerElevationM: number;
	heightM: number;
	pitchM: number;
	sizeM: number;
	gapM: number;
	flat: boolean;
	collar: boolean;
	visible?: WallExposure;
}>;

export type FigureOpenings = Readonly<{
	panes: (() => DressFaces)[];
	collars: (() => DressFaces)[];
}>;

const figureSides = {
	round: curveSegments,
	triangle: /* Exact arithmetic: triangle corners. */ 3
};

function regularOutline(radius: number, sides: number): Vec2[] {
	return Array.from({ length: sides }, (_, corner) => {
		const angle = Math.PI / 2 + (2 * Math.PI * corner) / sides;
		return [radius * Math.cos(angle), radius * Math.sin(angle)];
	});
}

function buildFigure(
	openingShape: Exclude<OpeningShape, 'rect'>,
	center: Vec3,
	along: Vec2,
	normal: Vec2,
	radius: number,
	depth: number
): DressFaces {
	const outline = regularOutline(radius, figureSides[openingShape]);
	return sweepWallFigure(outline, center, along, normal, depth);
}

function readFigureOpeningCount(wallLengthM: number, pitchM: number, flat: boolean): number {
	const count = flat ? Math.max(1, Math.floor(wallLengthM / pitchM)) : 1;
	return !Number.isFinite(count) || wallLengthM < pitchM / 2 ? 0 : count;
}

export function buildFigureOpenings(
	wall: WallFrame,
	options: FigureOpeningOptions
): FigureOpenings {
	const { pitchM, heightM, sizeM, centerElevationM, gapM, flat, collar, visible, readShape } =
		options;
	const panes: FigureOpenings['panes'] = [];
	const collars: FigureOpenings['collars'] = [];
	const count = readFigureOpeningCount(wall.length, pitchM, flat);
	if (count === 0) return { panes, collars };
	const along: Vec2 = [Math.cos(wall.rotation), Math.sin(wall.rotation)];
	for (let index = 0; index < count; index += 1) {
		const openingShape = readShape(index);
		if (openingShape === 'rect') continue;
		const radius = Math.min(
			sizeM,
			heightM / figureOpeningClearanceDivisor,
			wall.length / (count * figureOpeningClearanceDivisor)
		);
		const fraction = (index + 1 / 2) / count;
		const alongM = fraction * wall.length;
		const reach = collar ? radius * collarShareRatio : radius;
		const fit: WallRectangle = [
			alongM - reach,
			centerElevationM - reach,
			alongM + reach,
			centerElevationM + reach
		];
		if (visible && !fitsOpening(visible.rectangles, fit, visible.toleranceM)) continue;
		const [east, north] = wall.at(fraction, -gapM);
		const center: Vec3 = [east, north, centerElevationM];
		panes.push(() =>
			buildFigure(openingShape, center, along, wall.normal, radius, figureDepthM * 2)
		);
		if (collar)
			collars.push(() =>
				buildFigure(
					openingShape,
					center,
					along,
					wall.normal,
					radius * collarShareRatio,
					figureDepthM
				)
			);
	}
	return { panes, collars };
}
