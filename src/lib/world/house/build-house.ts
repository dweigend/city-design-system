import { size } from '../../core/geometry';
import { houseDressStyles, readHouseScale } from '../../domain/house-dress';
import { readPhysicalVolume } from '../../domain/module-body';
import {
	readLoadedStructure,
	readStructuralChecks,
	readStructureBars
} from '../architecture-structure';
import { runBearPhase } from './bear-phase';
import { runBodyPhase } from './body-phase';
import { readBodySite } from './body-site';
import { readGrossFloorArea, readPlanUnionArea } from './body-plan';
import type {
	HouseBuild,
	HouseBuildContext,
	HouseDocument,
	HouseFigures,
	HouseGeometry,
	HouseResult
} from './contract';
import { validateHouse } from './documents';
import { runDressPhase } from './dress-phase';
import { createDressStream, createHouseStream, createTypologyStream } from './streams';
import { readStarterSection } from './site-placement';
import { houseTypologies } from './typologies';

function readGeometryTop(geometry: HouseGeometry, datumZ: number, assetTopM: number) {
	const { dress, bodies, frameBars, structureBars, shells, spans } = geometry;
	let top = Math.max(datumZ, assetTopM);
	for (const { bounds } of bodies) top = Math.max(top, bounds.max[2]);
	for (const { from, to } of [...frameBars, ...structureBars]) top = Math.max(top, from[2], to[2]);
	const surfaces = [
		...shells,
		...spans,
		...dress.roofs,
		...dress.rims,
		...dress.canopies,
		...dress.openings,
		...dress.plantings
	];
	for (const { faces } of surfaces)
		for (const face of faces) for (const [, , elevation] of face) top = Math.max(top, elevation);
	return Math.max(top, readFieldTop(dress.fields, datumZ));
}

function readFieldTop(fields: HouseGeometry['dress']['fields'], datumZ: number) {
	let top = datumZ;
	for (const { surface } of fields)
		for (const { positions } of surface.meshes.values())
			for (let elevation = 2; elevation < positions.length; elevation += 3)
				top = Math.max(top, positions[elevation]);
	return top;
}

function readFigures(
	{ bodies, site }: ReturnType<typeof runBodyPhase>,
	geometry: HouseGeometry,
	parts: HouseResult['parts'],
	totalLoadKN: number,
	assetTopM: number
): HouseFigures {
	// The readings retain missing targets. The figures count parts that reached fitting.
	const evaluated = parts.filter(
		(part) =>
			part.status === 'applied' ||
			part.bodies.some(
				(body) =>
					body.status === 'skipped' && (body.reason === 'no-fit' || body.reason === 'collision')
			) ||
			part.reason === 'no-fit' ||
			part.reason === 'collision'
	);
	const appliedPartCount = evaluated.filter(({ status }) => status === 'applied').length;
	const heightM = readGeometryTop(geometry, site.datumZ, assetTopM) - site.datumZ;
	return {
		bodyCount: bodies.length,
		partCount: evaluated.length,
		appliedPartCount,
		skippedPartCount: evaluated.length - appliedPartCount,
		footprintAreaM2: readPlanUnionArea(
			geometry.bodies.map(({ footprintM }) => footprintM),
			site
		),
		grossFloorAreaM2: readGrossFloorArea(bodies, site),
		heightM,
		stories: Math.ceil(
			(Math.max(site.datumZ, ...geometry.bodies.map(({ bounds }) => bounds.max[2])) - site.datumZ) /
				site.storyHeightM
		),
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

export function runHouseBodyPhase(
	house: HouseDocument,
	context: HouseBuildContext,
	random: ReturnType<typeof createHouseStream>
) {
	const site = readBodySite(house, context);
	const [siteWidth, siteDepth, siteHeight] = size(site.extent);
	const section = readStarterSection(
		site,
		Math.min(house.inputs.width, siteWidth),
		Math.min(house.inputs.width, siteDepth)
	);

	const largeFill =
		readHouseScale(site.areaM2) === 'large'
			? houseDressStyles[house.style].roles.base.large.fill[0]
			: undefined;
	const typology = houseTypologies[house.typology]({
		...house.inputs,
		...section,
		largeFill,
		stories: Math.ceil(Math.min(house.inputs.height, siteHeight) / site.storyHeightM),
		random: createTypologyStream(house, random)
	});
	return runBodyPhase(house, context, typology, random, site);
}

/** Builds detached world-meter geometry, ordered part readings and gravity checks from a validated
 * document and its resolved context. The inputs are unchanged. Invalid documents or bearings throw. */
export function buildHouse(document: HouseDocument, context: HouseBuildContext): HouseBuild {
	const house = validateHouse(document);
	const random = createHouseStream(house);
	const body = runHouseBodyPhase(house, context, random);
	const bear = runBearPhase(house, context, body);
	const dress = runDressPhase(house, context, body, createDressStream(house, random));
	const loaded = readLoadedStructure(bear.loadCase, bear.layout, bear.site, [
		...bear.deadLoads,
		...dress.deadLoads
	]);
	const checks = readStructuralChecks(loaded);
	const parts = [...bear.bodyParts, ...bear.parts, ...dress.parts];
	const geometry: HouseGeometry = {
		...body.geometry,
		shells: bear.shells,
		frameBars: bear.frameBars,
		structureBars: house.structure === 'frame' ? readStructureBars(loaded.graph) : [],
		dress: dress.geometry
	};
	return {
		geometry,
		figures: readFigures(body, geometry, parts, checks.forceBalance.appliedKN, dress.assetTopM),
		checks,
		parts
	};
}

/** Returns a detached copy of the figures, gravity checks and ordered part readings. */
export function readHouse({ figures, checks, parts }: HouseBuild): HouseResult {
	return structuredClone({ figures, checks, parts });
}
