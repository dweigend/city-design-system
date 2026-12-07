import { readPortRef } from '../../domain/module-body';
import type { PhysicalBearing } from '../architecture-structure';
import type { BodyState, PlacedBody } from './body-state';
import { readSidePort } from './targets';

type PoseBearingInput = Readonly<{
	id: string;
	mode: 'tie' | 'moment';
	reach: number;
}>;

export type PoseBearing = PhysicalBearing & Pick<PoseBearingInput, 'mode'>;

export function readPoseBearing(
	placed: PlacedBody,
	host: PlacedBody,
	input: PoseBearingInput
): PoseBearing | undefined {
	const { id, mode, reach } = input;
	const hanging = mode === 'tie';
	const seat = readSidePort(placed, hanging ? 'top' : 'bottom');
	const bearing = readSidePort(host, hanging ? 'bottom' : 'top');
	if (!seat || !bearing) return;
	return {
		id,
		mode,
		seat: readPortRef(seat),
		bearing: readPortRef(bearing),
		contacts: [seat.frame.origin, bearing.frame.origin],
		...(!hanging && { leverArmM: reach, ratio: reach / host.dimensions[0] })
	};
}

/** Rebind authored pose bearings to final ports after subsequent poses and cuts. */
export function readFinalPoseBearings({ entries, physicalBearings }: BodyState): PhysicalBearing[] {
	return [...physicalBearings].flatMap(([body, { id, mode, leverArmM }]) => {
		const placed = entries.get(body)?.placed;
		if (!placed?.hostId || mode === 'compression') return [];
		const host = entries.get(placed.hostId)?.placed;
		if (!host) return [];
		const fitted = readPoseBearing(placed, host, { id, mode, reach: leverArmM ?? 0 });
		return fitted ? [fitted] : [];
	});
}
