import { defaults } from '../../../config/tectonic-studies';
import type { Vec2, Vec3 } from '../../core/geometry';
import {
	body,
	east,
	half,
	hollow,
	north,
	openingRim,
	round,
	side,
	south,
	west
} from './tectonic-parts';

type Host = ReturnType<typeof body>;

export const westRank = Array.from(
	{ length: defaults.pilotPortholeCount },
	(_, i) => `west-porthole/${i}`
);
export const frontRank = Array.from(
	{ length: defaults.pilotPortholeCount },
	(_, i) => `front-porthole/${i}`
);
export const portalRibs = Array.from(
	{ length: defaults.pilotPortalCount },
	(_, i) => `canopy-rib/${i}`
);

const pitchM = defaults.pilotPortholePitchM;
const diameterM = defaults.pilotPortholeM;
const rankHeight = (i: number) => defaults.pilotPortholeStartM + i * pitchM;

function panelCut(id: string, host: Host, direction: number, ring: readonly Vec2[]) {
	const {
		originM: [x, y],
		sizeM: [width, depth]
	} = host.params;
	const rimM = ring.map(([u, z]): Vec3 => {
		if (direction === east) return [x + width, u, z];
		if (direction === west) return [x, u, z];
		return [u, direction === north ? y + depth : y, z];
	});
	return hollow(id, {
		body: host.id,
		kind: 'recess',
		cut: {
			face: side(direction),
			mode: 'sink',
			rimM,
			depthM: defaults.recessM,
			marginM: defaults.edgeMarginM
		}
	});
}

function rank(ids: readonly string[], host: Host, direction: number, center: number) {
	return ids.map((id, i) => {
		const ring = round.map(([u, v]): Vec2 => [
			center + (u - half) * diameterM,
			rankHeight(i) + (v - half) * diameterM
		]);
		return panelCut(id, host, direction, ring);
	});
}

export function towerCuts(tower: Host) {
	const {
		originM: [x, y],
		sizeM: [width, depth]
	} = tower.params;
	const centerY = y + depth * half;
	const sill = rankHeight(westRank.length - 1) + diameterM * half;
	const slot = openingRim(
		[centerY, sill + defaults.portalM * half],
		defaults.pilotSlotM,
		defaults.portalM,
		false
	);
	return [
		...rank(westRank, tower, west, centerY),
		...rank(frontRank, tower, south, x + width * half),
		panelCut('tower-slot', tower, east, slot)
	];
}

export function hallSlit(hall: Host) {
	const {
		originM: [x, , z],
		sizeM: [width, , height]
	} = hall.params;
	return panelCut(
		'hall-slit',
		hall,
		north,
		openingRim(
			[x + width * half, z + height * half],
			width - defaults.pilotJambM - defaults.pilotJambM,
			defaults.pilotSlotM,
			false
		)
	);
}
