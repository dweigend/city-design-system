import type { Random } from '../../core/random';
import type { DressLoadItem, HouseDressDefaults } from '../../domain/house-dress';
import type { runBodyPhase } from './body-phase';
import type { PlacedBody } from './body-state';
import type { BodyId, HouseAssetGeometry, HouseDocument, HouseDressGeometry } from './contract';
import type { OpeningDress } from './dress-openings';
import type { RoofDecision } from './dress-roofs';
import type { readBodyWalls } from './dress-walls';

export type BodyPhaseResult = ReturnType<typeof runBodyPhase>;
export type DressGeometry = {
	[Kind in keyof HouseDressGeometry]: HouseDressGeometry[Kind][number][];
};

export type DressedBody = {
	body: PlacedBody;
	walls: ReturnType<typeof readBodyWalls>;
	style: HouseDressDefaults;
	opening: OpeningDress;
	roof?: RoofDecision;
	openingFaces: Set<string>;
	roofAttachments: Map<string, (roof: RoofDecision) => boolean>;
	planter?: string;
};

export type DressState = {
	document: HouseDocument;
	random: Random;
	phase: BodyPhaseResult;
	bodies: Map<BodyId, DressedBody>;
	geometry: DressGeometry;
	loads: DressLoadItem[];
	assets: Map<string, { geometry: HouseAssetGeometry; topM: number }>;
	rejectedRoofAttachments: Set<string>;
	treePlanted: boolean;
};
