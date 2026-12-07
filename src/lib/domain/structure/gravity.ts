import { defaults } from '../../../config/structure';
import { readMemberSection, type MemberGraph } from './graph';
import { gravityRoutes } from './routes';
import { readTransfers, type LoadTransfer } from './transfers';

/** Nonnegative downward force in kN, applied once per joint. */
export type JointLoad = Readonly<{ joint: string; forceKN: number }>;

/** Relative tolerance for checking the vertical force balance. */
export const gravityBalanceTolerance = defaults.balanceToleranceRatio;

// Exact arithmetic: binary64 minimum normal positive number.
const minimumNormal = /* Exact arithmetic: minimum binary64 normal exponent. */ 2 ** -1022;

// A validated graph is detached and frozen, so its routing is valid for its lifetime.
const routes = new WeakMap<MemberGraph, ReturnType<typeof gravityRoutes>>();

function jointForces(
	graph: MemberGraph,
	loads: readonly JointLoad[],
	jointIndices: ReadonlyMap<string, number>
) {
	const forces = graph.joints.map(() => /* Exact arithmetic: unloaded joints start at zero. */ 0);
	const seen = new Set<number>();
	for (const { joint, forceKN } of loads) {
		const index = jointIndices.get(joint);
		if (index === undefined) throw new RangeError(`Unknown load joint "${joint}"`);
		if (seen.has(index)) throw new RangeError(`Duplicate load at joint "${joint}"`);
		if (!Number.isFinite(forceKN) || forceKN < 0)
			throw new RangeError(`Invalid force at joint "${joint}"`);
		seen.add(index);
		forces[index] = forceKN;
	}
	return forces;
}

type MemberForce = {
	verticalKN: number;
	axialVerticalKN?: number;
	slope: number;
	riseM: number;
	spanM: number;
};
type DirectedRoutes = ReturnType<typeof readTransfers>['directed'];

function splitForce(
	load: number,
	links: ReturnType<typeof gravityRoutes>['exits'][number],
	force: number[],
	transfers: Map<number, MemberForce>
) {
	const subnormalSplit =
		load < minimumNormal || links.some(({ share }) => share > 0 && load * share < minimumNormal);
	let fraction = 0;
	let sentKN = 0;
	for (let i = 0; i < links.length; i++) {
		const { share, area, scale, total, member, joint: receiver, slope, riseM, spanM } = links[i];
		let verticalKN = share === 0 && area > 0 ? (load / total) * (area / scale) : load * share;
		// Round cumulative subnormal shares so fractions of the last representable unit
		// add up to the original load in graph order.
		if (subnormalSplit) {
			fraction += share;
			const throughKN = i + 1 === links.length ? load : load * Math.min(1, fraction);
			verticalKN = throughKN - sentKN;
			sentKN = throughKN;
		}
		force[receiver] += verticalKN;
		transfers.set(member, { verticalKN, slope, riseM, spanM });
	}
}

function routeForces(
	force: number[],
	order: readonly number[],
	exits: ReturnType<typeof gravityRoutes>['exits'],
	directed?: DirectedRoutes
) {
	const transfers = new Map<number, MemberForce>();
	const moments = new Map<
		string,
		{ id: string; supportJoint: string; forceKN: number; momentKNm: number | null }
	>();
	for (const joint of order) {
		const load = force[joint];
		if (!load) continue;
		const explicit = directed?.get(joint);
		if (explicit) {
			const { input, target, path } = explicit;
			force[target] += load;
			const axialComponentKN = input.mode === 'tie' ? -load : load;
			for (const { member, ...geometry } of path) {
				const previous = transfers.get(member);
				const verticalKN = (previous?.verticalKN ?? 0) + load;
				const axialVerticalKN = (previous?.axialVerticalKN ?? 0) + axialComponentKN;
				transfers.set(member, { ...geometry, verticalKN, axialVerticalKN });
			}
			if (input.mode === 'moment')
				moments.set(input.id, {
					id: input.id,
					supportJoint: input.supportJoint,
					forceKN: load,
					momentKNm: finite(load * (input.leverArmM as number))
				});
			continue;
		}
		splitForce(load, exits[joint], force, transfers);
	}
	return { transfers, moments };
}

function finite(value: number) {
	return Number.isFinite(value) ? value : null;
}

