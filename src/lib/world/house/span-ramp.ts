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
	readSpanAxis,
	readSpanThreshold,
	readSpanEnd,
	readSpanLoft,
	spanReach,
	spanStock,
	type PortPair
} from '../../domain/module-connection';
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

function readBasis(ports: PortPair, maxSpanM: number): SpanBasis | undefined {
	const axis = readSpanAxis(ports, maxSpanM);
	if (typeof axis === 'string') return;
	const { along, run } = axis;
	const contacts = [readSpanThreshold(ports[0]), readSpanThreshold(ports[1])] as const;
	if (Math.abs(contacts[1][2] - contacts[0][2]) > run * bodyDefaults.bodyRampMaxSlope) return;
	return { along, side: crossProduct(up, along), contacts };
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
		seats: basis.contacts.map((point) => sum(point, scaled(up, bottom))),
		clearance: readSpanLoft(...rings),
		faces: readSpanLoft(...deckRings)
	};
}
