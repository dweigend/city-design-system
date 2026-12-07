import { areaPathsD, FillRule, unionD } from 'clipper2-ts';
import { measurePolygon, size } from '../../core/geometry';
import { spanStock } from '../../domain/module-connection';
import { readPhysicalVolume } from '../../domain/module-body';
import { readLoadedStructure, readStructuralChecks } from '../architecture-structure';
import { runBearPhase } from './bear-phase';
import { runBodyPhase } from './body-phase';
import { readBodySite } from './body-site';
import type {
	HouseBuild,
	HouseBuildContext,
	HouseDocument,
	HouseFigures,
	HouseResult
} from './contract';
import { validateHouse } from './documents';
import { runDressPhase } from './dress-phase';
import { createDressStream, createHouseStream, createTypologyStream } from './streams';
import { readStarterSection } from './site-placement';
import { houseTypologies } from './typologies';

function readFootprintArea(bodies: HouseBuild['geometry']['bodies']) {
	const outlines = bodies.map(({ footprintM }) =>
		footprintM.map(([east, north]) => ({ x: east, y: north }))
	);
	const decimals = Math.round(-Math.log10(spanStock.toleranceM));
	return areaPathsD(unionD(outlines, [], FillRule.NonZero, decimals));
}

function readFigures(
	{ geometry, bodies, site }: ReturnType<typeof runBodyPhase>,
	parts: HouseResult['parts'],
	totalLoadKN: number
): HouseFigures {
	const appliedPartCount = parts.filter(({ status }) => status === 'applied').length;
	const tops = geometry.bodies.map(({ bounds }) => bounds.max[2]);
	const heightM = Math.max(site.datumZ, ...tops) - site.datumZ;
	return {
		bodyCount: bodies.length,
		partCount: parts.length,
		appliedPartCount,
		skippedPartCount: parts.length - appliedPartCount,
		footprintAreaM2: readFootprintArea(geometry.bodies),
		grossFloorAreaM2: geometry.bodies.reduce(
			(area, body) => area + measurePolygon(body.footprintM).area * body.stories,
			0
		),
		heightM,
		stories: Math.ceil(heightM / site.storyHeightM),
		volumeM3: bodies.reduce(
			(volume, { module }) =>
				volume +
				(module.physical?.pieces ?? []).reduce(
					(subtotal, solid) => subtotal + readPhysicalVolume(solid),
					0
				),
			0
		),
		totalLoadKN
	};
}

/** Builds detached world-meter geometry, ordered part readings and gravity checks from a validated
 * document and its resolved context. The inputs are unchanged. Invalid documents or bearings throw. */
export function buildHouse(document: HouseDocument, context: HouseBuildContext): HouseBuild {
	const house = validateHouse(document);
	const random = createHouseStream(house);
	const site = readBodySite(house, context);
	const [siteWidth, siteDepth, siteHeight] = size(site.extent);
	const section = readStarterSection(
		site,
		Math.min(house.inputs.width, siteWidth),
		Math.min(house.inputs.width, siteDepth)
	);
	const typology = houseTypologies[house.typology]({
		...house.inputs,
		...section,
		stories: Math.ceil(Math.min(house.inputs.height, siteHeight) / site.storyHeightM),
		random: createTypologyStream(house, random)
	});
	const body = runBodyPhase(house, context, typology, random);
	const bear = runBearPhase(house, context, body);
	const dress = runDressPhase(house, context, body, createDressStream(house, random));
	const loaded = readLoadedStructure(bear.loadCase, bear.layout, bear.site, dress.deadLoads);
	const checks = readStructuralChecks(loaded);
	const parts = [...body.parts, ...bear.parts, ...dress.parts];
	return {
		geometry: { ...body.geometry, frameBars: bear.frameBars, dress: dress.geometry },
		figures: readFigures(body, parts, checks.forceBalance.appliedKN),
		checks,
		parts
	};
}

/** Returns a detached copy of the figures, gravity checks and ordered part readings. */
export function readHouse({ figures, checks, parts }: HouseBuild): HouseResult {
	return structuredClone({ figures, checks, parts });
}
