import { readPortRef } from '../../domain/module-body';
import type { PhysicalBearing } from '../architecture-structure';
import { readPlacedBodies, type BodyState, type PlacedBody } from './body-state';
import { readCapContact } from './bearing-overlap';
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
	const contact =
		side === 'top' || side === 'bottom'
			? readCapContact(placed, seat, host, bearing)
			: bearing.frame.origin;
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

/** Binds the bearings to surviving ports after the final pose and cuts. */
export function readFinalBodyBearings({ entries, physicalBearings }: BodyState): PhysicalBearing[] {
	return readPlacedBodies(entries).flatMap((placed) => {
		const host = placed.hostId && entries.get(placed.hostId)?.placed;
		if (!host) return [];
		const authored = physicalBearings.get(placed.id);
		const bearing =
			authored && authored.mode !== 'compression'
				? readPoseBearing(placed, host, { id: authored.id, mode: authored.mode })
				: readMassBearing(placed, host);
		return bearing ? [bearing] : [];
	});
}
