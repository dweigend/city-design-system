import type { BodyBearingParameters } from './physical-parameters';
import type { PhysicalBearing } from '../architecture-structure';
import { physicalDefaults } from '../../../config/architecture-growth';
import { displacement, dotProduct, scaled, sum, type Vec3 } from '../../core/geometry';
import { readPortPoint } from '../../core/object';
import { encodeKey } from '../../core/ref';
import {
	buildBearingSolid,
	hasBearingMaterial,
	measureBodyOverhang,
	readPortKey,
	readPortIndex,
	type ModuleBody
} from '../../domain/module-body';
import { bodyKeys } from './body-access';
import { hasSpanPortFit, spanStock } from '../../domain/module-connection';
import { readAttachedMaterials, readBodyMaterials } from './body-materials';
import type { BodyOperation } from './body-access';
import type { AuthoredPhysicalBearing, BodyState } from './body-state';
import {
	applyPhysicalChange,
	bodyModelVersion,
	physicalInvalid,
	physicalPorts,
	type Versioned
} from './physical-body-ops';
import { readSolidOverlap } from './solid-clearance';

const tolerance = spanStock.toleranceM;
const vertical = /* Exact arithmetic: Z axis index. */ 2;
const half = /* Exact arithmetic: midpoint and square half-width factor. */ 0.5;
const section = spanStock.supportWidthM;
const corners = /* Exact arithmetic: unit square corners around the contact. */ [
	[-half, -half],
	[half, -half],
	[half, half],
	[-half, half]
] as const;

function resolveCantilever(body: ModuleBody, host: ModuleBody, limit: number, contact: Vec3) {
	const points = ({ patches }: ModuleBody) => patches.flatMap(({ inset }) => inset);
	const moment = measureBodyOverhang(points(body), points(host), contact);
	if (!moment || !(moment.ratio > 0) || !Number.isFinite(limit) || moment.leverArmM <= tolerance)
		throw new RangeError('Cantilever exceeds its bearing ratio or has no projecting lever');
	if (moment.ratio > limit)
		throw new RangeError(
			`Cantilever bearing ratio ${moment.ratio} exceeds authored limit ${limit}`
		);
	return moment;
}

function readBearingPorts(state: BodyState, params: BodyBearingParameters) {
	const { seat, bearing } = params;
	if (!seat || !bearing || seat.module === bearing.module)
		throw new RangeError('Bearing needs ports on two distinct bodies');
	const body = state.bodies.find(({ id }) => id === seat.module);
	const host = state.bodies.find(({ id }) => id === bearing.module);
	const index = readPortIndex(state.bodies);
	const a = index.get(readPortKey(seat));
	const b = index.get(readPortKey(bearing));
	if (body?.physical?.free !== 'attached' || !host || !a || !b)
		throw new RangeError('Bearing requires an attached free body and two surviving apertures');
	return { body, host, a, b };
}

function validateBearingDirection(mode: PhysicalBearing['mode'], z: number, distance: number) {
	if (mode !== 'moment' && Math.abs(z - (mode === 'tie' ? 1 : -1)) > tolerance)
		throw new RangeError('Hanger requires a roof seat and strut requires a floor seat');
	if (mode !== 'moment' && distance <= tolerance)
		throw new RangeError('Bearing member requires a positive gap');
}

function contactPair(
	{ a, b, body, host }: ReturnType<typeof readBearingPorts>,
	mode: PhysicalBearing['mode']
) {
	const normal = a.frame.normal;
	const start = a.frame.origin;
	const distance = dotProduct(normal, displacement(start, b.frame.origin));
	const facing = dotProduct(normal, b.frame.normal);
	if (distance < -tolerance || facing > -1 + tolerance)
		throw new RangeError('Bearing apertures must face one another');
	validateBearingDirection(mode, normal[vertical], distance);
	const end = sum(start, scaled(normal, distance));
	const from = corners.map(([u, v]) => readPortPoint(a.frame, [u * section, v * section]));
	const to = from.map((point) => sum(point, scaled(normal, distance)));
	if (!hasSpanPortFit(a, from) || !hasSpanPortFit(b, to))
		throw new RangeError('Bearing stock does not fit both apertures');
	if (!hasBearingMaterial(body, a, from, tolerance) || !hasBearingMaterial(host, b, to, tolerance))
		throw new RangeError('Bearing footprint needs surviving solid material at both contacts');
	return { start, end, from, to, distance };
}

