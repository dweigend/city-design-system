import type { Random } from '../../core/random';
import { houseDressStyles, readHouseScale } from '../../domain/house-dress';
import type { BodyId, HouseBuildContext, HouseDocument } from './contract';
import { readHouseDeadLoads } from './dress-loads';
import { addCanopy, readBodyOpenings } from './dress-openings';
import { buildBodyRoof, buildPlantedCap, readExposedRoof, readRoofDecision } from './dress-roofs';
import { readAdjoiningWalls, readBodyWalls } from './dress-walls';
import { addTree, readDressPart } from './dress-parts';
import type { BodyPhaseResult, DressedBody, DressGeometry, DressState } from './dress-state';

function readDefaultRoof(
	body: DressedBody['body'],
	bodies: BodyPhaseResult['bodies'],
	style: DressedBody['style'],
	opening: DressedBody['opening']
) {
	const exposed = readExposedRoof(body, bodies);
	if (!exposed) return;
	const address =
		opening.scale === 'calm'
			? opening.calmAddress
			: `${body.id}/${encodeURIComponent(exposed.face)}/1`;
	const shapes = opening.scale === 'large' ? style.large.roof : style.roof.shapes;
	const shape =
		shapes.length === 1 ? shapes[0] : opening.random.derive(`${address}/roof`).sample(shapes)[0];
	return readRoofDecision(body, exposed, style, shape, opening.storyHeightM, 'roof');
}

function readDressedBodies(
	document: HouseDocument,
	context: HouseBuildContext,
	phase: BodyPhaseResult,
	random: Random
) {
	const { areaM2, datumZ, storyHeightM } = phase.site;
	const scale = readHouseScale(areaM2);
	const walls = phase.bodies.map(readBodyWalls);
	const bodies = new Map<BodyId, DressedBody>();
	const firstBody = phase.bodies[0];
	const firstWall = encodeURIComponent(walls[0]?.[0]?.face.id ?? 'wall');
	const calmAddress = `${firstBody?.id ?? 'base-1'}/${firstWall}/1`;
	for (const [index, body] of phase.bodies.entries()) {
		const style = houseDressStyles[document.style].roles[body.role];
		const neighbors = readAdjoiningWalls(
			context,
			phase.bodies.filter((sibling) => sibling !== body)
		);
		const opening = { scale, calmAddress, datumZ, storyHeightM, neighbors, random };
		bodies.set(body.id, {
			body,
			walls: walls[index],
			style,
			opening,
			openingFaces: new Set(),
			roofAttachments: new Map(),
			roof: readDefaultRoof(body, phase.bodies, style, opening)
		});
	}
	return bodies;
}

function addStyleDress(target: DressedBody, state: DressState) {
	const { body, roof, style, opening, walls } = target;
	const { geometry, loads } = state;
	const defaultWalls = walls.filter(({ face }) => !target.openingFaces.has(face.id));
	for (const { surfaces } of readBodyOpenings(body, defaultWalls, style.opening, opening))
		geometry.openings.push(...surfaces);
	addCanopy(target.body, target.walls, target.style, target.opening, geometry.canopies);
	if (roof) {
		const result = buildBodyRoof(roof, style);
		geometry.roofs.push(...result.roofs);
		geometry.rims.push(...result.rims);
		loads.push(...result.loads);
		if (style.parts.planters && roof.shape === 'dome' && !target.planter)
			geometry.plantings.push(buildPlantedCap(roof, `planter/${body.id}`));
	}
	if (style.parts.treeShareRatio > 0 && !state.treePlanted) {
		const pick = opening.random.derive(`${body.id}/ground/1/tree`).number();
		if (pick < style.parts.treeShareRatio) addTree(state, target, `tree/${body.id}`);
	}
}

export function runDressPhase(
	document: HouseDocument,
	context: HouseBuildContext,
	phase: BodyPhaseResult,
	random: Random
) {
	const geometry: DressGeometry = {
		roofs: [],
		rims: [],
		openings: [],
		canopies: [],
		fields: [],
		plantings: [],
		assets: []
	};
	const state: DressState = {
		document,
		random,
		phase,
		geometry,
		bodies: readDressedBodies(document, context, phase, random),
		loads: [],
		assets: new Map(),
		rejectedRoofAttachments: new Set(),
		treePlanted: false
	};
	const entries = phase.remainingParts.filter(({ source }) => source.kind === 'dress');
	const readParts = entries.map((entry) => readDressPart(entry, state));
	const survived = ({ id }: { id: string }) => !state.rejectedRoofAttachments.has(id);
	let assetTopM = phase.site.datumZ;
	for (const asset of state.assets.values()) {
		geometry.assets.push(asset.geometry);
		assetTopM = Math.max(assetTopM, asset.topM);
	}
	for (const body of state.bodies.values()) addStyleDress(body, state);
	return {
		geometry: { ...geometry, plantings: geometry.plantings.filter(survived) },
		parts: readParts.map((readPart) => readPart()),
		assetTopM,
		deadLoads: readHouseDeadLoads(state.loads.filter(survived))
	};
}
