import type { Random } from '../../core/random';
import type { DressOptions, PartReading, Port, SkipReason } from './contract';
import { readCourtTree, readDressAsset, readFields } from './dress-attachments';
import { readBodyOpenings } from './dress-openings';
import type { DressedBody, DressState } from './dress-state';
import { buildPlantedCap, readRoofDecision, readRoofShape } from './dress-roofs';
import { readPartFit, readPipelinePart, type OrderedPart } from './pipeline-order';
import { createPartStream } from './streams';
import {
	isResolvedTarget,
	readAnyStatus,
	readBodyStatus,
	readPortSide,
	resolveAnyTargets
} from './targets';

function fitRoof(target: DressedBody, options: DressOptions, key: string): SkipReason | undefined {
	const shape = options.shape === undefined ? target.roof?.shape : readRoofShape(options.shape);
	if (!shape || !target.roof) return 'no-fit';
	const { body, roof, style, opening } = target;
	target.roof = readRoofDecision(body, roof, style, shape, opening.storyHeightM, key);
}

export function addTree(state: DressState, target: DressedBody, key: string): boolean {
	if (state.treePlanted) return false;
	const trees = readCourtTree(state.phase.site, state.phase.bodies, target.body, key);
	state.geometry.plantings.push(...trees);
	state.treePlanted = trees.length > 0;
	return state.treePlanted;
}

function applyPlanting(state: DressState, target: DressedBody, key: string) {
	if (target.roof?.shape === 'dome') {
		if (target.planted) return false;
		state.geometry.plantings.push(buildPlantedCap(target.roof, `${key}/${target.body.id}`));
		target.planted = true;
		return true;
	}
	return addTree(state, target, key);
}

function applyField(state: DressState, target: DressedBody, options: DressOptions, key: string) {
	const { body } = target;
	const geometry = state.phase.geometry.bodies.find(({ id }) => id === body.id);
	if (!geometry) return false;
	const fields = readFields(target, geometry, options, key);
	state.geometry.fields.push(...fields);
	for (const field of fields) {
		if (options.forceKN === undefined) continue;
		state.loads.push({
			id: field.id,
			host: body.id,
			load: { kind: 'point', forceKN: options.forceKN / fields.length }
		});
	}
	return fields.length > 0;
}

function applyAsset(
	state: DressState,
	target: DressedBody,
	assetId: string | undefined,
	key: string,
	random: Random
) {
	const { roof } = target;
	if (roof?.shape !== 'flat' || !assetId) return false;
	const asset = readDressAsset(roof, assetId, key, random);
	if (!asset) return false;
	state.geometry.assets.push(asset.geometry);
	state.assetTopM = Math.max(state.assetTopM, asset.topM);
	return true;
}

function applyDress(
	state: DressState,
	target: DressedBody,
	options: DressOptions,
	key: string,
	random: Random
): boolean {
	const { body, walls, style, opening } = target;
	switch (options.type) {
		case 'opening': {
			const surfaces = readBodyOpenings(body, walls, style.opening, {
				...opening,
				random,
				part: options,
				partKey: key
			});
			state.geometry.openings.push(...surfaces);
			target.explicitOpenings ||= surfaces.length > 0;
			return surfaces.length > 0;
		}
		case 'field':
			return applyField(state, target, options, key);
		case 'planting':
			return applyPlanting(state, target, key);
		case 'asset':
			return applyAsset(state, target, options.asset, key, random);
		case 'roof':
			throw new TypeError('Roofs must be resolved before other dress parts');
	}
}

export function readDressPart({ source, key }: OrderedPart, state: DressState): PartReading {
	if (source.kind !== 'dress') throw new TypeError('Expected a dress part');
	const targets = resolveAnyTargets(state.phase.entries, source.options.on);
	const part = readPipelinePart(source, { draw: targets.some(isResolvedTarget) });
	if (part.kind !== 'dress') throw new TypeError('Expected resolved dress options');
	const { options } = part;
	const fit = readPartFit(part);
	const side =
		options.side ?? (options.on?.includes('.') ? readPortSide(options.on as Port) : undefined);
	const resolved = { ...options, side };
	const random =
		'id' in part
			? createPartStream(state.document, part.id)
			: state.bodies.values().next().value?.opening.random;
	const bodies = targets.map((target) => {
		if (!isResolvedTarget(target)) return readBodyStatus(target.body, target.reason);
		if (fit) return readBodyStatus(target.body, fit);
		const dressed = state.bodies.get(target.body);
		if (!dressed || !random) return readBodyStatus(target.body, 'no-fit');
		if (options.type === 'roof')
			return readBodyStatus(target.body, fitRoof(dressed, resolved, key));
		if (!applyDress(state, dressed, resolved, key, random))
			return readBodyStatus(target.body, 'no-fit');
		if ((options.type === 'asset' || options.type === 'planting') && options.forceKN !== undefined)
			state.loads.push({
				id: `${key}/${target.body}`,
				host: target.body,
				load: { kind: 'point', forceKN: options.forceKN }
			});
		return readBodyStatus(target.body);
	});
	return { part, ...readAnyStatus(bodies) };
}
