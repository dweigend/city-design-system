import { bodyDefaults } from '../../../config/house';
import { displacement, dotProduct, readLoopAreaVector, type Vec3 } from '../../core/geometry';
import {
	buildPrismCut,
	type ModuleBody,
	type ModulePassport,
	type ModulePort
} from '../../domain/module-body';
import type { PlacedBody } from './body-state';
import type { CutOptions, Port, PortSide, SkipReason } from './contract';
import { readCutFace, readCutRim } from './cut-profile';
import { oppositeSide, readPortSide, readSideDirection } from './targets';

function readCutSide(options: CutOptions): PortSide {
	if (options.on?.includes('.')) return readPortSide(options.on as Port);
	if (options.side) return options.side;
	return options.type === 'court' || options.type === 'well' ? 'top' : 'south';
}

function isThroughCut({ type, depthM }: CutOptions, extent: number) {
	if (type === 'arch')
		return (
			depthM !== undefined && Math.abs(extent - depthM) <= bodyDefaults.bodyCollisionToleranceM
		);
	return type === 'well' || type === 'passage' || type === 'pierce';
}

function findSidePort(placed: PlacedBody, ports: readonly ModulePort[], side: PortSide) {
	const direction = readSideDirection(placed, side);
	return ports
		.filter((port) => dotProduct(port.frame.normal, direction) > 0)
		.toSorted(
			(first, second) =>
				dotProduct(second.frame.normal, direction) - dotProduct(first.frame.normal, direction)
		)[0];
}

function attachRoofBasinPassport(
	body: ModuleBody,
	placed: PlacedBody,
	rimM: readonly Vec3[],
	depthM: number,
	key: string
): ModuleBody {
	const inlet = findSidePort(placed, body.ports, 'west');
	const outlet = findSidePort(placed, body.ports, 'east');
	if (!inlet || !outlet || inlet.socket === outlet.socket) return body;
	const areaM2 = Math.abs(readLoopAreaVector(rimM)[2]) / /* Exact arithmetic: shoelace factor. */ 2;
	const capacity = areaM2 * depthM;
	const existing = body.passport?.infrastructure;
	const passport: ModulePassport = {
		...body.passport,
		infrastructure: {
			ports: [
				...(existing?.ports ?? []),
				{ id: 'runoff', socket: inlet.socket, service: 'water', direction: 'in' },
				{ id: 'drain', socket: outlet.socket, service: 'water', direction: 'out' }
			],
			storage: [
				...(existing?.storage ?? []),
				{ id: key, kind: 'basin', capacity, unit: 'm³', ports: ['runoff', 'drain'], depthM }
			]
		}
	};
	return { ...body, passport };
}

function cutBody(placed: PlacedBody, options: CutOptions, key: string) {
	const side = readCutSide(options);
	const entry = readCutFace(placed, side, options.story);
	if (!entry) throw new RangeError('No exterior face for cut');
	const exit = readCutFace(placed, oppositeSide[side], options.story);
	const rimM = readCutRim(placed, entry, side, options);
	const marginM = options.rimM ?? bodyDefaults.bodyCutRimM;
	const common = { face: entry.id, rimM, marginM };
	const extent = exit
		? Math.abs(dotProduct(displacement(entry.inset[0], exit.inset[0]), entry.normal))
		: Math.min(...placed.dimensions);
	if (isThroughCut(options, extent)) {
		if (!exit) throw new RangeError('Through cut needs an opposite exterior face');
		return buildPrismCut(placed.module, { ...common, mode: 'pierce', exit: exit.id }, key);
	}
	const depthM = options.depthM ?? extent * bodyDefaults.bodyCutDepthRatio;
	const cutResult = buildPrismCut(placed.module, { ...common, mode: 'sink', depthM }, key);
	if (options.type === 'sink' && side === 'top')
		return {
			...cutResult,
			body: attachRoofBasinPassport(cutResult.body, placed, rimM, depthM, key)
		};
	return cutResult;
}

export function applyCut(placed: PlacedBody, options: CutOptions, key: string) {
	const { story } = options;
	const noFit: SkipReason = 'no-fit';
	if (story !== undefined && (!Number.isSafeInteger(story) || story < 1 || story > placed.stories))
		return noFit;
	try {
		return cutBody(placed, options, key);
	} catch (error) {
		if (error instanceof RangeError) return noFit;
		throw error;
	}
}
