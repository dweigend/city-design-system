import { bodyDefaults } from '../../../config/house';
import {
	crossProduct,
	displacement,
	dotProduct,
	scaled,
	sum,
	type Vec3
} from '../../core/geometry';
import {
	hasSpanPortFit,
	readSpanEnd,
	readSpanLoft,
	spanReach,
	spanStock,
	type PortPair
} from '../../domain/module-connection';
import type { ModulePort } from '../../domain/module-body';
import { up } from './body-transform';
import type { SpanOptions } from './contract';

type SpanBasis = Readonly<{
	along: Vec3;
	side: Vec3;
	contacts: readonly [Vec3, Vec3];
}>;

function readSpanRings(
	ports: PortPair,
	basis: SpanBasis,
	widthM: number,
	bottomM: number,
	topM: number
) {
	const { along, side, contacts } = basis;
	const endRing = (index: 0 | 1) => {
		const point = (offset: number, height: number) =>
			readSpanEnd(
				sum(contacts[index], sum(scaled(side, offset), scaled(up, height))),
				along,
				ports[index]
			);
		const half = widthM / 2;
		return [point(-half, bottomM), point(half, bottomM), point(half, topM), point(-half, topM)];
	};
	return [
		endRing(/* Exact arithmetic: first endpoint index. */ 0),
		endRing(/* Exact arithmetic: second endpoint index. */ 1)
	] as const;
}

function portsFaceAtThresholds(first: ModulePort, second: ModulePort) {
	return (
		first.owner !== second.owner &&
		[first, second].every(
			({ role, frame }) =>
				role.facing === 'side' && Math.abs(frame.normal[2]) <= spanStock.toleranceM
		)
	);
}

function readBasis([first, second]: PortPair, maxSpanM: number): SpanBasis | undefined {
	if (!portsFaceAtThresholds(first, second)) return;
	const [east, north, rise] = displacement(first.frame.origin, second.frame.origin);
	const run = Math.hypot(east, north);
	if (maxSpanM < spanReach.min || maxSpanM > spanReach.max || run < spanReach.min || run > maxSpanM)
		return;
	if (Math.abs(rise) > run * bodyDefaults.bodyRampMaxSlope) return;
	const along: Vec3 = /* Exact arithmetic: span run lies in XY. */ [east / run, north / run, 0];
	if (dotProduct(first.frame.normal, along) <= 0 || dotProduct(second.frame.normal, along) >= 0)
		return;
	const landing = scaled(up, -spanStock.landingLiftM);
	return {
		along,
		side: crossProduct(up, along),
		contacts: [sum(first.frame.origin, landing), sum(second.frame.origin, landing)]
	};
}

export function fitHouseRamp(ports: PortPair, options: SpanOptions) {
	const basis = readBasis(ports, options.maxSpanM ?? spanReach.default);
	if (!basis) return;
	const width = options.widthM ?? spanStock.widthM;
	const bottom = -spanStock.deckThicknessM;
	const rings = readSpanRings(
		ports,
		basis,
		width,
		bottom,
		options.clearanceM ?? spanStock.headroomM
	);
	if (!hasSpanPortFit(ports[0], rings[0]) || !hasSpanPortFit(ports[1], rings[1])) return;
	if (
		rings[0].some(
			(point, index) =>
				dotProduct(displacement(point, rings[1][index]), basis.along) < spanReach.min
		)
	)
		return;
	const deckRings = readSpanRings(
		ports,
		basis,
		width,
		bottom,
		/* Exact arithmetic: deck surface is at the threshold. */ 0
	);
	return {
		contacts: basis.contacts,
		clearance: readSpanLoft(...rings),
		faces: readSpanLoft(...deckRings)
	};
}
