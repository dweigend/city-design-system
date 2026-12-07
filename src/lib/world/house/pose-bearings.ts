import { readFacing, readPortRef } from '../../domain/module-body';
import {
	readBearingRoofs,
	readCoincidentRoofContact,
	readFreeBodyFoundationFloor,
	type PhysicalBearing
} from '../architecture-structure';
import { readPlacedBodies, type BodyState, type PlacedBody } from './body-state';
import { readMassContact } from './bearing-overlap';
import { readBodyCentroid } from './body-centroid';
import { oppositeSide, readSidePort } from './targets';

type PoseBearingInput = Readonly<{
	id: string;
	mode: 'tie' | 'moment';
}>;

export type PoseBearing = PhysicalBearing & Pick<PoseBearingInput, 'mode'>;

export function readPoseBearing(
	placed: PlacedBody,
	host: PlacedBody,
	input: PoseBearingInput
): PoseBearing | undefined {
	const { id, mode } = input;
	const hanging = mode === 'tie';
	const seat = readSidePort(placed, hanging ? 'top' : 'bottom');
	const bearing = readSidePort(host, placed.attachedSide ?? (hanging ? 'bottom' : 'top'));
	if (!seat || !bearing) return;
	const center = readBodyCentroid(placed);
	const [east, north] = bearing.frame.origin;
	const leverArmM = Math.hypot(center[0] - east, center[1] - north);
	return {
		id,
		mode,
		seat: readPortRef(seat),
		bearing: readPortRef(bearing),
		contacts: [seat.frame.origin, bearing.frame.origin],
		loadPoint: center,
		...(!hanging && { leverArmM, ratio: leverArmM / host.dimensions[0] })
	};
}

function readMassBearing(placed: PlacedBody, host: PlacedBody): PhysicalBearing | undefined {
	const side = placed.attachedSide ?? 'top';
	const seat = readSidePort(placed, oppositeSide[side]);
	const bearing = readSidePort(host, side);
	if (!seat || !bearing) return;
	const center = readBodyCentroid(placed);
	const contact = readMassContact(placed, seat, host, bearing);
	if (!contact) return;
	return {
		id: `mass/${placed.id}`,
		mode: side === 'bottom' ? 'tie' : 'compression',
		seat: readPortRef(seat),
		bearing: readPortRef(bearing),
		contacts: [seat.frame.origin, contact],
		loadPoint: [
			center[0],
			center[1],
			side === 'bottom' ? center[2] : Math.max(center[2], contact[2])
		]
	};
}

function readRoofBearing(
	placed: PlacedBody,
	roofs: ReturnType<typeof readBearingRoofs>
): PhysicalBearing | undefined {
	const floors = placed.module.patches.filter(
		({ normal, physical }) => readFacing(normal) === 'floor' && !physical?.pocket
	);
	for (const floor of floors) {
		const contact = readCoincidentRoofContact(placed.module, floor, roofs);
		if (!contact) continue;
		const { body, patch, point } = contact;
		const [east, north, elevation] = readBodyCentroid(placed);
		return {
			id: `mass/${placed.id}`,
			mode: 'compression',
			seat: { module: placed.id, socket: floor.id },
			bearing: { module: body.id, socket: patch.id },
			faceContact: true,
			contacts: [floor.inset[0], point],
			loadPoint: [east, north, Math.max(elevation, point[2])]
		};
	}
}

function readHostedBearing(placed: PlacedBody, host: PlacedBody, authored?: PhysicalBearing) {
	if (authored && authored.mode !== 'compression')
		return readPoseBearing(placed, host, { id: authored.id, mode: authored.mode });
	const portBearing = readMassBearing(placed, host);
	if (portBearing || (placed.attachedSide ?? 'top') !== 'top') return portBearing;
	return readRoofBearing(placed, readBearingRoofs([host.module]));
}

/** Reclassifies each independent free body using its surviving floors at the final pose. */
export function resolveFreeBodySupports({ entries }: BodyState, datumZ: number) {
	for (const entry of entries.values()) {
		const placed = entry.placed;
		const physical = placed?.module.physical;
		if (!placed || !physical?.free || placed.hostId) continue;
		const free =
			readFreeBodyFoundationFloor(placed.module, datumZ) === undefined ? 'attached' : 'ground';
		if (free !== physical.free)
			entry.placed = { ...placed, module: { ...placed.module, physical: { ...physical, free } } };
	}
}

/** Binds the bearings to surviving ports or faces after the final pose and cuts. */
export function readFinalBodyBearings({ entries, physicalBearings }: BodyState): PhysicalBearing[] {
	const bodies = readPlacedBodies(entries);
	let roofs: ReturnType<typeof readBearingRoofs> | undefined;
	return bodies.flatMap((placed) => {
		if (placed.module.physical?.free !== 'attached') return [];
		const host = placed.hostId && entries.get(placed.hostId)?.placed;
		const bearing = host
			? readHostedBearing(placed, host, physicalBearings.get(placed.id))
			: readRoofBearing(placed, (roofs ??= readBearingRoofs(bodies.map(({ module }) => module))));
		return bearing ? [bearing] : [];
	});
}
