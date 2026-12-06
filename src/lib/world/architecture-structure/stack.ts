import { readFittedGroundContact, readFrameRests } from './frame-bearings';
import { readPortPoint } from '../../core/object';
import type { Vec3 } from '../../core/geometry';
import {
	createMemberGraph,
	type StructuralJoint,
	type StructuralMember,
	type LoadTransfer
} from '../../domain/structure';
import { readLoopCenter } from '../../domain/address-space';
import {
	isAlteredBody,
	readBodyPatches,
	readFoundationCaps,
	readFacing,
	readPortKey,
	readPortIndex
} from '../../domain/module-body';
import {
	cellLoads,
	pairKey,
	type StructuralSystem,
	type StructureSite,
	type ResolvedDockBearing
} from './systems';

const bodyJoint = (module: string) => `body/${module}`;

function stackDatum({ datumZ, basementLevel }: StructureSite['site']['lattice']) {
	return basementLevel === undefined
		? /* Exact arithmetic: origin of the schematic stack without a basement. */ 0
		: datumZ;
}

/** Bearings through floor faces or tree feet, and direct terrain contacts. */
function readBearings({ site, occupancy, bodies }: StructureSite, baseZ: number) {
	const fitted = new Map(
		bodies
			.filter(isAlteredBody)
			.map(({ id, cells, patches }) => [id, { patches, nominal: readBodyPatches(site, cells) }])
	);
	const rests = new Set<string>();
	const grounded = new Map<string, number>();
	const { levelHeightM, basementLevel } = site.lattice;
	const terrain = new Set(
		site.lattice.nodes.flatMap(({ id, groundContact }) => (groundContact ? [id] : []))
	);
	const caps = readFoundationCaps(site);
	const restOn = (module: string, cell: string) => {
		const below = occupancy.get(cell);
		if (below !== undefined && below !== module) rests.add(JSON.stringify([module, below]));
	};
	for (const [cell, module] of occupancy) {
		const address = site.space.cell(cell);
		if (!address) continue;
		const body = fitted.get(module);
		if (
			address.groundJoints.some((joint) => terrain.has(joint)) &&
			(!body || readFittedGroundContact(body.patches, body.nominal, cell))
		) {
			const bearingZ =
				address.level === basementLevel ? baseZ - address.depth * levelHeightM : baseZ;
			grounded.set(module, Math.min(grounded.get(module) ?? baseZ, bearingZ));
		}
		for (const { across, normal } of address.faces)
			if (across !== null && readFacing(normal) === 'floor') restOn(module, across);
		for (const cap of caps.get(cell) ?? []) restOn(module, cap);
	}
	return { rests: [...rests].map((pair) => JSON.parse(pair) as [string, string]), grounded };
}

/** Shortest bearing hops from grounded bodies, independent of body order or naming. */
function readGroundDistance(
	rests: readonly (readonly [string, string])[],
	grounded: ReadonlySet<string>
) {
	const above = Map.groupBy(rests, ([, lower]) => lower);
	const distance = new Map<string, number>();
	const queue = [...grounded];
	for (const body of queue)
		distance.set(body, /* Exact arithmetic: grounded bodies start at zero hops. */ 0);
	for (const lower of queue) {
		const next = (distance.get(lower) as number) + 1;
		for (const [upper] of above.get(lower) ?? []) {
			if (distance.has(upper)) continue;
			distance.set(upper, next);
			queue.push(upper);
		}
	}
	return distance;
}

function canReach(
	below: ReadonlyMap<string, readonly (readonly [string, string])[]>,
	start: string,
	target: string
) {
	const seen = new Set([start]);
	const queue = [start];
	for (const current of queue) {
		for (const [, next] of below.get(current) ?? []) {
			if (next === target) return true;
			if (seen.has(next)) continue;
			seen.add(next);
			queue.push(next);
		}
	}
	return false;
}

/** Depth of every body in the chain of bodies it rests on; mutual cycles orient toward ground. */
function readRanks(
	bodies: readonly string[],
	rests: readonly (readonly [string, string])[],
	grounded: ReadonlySet<string>
) {
	const allBelow = Map.groupBy(rests, ([upper]) => upper);
	const distance = readGroundDistance(rests, grounded);
	const dagRests = rests.filter(([upper, lower]) => {
		if (!canReach(allBelow, lower, upper)) return true;
		return (distance.get(lower) ?? Infinity) < (distance.get(upper) ?? Infinity);
	});
	const below = Map.groupBy(dagRests, ([upper]) => upper);
	const ranks = new Map<string, number>();
	const visiting = new Set<string>();
	const rank = (body: string): number => {
		if (ranks.has(body)) return ranks.get(body) as number;
		if (visiting.has(body)) return 0;
		visiting.add(body);
		const depth = Math.max(-1, ...(below.get(body) ?? []).map(([, lower]) => rank(lower))) + 1;
		visiting.delete(body);
		ranks.set(body, depth);
		return depth;
	};
	for (const body of bodies) rank(body);
	return ranks;
}

/** Stack: each body bears on the foundation or on another body below it (interpretation
 * `bearing`). A body is rigid, so its cell loads lump in one joint and any of its bearings
 * carries it (interpretation `body`). Connections that transfer load join the bearings. The
 * graph is schematic: a body joint stands one storey above every body it rests on, so loads
 * only ever run down a bearing. */
