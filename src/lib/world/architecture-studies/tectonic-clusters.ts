import { defaults } from '../../../config/tectonic-studies';
import type { Vec2, Vec3 } from '../../core/geometry';
import type { BodyExtensionNode } from '../architecture-graph';
import {
	body,
	frontOpening,
	half,
	hollow,
	quadrant,
	round,
	version,
	origin,
	ground
} from './tectonic-parts';
import { groundPortal, valleyPlate } from './tectonic-fold';
import { projected, supportedCabin } from './tectonic-support';
import { hallSlit, portalRibs, towerCuts } from './tectonic-pilot-openings';

const bay = defaults.moduleM;
const gap = defaults.groupSpacingM;

export function polarCluster(width: number, tower: boolean) {
	const members = [
		{ frame: 'offset-west', pivotM: [-gap, -bay, ground] as Vec3 },
		{ frame: 'offset-east', pivotM: [gap * half, -bay, ground] as Vec3 }
	];
	const radiusM = width * half;
	return [
		{
			id: 'cluster-frames',
			op: 'body-polar',
			params: {
				version,
				parent: 'world',
				radiusM,
				startRad: ground,
				stepRad: quadrant,
				twistRad: defaults.polarTwistRad,
				members
			}
		},
		...members.map(({ frame, pivotM }, i) =>
			body(frame, pivotM, [width, bay, tower ? gap : bay * (i + 1)], {
				frame,
				...(tower && { profile: round })
			})
		),
		body('ground-plinth', [-bay, -gap, ground], [bay, bay, defaults.portalM])
	] satisfies BodyExtensionNode[];
}

export function carvedMonolith(width: number, kind: 'arch' | 'court' | 'shaft' | 'recess') {
	const height = kind === 'shaft' ? gap : bay;
	const solid = body('carved-monolith', [-bay, -bay, ground], [width + bay, bay + bay, height]);
	if (kind === 'arch' || kind === 'recess') {
		return [solid, frontOpening('calibrated-front', solid, kind)];
	}
	const margin = defaults.edgeMarginM;
	const radius = defaults.portalM * half;
	const x = -bay + (width + bay) * half;
	const ring: readonly Vec2[] = [
		[x - radius, -radius],
		[x + radius, -radius],
		[x + radius, radius],
		[x - radius, radius]
	];
	const face = 'top';
	const rimM = ring.map(([x, y]): Vec3 => [x, y, height]);
	const cut =
		kind === 'shaft'
			? { face, mode: 'pierce' as const, exit: 'base', rimM, marginM: margin }
			: { face, mode: 'sink' as const, depthM: height - margin, rimM, marginM: margin };
	return [solid, hollow('addressed-void', { body: solid.id, kind, cut })];
}

export function hallAndTower(width: number) {
	const tower = body('corner-tower', [-gap, -bay, ground], [bay, bay, gap]);
	const hall = body('studio-hall', [-gap, bay, ground], [width, bay, bay]);
	return [
		tower,
		hall,
		frontOpening('studio-glazing-bay', hall, 'recess'),
		hallSlit(hall),
		...towerCuts(tower),
		valleyPlate(width, 'workshop-roof-frame'),
		...supportedCabin('roof-tank', gap, width, round),
		...projected('pavilion-bearing', 'projecting-pavilion', width),
		...portalRibs.map(groundPortal)
	];
}

export function plugInTower(width: number) {
	const tower = projected('bearing-spine', 'replaceable-cabin', width);
	return [
		...tower,
		...supportedCabin('service-pod', gap * half, width),
		body('ground-service-bay', [-gap, -bay, ground], [bay, bay, bay])
	];
}

const localFrame = (frame: string, offsetM: Vec3) => ({
	frame,
	parent: 'world',
	pivotM: origin,
	offsetM,
	yawRad: ground
});

export function hallRoofFrames() {
	return [
		localFrame('workshop-roof-frame', [ground, gap, ground]),
		...portalRibs.map((id, i) =>
			localFrame(id, [gap + bay, -gap - bay - bay * half + i * bay * half, ground])
		)
	];
}
