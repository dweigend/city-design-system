import { readHouseDetail } from './house-display';
import { projectCladHouse } from './house-clad';
import { defaults } from '../../../config/architecture-study';
import { bounds } from '../../core/object';
import { createCellSpace } from '../../domain/cell-space';
import {
	createHouseCourt,
	createHouseObject,
	houseFaces,
	houseFigures,
	houseStyles,
	type HouseStyleName
} from '../../domain/house-court';
import type { DisplayLevel } from '../focus';
import { blockTriangleBudget, houseMaterials, houseSheetGapM } from '../house-projection';
import type { Drawable } from '../surface';
import { parcelShapes, type ParcelShape } from './parcels';

/** One house of the chapter: parcel shape, style, block inputs, seed and display level. */
export type HouseSetup = Readonly<{
	shape: ParcelShape;
	style: HouseStyleName;
	height: number;
	width: number;
	complexity: number;
	seed: number;
	level: DisplayLevel;
}>;

/** The styles in menu order, neutral first. */
export const styleNames = Object.keys(houseStyles) as HouseStyleName[];
const builtStyles = styleNames.filter((name) => name !== 'neutral');

function buildCourt(setup: HouseSetup) {
	const style = houseStyles[setup.style];
	const space = createCellSpace(parcelShapes[setup.shape].parcel);
	const house = createHouseCourt(space, setup, style);
	return { space, house, style };
}

/** Measures the selected house without preparing its model or cladding. */
export function readHouseFigures(setup: HouseSetup) {
	const { space, house } = buildCourt(setup);
	return houseFigures(space, house);
}

function build(setup: HouseSetup) {
	const { space, house, style } = buildCourt(setup);
	const detail = readHouseDetail(setup.level);
	const object = createHouseObject(space, house, detail, style);
	return { space, house, object, faces: houseFaces(space, house, detail, style) };
}

/** Draws one built house as a model in its row's materials (MAT-3). */
function draw(
	{ object, faces }: ReturnType<typeof build>,
	setup: HouseSetup,
	placement?: Readonly<{ translation: readonly [number, number, number]; radians: number }>
) {
	return projectCladHouse(object, faces, houseMaterials[setup.style], setup.level, {
		budget: blockTriangleBudget,
		seed: setup.seed,
		level: 'near',
		...(placement ? { placement } : {})
	}).drawables;
}

/** One house with its figures. */
export function projectCourtHouse(setup: HouseSetup) {
	const built = build(setup);
	return { drawables: draw(built, setup), figures: houseFigures(built.space, built.house) };
}

/** Lays houses left to right, then rows front to back, each drawable id prefixed by its slot. */
function lay(rows: readonly (readonly HouseSetup[])[]): Drawable[] {
	let y = 0;
	return rows.flatMap((row, r) => {
		let x = 0;
		const built = row.map((setup) => build(setup));
		const depth = Math.max(
			...built.map(({ object }) => bounds(object).max[1] - bounds(object).min[1])
		);
		const drawables = built.flatMap((house, c) => {
			const { min, max } = bounds(house.object);
			const translation = [
				x - min[0],
				-y - max[1],
				/* Exact arithmetic: sheets translate only in plan. */ 0
			] as const;
			x += max[0] - min[0] + houseSheetGapM;
			return draw(house, row[c], {
				translation,
				radians: /* Exact arithmetic: all houses keep their street bearing. */ 0
			}).map((d) => ({
				...d,
				id: `${r}/${c}/${d.id}`
			}));
		});
		y += depth + houseSheetGapM;
		return drawables;
	});
}

/** The comparison sheets of the chapter, by name. */
export const sheets = {
	shapes: (setup: HouseSetup) =>
		lay([Object.keys(parcelShapes).map((shape) => ({ ...setup, shape: shape as ParcelShape }))]),
	levels: (setup: HouseSetup) =>
		lay([(['full', 'silhouette', 'pencil'] as const).map((level) => ({ ...setup, level }))]),
	inputs: (setup: HouseSetup) =>
		lay(
			defaults.comparisonHeightsM.map((height) =>
				defaults.comparisonComplexities.map((complexity) => ({ ...setup, height, complexity }))
			)
		),
	styles: (setup: HouseSetup) => lay([styleNames.map((style) => ({ ...setup, style }))]),
	'style-shapes': (setup: HouseSetup) =>
		lay(
			builtStyles.map((style) =>
				Object.keys(parcelShapes).map((shape) => ({ ...setup, style, shape: shape as ParcelShape }))
			)
		),
	'style-levels': (setup: HouseSetup) =>
		lay(
			builtStyles.map((style) =>
				(['full', 'silhouette', 'pencil'] as const).map((level) => ({ ...setup, style, level }))
			)
		),
	'style-inputs': (setup: HouseSetup) =>
		lay(
			builtStyles.map((style) =>
				defaults.styleComparisonHeightsM.flatMap((height) =>
					defaults.styleComparisonComplexities.map((complexity) => ({
						...setup,
						style,
						height,
						complexity
					}))
				)
			)
		)
} as const;

/** Sheet names. */
export type SheetName = keyof typeof sheets;
