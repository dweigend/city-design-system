import type { Vec3 } from '$lib/core/geometry';
import type { LabScene } from '../../../lab/kit';
import type { Box3, Face } from './kit';

export const VARIANT_IDS = [
	'base',
	'storeys-minus1',
	'storeys-plus1',
	'width-0.8',
	'width-1.4',
	'extra-bay',
	'tall-entrance',
	'mirrored',
	'seed-2'
] as const;

export type VariantId = (typeof VARIANT_IDS)[number];

export type TaggedBody = {
	id: string;
	role: 'plinth' | 'main' | 'tower' | 'wing' | 'roof-box' | 'other';
	parentId?: string;
	relation?: 'rests-on' | 'inserted-in' | 'cantilever' | 'docked';
	cantilever?: boolean;
	/** Mass envelope before its local recesses are cut. */
	bounds: Box3;
	/** Occupied material after carving. */
	boxes?: readonly Box3[];
};

export type TaggedOpening = {
	id: string;
	hostId: string;
	face: Face;
	kind: 'window' | 'door' | 'porthole' | 'loggia';
	bounds: Box3;
	bayAxisCoord?: number;
	bayWidthM?: number;
	axisKind?: 'x' | 'y' | 'z';
	thresholdZ?: number;
	repetitionGroup?: string;
};

type ConnectorTarget = {
	kind: 'ground' | 'deck' | 'door' | 'landing';
	id?: string;
	z: number;
	xyBounds?: readonly [number, number, number, number];
};

export type TaggedConnector = {
	id: string;
	kind: 'stair' | 'bridge' | 'tube';
	start: Vec3;
	end: Vec3;
	startTarget: ConnectorTarget;
	endTarget: ConnectorTarget;
};

export type TaggedDatum = {
	id: string;
	kind: 'roof' | 'parapet' | 'landing' | 'threshold';
	z: number;
	bodyId?: string;
};

export type TaggedBuilding = {
	arm: string;
	house: string;
	variant: VariantId;
	storeyHeightM: number;
	levelElevationsM?: readonly number[];
	bodies: readonly TaggedBody[];
	openings: readonly TaggedOpening[];
	connectors: readonly TaggedConnector[];
	datums: readonly TaggedDatum[];
	sourceFile?: string;
	unsupportedReason?: string;
};

export type PilotArmResult = { scene: LabScene; geometry: TaggedBuilding };
export type PilotArmBuilder = (variant: VariantId) => PilotArmResult;
