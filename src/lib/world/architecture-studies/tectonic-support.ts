import { defaults } from '../../../config/tectonic-studies';
import type { Vec2, Vec3 } from '../../core/geometry';
import type { BodyExtensionNode } from '../architecture-graph';
import {
	body,
	frontOpening,
	capsule,
	east,
	half,
	port,
	round,
	side,
	version,
	west,
	ground,
	xDirection
} from './tectonic-parts';

const bay = defaults.moduleM;
const gap = defaults.groupSpacingM;
const frameStock = defaults.portalM;
const attached = { bearing: 'attached' } as const;

function projectingArm(
	core: string,
	wing: string,
	width: number,
	elevationM: number,
	depth = bay * half
): readonly BodyExtensionNode[] {
	return [
		body(wing, [ground, -(bay + depth) * half, elevationM], [width, depth, frameStock], attached),
		{
			id: `${wing}/moment-seat`,
			op: 'body-cantilever',
			params: {
				version,
				seat: port(wing, side(west)),
				bearing: port(core, side(east)),
				axis: xDirection,
				maxRatio: defaults.projectionLimit
			}
		}
	];
}

export function projected(core: string, wing: string, width: number) {
	return [
		body(core, [-bay, -bay, ground], [bay, bay, bay]),
		...projectingArm(core, wing, width, bay * half)
	];
}

function suspended(
	wing: string,
	hanging: string,
	width: number,
	elevationM: number,
	profile?: readonly Vec2[]
): BodyExtensionNode[] {
	const stock = frameStock * half;
	return [
		body(
			hanging,
			[(width - stock) * half, -(bay + stock) * half, elevationM - stock * pairDrop],
			[stock, stock, stock],
			{ ...attached, ...(profile && { profile }) }
		),
		{
			id: 'roof-tie',
			op: 'body-suspend',
			params: { version, seat: port(hanging, 'top'), bearing: port(wing, 'base') }
		}
	];
}

const pairDrop = /* Exact arithmetic: one stock depth plus one stock depth of clear hang. */ 2;

export function drumAndHead(width: number) {
	const pier = 'primary-pier';
	return [
		body(pier, [-bay, -bay, ground], [bay, bay, bay + frameStock]),
		...projectingArm(pier, 't-head', width, bay - frameStock, bay),
		body('offset-drum', [-gap, -bay, ground], [bay, bay, width + frameStock], { profile: round })
	];
}

export function orthogonalStack(width: number) {
	const step = -gap - defaults.edgeMarginM;
	return [
		...projected('orthogonal-pier', 'projecting-block', width),
		body('low-step', [step + bay * half, -bay, ground], [bay * half, bay, bay * half]),
		body('upper-step', [step, -bay, ground], [bay * half, bay, bay])
	];
}

export function gantryDecks(width: number) {
	const pier = 'gantry-pier';
	const upper = bay + frameStock;
	return [
		body(pier, [-bay, -bay, ground], [bay, bay, upper + frameStock]),
		...projectingArm(pier, 'observation-deck', width, upper),
		...projectingArm(pier, 'lower-deck', width, frameStock),
		...suspended('observation-deck', 'observation-pod', width, upper, round)
	];
}

export function hangingFrame(width: number) {
	const pier = body('frame-pier', [-bay, -bay, ground], [bay, bay, bay + frameStock]);
	return [
		pier,
		frontOpening('frame-portal', pier, 'passage'),
		...projectingArm(pier.id, 'frame-head', width, bay),
		...suspended('frame-head', 'hanging-room', width, bay)
	];
}

export function supportedCabin(
	id: string,
	x: number,
	width: number,
	profile?: readonly Vec2[],
	y = -bay
) {
	const pier = `${id}-pier`;
	const plinth: Vec3 = [x, y, ground];
	const cabin: Vec3 = [x + (bay - width) * half, y, bay];
	return [
		body(pier, plinth, [bay, bay, frameStock], profile && { profile }),
		body(id, cabin, [width, bay, frameStock], { ...attached, ...(profile && { profile }) }),
		{
			id: `${id}-column`,
			op: 'body-support',
			params: { version, seat: port(id, 'base'), bearing: port(pier, 'top') }
		}
	] as const satisfies readonly BodyExtensionNode[];
}

export function podGroup(width: number, kind: 'drums' | 'capsules' | 'shaft') {
	const names = {
		drums: ['drum-west', 'drum-east'],
		capsules: ['replaceable-unit-west', 'replaceable-unit-east'],
		shaft: ['observatory-west', 'observatory-east']
	}[kind];
	const profile = kind === 'capsules' ? capsule : round;
	return [
		...supportedCabin(names[0], -gap, width, profile),
		...supportedCabin(names[1], gap - bay, bay, profile, kind === 'drums' ? -bay * half : -bay)
	];
}
