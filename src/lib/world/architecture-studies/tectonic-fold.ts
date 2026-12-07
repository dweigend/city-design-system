import { defaults } from '../../../config/tectonic-studies';
import type { Vec2 } from '../../core/geometry';
import type { RibbonUse } from '../../domain/module-body';
import type { BodyExtensionNode } from '../architecture-graph';
import { half, version, ground as grade } from './tectonic-parts';

const bay = defaults.moduleM;
const ground = defaults.foldedWallM * half;

export function foldedPlate(
	id: string,
	pathM: readonly Vec2[],
	uses: readonly RibbonUse[],
	widthM: number,
	frame = 'world'
): Extract<BodyExtensionNode, { op: 'body-ribbon' }> {
	return {
		id,
		op: 'body-ribbon',
		params: {
			version,
			body: id,
			frame,
			pathM,
			uses,
			widthM,
			thicknessM: defaults.foldedWallM,
			bearing: 'ground'
		}
	};
}

export function floorToRoof(width: number) {
	return foldedPlate(
		'inhabited-ribbon',
		[
			[-bay, ground],
			[grade, ground],
			[bay * half, bay * half],
			[bay * half, bay],
			[bay, bay + width * half]
		],
		['floor', 'ramp', 'wall', 'roof'],
		width
	);
}

export function foldedEnvelope(width: number) {
	return foldedPlate(
		'continuous-envelope',
		[
			[-bay, ground],
			[-bay * half, ground],
			[-bay * half, bay],
			[grade, bay + width * half],
			[bay * half, bay],
			[bay * half, ground]
		],
		['floor', 'wall', 'roof', 'roof', 'wall'],
		width
	);
}

export function valleyPlate(width: number, frame: string) {
	return foldedPlate(
		'valley-plate',
		[
			[-bay, ground],
			[-bay * half, ground],
			[-bay * half, bay],
			[grade, bay * half],
			[bay * half, bay],
			[bay, bay * half]
		],
		['floor', 'wall', 'roof', 'roof', 'roof'],
		width,
		frame
	);
}

export function groundPortal(id: string) {
	return foldedPlate(
		id,
		[
			[-bay, ground],
			[-bay * half, ground],
			[-bay * half, bay],
			[bay * half, bay],
			[bay * half, ground],
			[bay, ground]
		],
		['floor', 'wall', 'roof', 'wall', 'floor'],
		defaults.foldedWallM,
		id
	);
}