export const stack: StructuralSystem = {
	id: 'stack',
	layout(input) {
		const { site, occupancy, bodies, docks } = input;
		const baseZ = docks?.length ? site.lattice.datumZ : stackDatum(site.lattice);
		const { rests, grounded } = readBearings(input, baseZ);
		const docked = new Set(docks?.map(({ id }) => id));
		const occupiedBodies = bodies.filter(({ physical }) => !physical?.free);
		const joints = occupiedBodies.flatMap((entry): StructuralJoint[] => {
			const { id, patches } = entry;
			const placed = isAlteredBody(entry);
			const [x, y] = readLoopCenter(patches.flatMap(({ loop, inset }) => (placed ? inset : loop)));
			const body = {
				id: bodyJoint(id),
				position: [x, y, baseZ] as Vec3,
				support: 'free' as const
			};
			const bearingZ = grounded.get(id);
			if (bearingZ === undefined) return [body];
			return [body, { id: `ground/${id}`, position: [x, y, bearingZ], support: 'pinned' }];
		});
		const members = [
			...[...grounded.keys()].map((id) => bearing(bodyJoint(id), `ground/${id}`)),
			...readFrameRests(occupiedBodies, rests, grounded)
				.filter(([upper, lower]) => !docked.has(upper) && !docked.has(lower))
				.map(([upper, lower]) => bearing(bodyJoint(upper), bodyJoint(lower)))
		];
		return {
			joints,
			members,
			cellJoints: new Map([...occupancy].map(([cell, module]) => [cell, [bodyJoint(module)]]))
		};
	},
	resolve(layout, connections, { site, bodies, docks, spanBearings }) {
		const ports = readPortIndex(bodies);
		const links = connections.flatMap(({ spec, fit }) => {
			if (fit.role !== 'load') return [];
			const [a, b] = spec.ends.map((end) => ports.get(readPortKey(end)));
			if (!a || !b) return [];
			const [upper, lower] = a.role.facing === 'floor' ? [a, b] : [b, a];
			return [bearing(bodyJoint(upper.owner), bodyJoint(lower.owner), `link/${spec.id}`)];
		});
		const members = [...layout.members, ...links];
		const grounded = new Set(
			members.flatMap(({ from, to }) => (to.startsWith('ground/') ? [from] : []))
		);
		const rests = [
			...members.flatMap(({ from, to }) => (to.startsWith('body/') ? [[from, to] as const] : [])),
			...(spanBearings ?? []).flatMap(({ upper, lower }) =>
				upper && lower ? [[bodyJoint(upper), bodyJoint(lower)] as const] : []
			)
		];
		const ranks = readRanks(
			layout.joints.map(({ id }) => id),
			rests,
			grounded
		);
		const baseZ = docks?.length ? site.lattice.datumZ : stackDatum(site.lattice);
		const joints = layout.joints.map((joint) => {
			if (joint.support !== 'free') return joint;
			const [x, y] = joint.position;
			const z = baseZ + ((ranks.get(joint.id) ?? 0) + 1) * site.lattice.levelHeightM;
			return { ...joint, position: [x, y, z] as Vec3 };
		});
		const directed = members.filter(
			({ from, to }) => !to.startsWith('body/') || (ranks.get(from) ?? 0) > (ranks.get(to) ?? 0)
		);
		const dockCase = readDockTransfers(joints, docks ?? []);
		const graph = createMemberGraph({
			joints: [...joints, ...dockCase.supports],
			members: uniqueMembers([...directed, ...dockCase.members])
		});
		return {
			graph,
			loads: cellLoads(layout),
			...(docks?.length && { transfers: dockCase.transfers })
		};
	}
};

/** A bearing member from the upper joint down to the lower one. */
function bearing(from: string, to: string, id = pairKey(from, to)): StructuralMember {
	return { id, from, to, role: 'column', section: 'heavy' };
}

function uniqueMembers(members: readonly StructuralMember[]) {
	return [...new Map(members.map((member) => [pairKey(member.from, member.to), member])).values()];
}

/** Each cantilever sends its complete body load through the named core socket. The socket
 * then bears down through the grounded core. Reserved moment members cannot become fallback
 * routes in gravity. The horizontal lever is measured to the centre of the docked body. */
function readDockTransfers(joints: StructuralJoint[], docks: readonly ResolvedDockBearing[]) {
	const indices = new Map(joints.map(({ id }, index) => [id, index]));
	const supports: StructuralJoint[] = [];
	const members: StructuralMember[] = [];
	const transfers: LoadTransfer[] = [];
	for (const { id, core, port, contact } of docks) {
		const loadJoint = bodyJoint(id);
		const index = indices.get(loadJoint) as number;
		const joint = joints[index];
		const [x, y] = joint.position;
		const [a, b] = contact;
		const supportJoint = `dock-seat/${id}`;
		const memberId = `dock-arm/${id}`;
		// The dock load acts at its floor; its side socket has a higher centre. Even if
		// the graph loses its transfer edge, ordinary descending gravity cannot carry it.
		const floorZ = Math.min(...port.aperture.map((point) => readPortPoint(port.frame, point)[2]));
		joints[index] = { ...joint, position: [x, y, floorZ] };
		supports.push({ id: supportJoint, position: contact, support: 'free' });
		members.push(
			{ id: memberId, from: loadJoint, to: supportJoint, role: 'beam', section: 'heavy' },
			bearing(supportJoint, bodyJoint(core.owner), `dock-bearing/${id}`)
		);
		transfers.push({
			id: memberId,
			mode: 'moment',
			loadJoint,
			supportJoint,
			memberIds: [memberId],
			leverArmM: Math.hypot(x - a, y - b)
		});
	}
	return { supports, members, transfers };
}
