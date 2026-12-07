import { defaults } from '../../../config/house-dress';
import type { Vec2, Vec3 } from '../../core/geometry';
import { sweepWallFigure, type DressFaces } from './solids';
import type { OpeningKind } from './styles';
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
	visible?: WallExposure;
}>;

export type DressWindow = Readonly<{ rect: WallRectangle; box: DressBox }>;

export function buildWindowBand(wall: WallFrame, options: WindowBandOptions): DressWindow[] {
	const { elevationM, heightM, ground, scale, visible } = options;
	if (!Number.isFinite(wall.length) || wall.length <= 0) {
		throw new RangeError('Wall length must be positive and finite');
	}
	if (
		!Number.isFinite(elevationM) ||
		!Number.isFinite(heightM) ||
		!Number.isFinite(scale) ||
		scale <= 0
	) {
		throw new RangeError('Window band elevation, height and positive scale must be finite');
	}
	const count = Math.floor(wall.length / (windowPitchM * scale));
	const sill = ground ? 0 : windowSillM * scale;
	const nominalHeight = (ground ? groundOpeningHeightM : windowHeightM) * scale;
	const nominalWidth = windowWidthM * scale;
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
	readKind: (paneIndex: number) => OpeningKind | 'arch';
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

function archOutline(radius: number): Vec2[] {
	// A half-circle rises from the springline, over a rectangular lower half.
	const steps = curveSegments / 2;
	const arch = Array.from({ length: steps + 1 }, (_, step): Vec2 => {
		const angle = (Math.PI * step) / steps;
		return [radius * Math.cos(angle), radius * Math.sin(angle)];
	});
	arch.push([-radius, -radius], [radius, -radius]);
	return arch;
}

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
	kind: Exclude<OpeningKind, 'rect'> | 'arch',
	center: Vec3,
	along: Vec2,
	normal: Vec2,
	radius: number,
	depth: number
): DressFaces {
	const outline = kind === 'arch' ? archOutline(radius) : regularOutline(radius, figureSides[kind]);
	return sweepWallFigure(outline, center, along, normal, depth);
}

export function buildFigureOpenings(
	wall: WallFrame,
	options: FigureOpeningOptions
): FigureOpenings {
	const { pitchM, heightM, sizeM, centerElevationM, gapM, flat, collar, visible, readKind } =
		options;
	if (!Number.isFinite(wall.length) || wall.length <= 0) {
		throw new RangeError('Wall length must be positive and finite');
	}
	if (
		!Number.isFinite(pitchM) ||
		pitchM <= 0 ||
		!Number.isFinite(heightM) ||
		heightM <= 0 ||
		!Number.isFinite(sizeM) ||
		sizeM <= 0 ||
		!Number.isFinite(centerElevationM) ||
		!Number.isFinite(gapM)
	) {
		throw new RangeError('Figure opening dimensions must be finite and positive');
	}
	const panes: FigureOpenings['panes'] = [];
	const collars: FigureOpenings['collars'] = [];
	const count = flat ? Math.max(1, Math.floor(wall.length / pitchM)) : 1;
	if (!Number.isFinite(count) || wall.length < pitchM / 2) return { panes, collars };
	const radius = Math.min(
		sizeM,
		heightM / figureOpeningClearanceDivisor,
		wall.length / (count * figureOpeningClearanceDivisor)
	);
	const along: Vec2 = [Math.cos(wall.rotation), Math.sin(wall.rotation)];
	for (let index = 0; index < count; index += 1) {
		const kind = readKind(index);
		if (kind === 'rect') continue;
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
		panes.push(() => buildFigure(kind, center, along, wall.normal, radius, figureDepthM * 2));
		if (collar)
			collars.push(() =>
				buildFigure(kind, center, along, wall.normal, radius * collarShareRatio, figureDepthM)
			);
	}
	return { panes, collars };
}
