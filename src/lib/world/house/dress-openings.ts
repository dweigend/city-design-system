import { houseCourtScale } from '../../domain/house-court';
import type { Random } from '../../core/random';
import {
	buildEntranceCanopy,
	buildFigureOpenings,
	hasOpeningFit,
	buildPrismFaces,
	buildWindowBand,
	type DressBox,
	type HouseDressDefaults,
	type OpeningShape,
	type AdjoiningWall
} from '../../domain/house-dress';
import type { PlacedBody } from './body-state';
import type { DressOptions, DressSurface } from './contract';
import { matchesDressSide, readWallExposure, type BodyWall } from './dress-walls';

export type DressScale = 'calm' | 'regular' | 'large';

export function readDressScale(areaM2: number): DressScale {
	if (areaM2 <= houseCourtScale.calmAreaM2) return 'calm';
	return areaM2 >= houseCourtScale.largeUnitAreaM2 ? 'large' : 'regular';
}

export function readBoxFaces({ center, size, rotation }: DressBox) {
	const [east, north, elevation] = center;
	const [width, depth, height] = size;
	const cosine = Math.cos(rotation);
	const sine = Math.sin(rotation);
	const corners = [
		[-width, -depth],
		[width, -depth],
		[width, depth],
		[-width, depth]
	];
	return buildPrismFaces(
		corners.map(([across, outward]) => [
			east + (across * cosine - outward * sine) / 2,
			north + (across * sine + outward * cosine) / 2
		]),
		elevation - height / 2,
		elevation + height / 2
	);
}

export type OpeningDress = Readonly<{
	scale: DressScale;
	calmAddress: string;
	datumZ: number;
	storyHeightM: number;
	neighbors: readonly AdjoiningWall[];
	random: Random;
	part?: DressOptions;
	partKey?: string;
}>;

function readStoryOpenings(
	wall: BodyWall,
	style: HouseDressDefaults['opening'],
	shape: OpeningShape,
	options: OpeningDress,
	elevationM: number,
	heightM: number
) {
	const scale = options.scale === 'large' ? houseCourtScale.largeOpeningScaleRatio : 1;
	const visible = readWallExposure(wall, options.neighbors);
	if (shape === 'rect')
		return buildWindowBand(wall.frame, {
			elevationM,
			heightM,
			ground: elevationM === options.datumZ,
			scale,
			visible
		}).map(({ box }) => ({ slot: 'pane', faces: readBoxFaces(box) }));
	const { panes, collars } = buildFigureOpenings(wall.frame, {
		readShape: () => shape,
		centerElevationM: elevationM + heightM / 2,
		heightM,
		pitchM: (options.part?.pitchM ?? style.pitchM) * scale,
		sizeM: (options.part?.sizeM ?? style.sizeM) * scale,
		gapM: /* Exact arithmetic: glazing is centered on the wall plane. */ 0,
		flat: true,
		collar: style.collar,
		visible
	});
	return [
		...panes.map((read) => ({ slot: 'pane', faces: read() })),
		...collars.map((read) => ({ slot: 'collar', faces: read() }))
	];
}

function readOpeningShape(
	options: OpeningDress,
	body: PlacedBody,
	wall: BodyWall,
	story: number,
	shapes: readonly OpeningShape[]
) {
	if (shapes.length === 1) return shapes[0];
	const face = encodeURIComponent(wall.face.id);
	const address = options.scale === 'calm' ? options.calmAddress : `${body.id}/${face}/${story}`;
	const key = options.partKey ? `${body.id}/opening-${face}-${story}` : `${address}/opening`;
	return options.random.derive(key).sample([...new Set(shapes)])[0];
}

export function readBodyOpenings(
	body: PlacedBody,
	walls: readonly BodyWall[],
	style: HouseDressDefaults['opening'],
	options: OpeningDress
): DressSurface[] {
	return walls.flatMap((wall) => {
		if (!matchesDressSide(body, wall.face, options.part?.side)) return [];
		const bottom = Math.max(options.datumZ, wall.bottom);
		const count = Math.ceil((wall.top - bottom) / options.storyHeightM);
		const visibleStories = options.scale === 'large' ? Math.min(1, count) : count;
		return Array.from({ length: visibleStories }, (_, index) => {
			const elevation = bottom + index * options.storyHeightM;
			const height = Math.min(options.storyHeightM, wall.top - elevation);
			const story = Math.floor((elevation - options.datumZ) / options.storyHeightM) + 1;
			const shape = readOpeningShape(options, body, wall, story, style.shapes);
			return readStoryOpenings(wall, style, shape, options, elevation, height).map(
				(surface, pane) => ({
					...surface,
					id: `${options.partKey ?? 'opening'}/${body.id}/${wall.face.id}/${story}/${pane}`,
					body: body.id
				})
			);
		}).flat();
	});
}

export function addCanopy(
	body: PlacedBody,
	walls: readonly BodyWall[],
	style: HouseDressDefaults,
	opening: OpeningDress,
	canopies: DressSurface[]
) {
	if (!style.parts.accent) return;
	for (const wall of walls) {
		const { frame } = wall;
		const elevation = opening.datumZ;
		const box = buildEntranceCanopy(
			frame,
			elevation,
			/* Exact arithmetic: no inset on the facade plane. */ 0
		);
		const [width, , height] = box.size;
		const half = frame.length / 2;
		const bottom = box.center[2] - height / 2;
		const rectangle = [half - width / 2, bottom, half + width / 2, bottom + height] as const;
		const { rectangles, toleranceM: openingToleranceM } = readWallExposure(wall, opening.neighbors);
		if (!hasOpeningFit(rectangles, rectangle, openingToleranceM)) continue;
		canopies.push({
			id: `canopy/${body.id}`,
			body: body.id,
			slot: 'canopy',
			faces: readBoxFaces(box)
		});
		return;
	}
}