function axialDemand(transfer: MemberForce | undefined): number | null {
	if (!transfer || !(transfer.riseM > 0)) return null;
	// Each contribution to this member has the same slope, so sum before dividing.
	const axialVerticalKN = transfer.axialVerticalKN ?? transfer.verticalKN;
	if (transfer.slope > 0) return finite(axialVerticalKN / transfer.slope);
	return finite((axialVerticalKN / transfer.riseM) * transfer.spanM);
}

/** Routes nonnegative gravity loads to reachable supports. Outputs are detached in graph
 * order, with force in kN and unitless nominal utilization. Unsupported joints and unreacted
 * force are reported even for disconnected graphs. Invalid loads throw RangeError.
 * An explicit load case also reports rejected transfers, unrouted loads and moment demands. */
export function runGravity(
	graph: MemberGraph,
	loads: readonly JointLoad[],
	transfers?: readonly LoadTransfer[]
) {
	let base = routes.get(graph);
	if (!base) {
		base = gravityRoutes(graph);
		routes.set(graph, base);
	}
	const explicit = transfers && readTransfers(graph, transfers, base);
	const { hops, order, exits, jointIndices } = explicit?.claimed.size
		? gravityRoutes(graph, explicit)
		: base;
	const force = jointForces(graph, loads, jointIndices);
	const appliedKN = force.reduce((sum, value) => sum + value, 0);
	if (!Number.isFinite(appliedKN)) throw new RangeError('Total applied force must be finite');

	const routed = routeForces(force, order, exits, explicit?.directed);

	const reactions = graph.joints.flatMap(({ id, support }, i) =>
		support === 'free' ? [] : [Object.freeze({ joint: id, forceKN: force[i] })]
	);
	const unsupported = graph.joints.flatMap(({ id }, i) => (hops[i] === Infinity ? [id] : []));
	const unreactedKN = force.reduce((sum, load, i) => sum + (hops[i] === Infinity ? load : 0), 0);
	const reactedKN = reactions.reduce((sum, { forceKN }) => sum + forceKN, 0);
	const balanceErrorKN = appliedKN - reactedKN - unreactedKN;
	const balanced = Math.abs(balanceErrorKN) <= appliedKN * gravityBalanceTolerance;

	return Object.freeze({
		status: unsupported.length ? ('unrouted' as const) : ('routed' as const),
		appliedKN,
		reactedKN,
		unreactedKN,
		balanceErrorKN,
		balanced,
		unsupported: Object.freeze(unsupported),
		reactions: Object.freeze(reactions),
		...(explicit && {
			rejectedTransfers: Object.freeze(explicit.rejected.map((entry) => Object.freeze(entry))),
			unroutedLoads: Object.freeze(
				unsupported.flatMap((joint) => {
					const forceKN = force[jointIndices.get(joint) as number];
					return forceKN ? [Object.freeze({ joint, forceKN })] : [];
				})
			),
			momentDemands: Object.freeze(
				(transfers ?? []).flatMap(({ id }) => {
					const demand = routed.moments.get(id);
					return demand ? [Object.freeze(demand)] : [];
				})
			)
		}),
		members: Object.freeze(
			graph.members.map(({ id, section }, i) => {
				const transfer = routed.transfers.get(i);
				const verticalKN = transfer?.verticalKN ?? 0;
				const { areaM2, referenceStressKPa } = readMemberSection(graph, section);
				const stressKPa =
					referenceStressKPa ?? graph.definitions?.referenceStressKPa ?? defaults.nominalStressKPa;
				const capacityKN = areaM2 * stressKPa;
				const axialKN = axialDemand(transfer);
				return Object.freeze({
					id,
					verticalKN,
					axialKN,
					utilization: axialKN === null ? null : finite(Math.abs(axialKN) / capacityKN)
				});
			})
		)
	});
}

/** Vertical force balance, support reactions and per-member estimates. */
export type GravityResult = ReturnType<typeof runGravity>;

/** Reads the support-only balance of a gravity result. The signed difference in kN includes
 * force left on unrouted joints. The tolerance is relative to the applied force. */
export function readSupportForceBalance({ appliedKN, reactedKN }: GravityResult) {
	const differenceKN = appliedKN - reactedKN;
	return Object.freeze({
		appliedKN,
		reactedKN,
		differenceKN,
		conserved: Math.abs(differenceKN) <= appliedKN * gravityBalanceTolerance
	});
}