export function addPhysicalBearing(
	state: BodyState,
	params: BodyBearingParameters,
	mode: PhysicalBearing['mode'],
	author: string
): BodyState {
	const ports = readBearingPorts(state, params);
	if (state.physicalBearings?.some(({ seat }) => seat.module === params.seat.module))
		throw new RangeError('Body already has an explicit bearing');
	const { start, end, from, to, distance } = contactPair(ports, mode);
	const id = encodeKey([author, 'bearing', ports.body.id, ports.host.id]);
	const maxRatio = params.maxRatio ?? physicalDefaults.cantileverLimit;
	const moment =
		mode === 'moment'
			? { maxRatio, ...resolveCantilever(ports.body, ports.host, maxRatio, end) }
			: {};
	const material = distance > tolerance ? buildBearingSolid(id, from, to) : undefined;
	const blockers = [...readBodyMaterials(state), ...readAttachedMaterials(state)];
	if (material && blockers.some(({ facesM }) => readSolidOverlap(material.facesM, facesM)))
		throw new RangeError('Bearing crosses existing material');
	const bearing: AuthoredPhysicalBearing = {
		id,
		mode,
		seat: params.seat,
		bearing: params.bearing,
		contacts: [start, end],
		footprints: [from, to],
		...moment,
		...(material && { material })
	};
	return { ...state, physicalBearings: [...(state.physicalBearings ?? []), bearing] };
}

function bearingOp<Id extends string>(
	id: Id,
	mode: PhysicalBearing['mode']
): BodyOperation<BodyState, BodyState, Versioned<BodyBearingParameters>> & { readonly id: Id } {
	return {
		id,
		version: '1',
		...physicalPorts,
		bodyAccess: (params) => {
			const socket = (params as Partial<BodyBearingParameters> | undefined)?.seat;
			return { reads: 'all', writes: bodyKeys(socket?.module) };
		},
		run: () => physicalInvalid('Bearing requires its author node address'),
		runWithContext(state, params, { runKey }) {
			if (params?.version !== bodyModelVersion)
				return physicalInvalid('Expected body bearing parameters');
			return applyPhysicalChange(() => addPhysicalBearing(state, params, mode, runKey.nodeId));
		}
	};
}

export const bodyCantileverOp = bearingOp('body-cantilever', 'moment');
export const bodySuspendOp = bearingOp('body-suspend', 'tie');

function revalidateBearing(
	state: BodyState,
	item: AuthoredPhysicalBearing
): AuthoredPhysicalBearing {
	const { a, b, body, host } = readBearingPorts(state, item);
	const [from, to] = item.footprints;
	if (
		dotProduct(a.frame.normal, b.frame.normal) > -1 + tolerance ||
		!hasSpanPortFit(a, from) ||
		!hasSpanPortFit(b, to) ||
		!hasBearingMaterial(body, a, from, tolerance) ||
		!hasBearingMaterial(host, b, to, tolerance)
	)
		throw new RangeError('Final geometry does not support both published bearing contacts');
	if (item.mode !== 'moment') return item;
	return {
		...item,
		...resolveCantilever(
			body,
			host,
			item.maxRatio ?? physicalDefaults.cantileverLimit,
			item.contacts[1]
		)
	};
}

/** Checks the actual member footprints and refreshes the moment on final material. */
export function revalidatePhysicalBearings(state: BodyState): BodyState {
	if (!state.physicalBearings) return state;
	return {
		...state,
		physicalBearings: state.physicalBearings.map((item) => revalidateBearing(state, item))
	};
}
