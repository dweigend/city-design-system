import { bodyDefaults } from '../../../config/house';
import { displacement, dotProduct } from '../../core/geometry';
import { buildPrismCut } from '../../domain/module-body';
import type { PlacedBody } from './body-state';
import type { CutOptions, Port, PortSide, SkipReason } from './contract';
import { readCutFace, readCutRim } from './cut-profile';
import { oppositeSide, readPortSide } from './targets';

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
	return buildPrismCut(placed.module, { ...common, mode: 'sink', depthM }, key);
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
