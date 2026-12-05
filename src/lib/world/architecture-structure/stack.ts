import type { Vec3 } from '../../core/geometry';
import {
	createMemberGraph,
	type StructuralJoint,
	type StructuralMember
} from '../../domain/structure';
import { readLoopCenter } from '../../domain/address-space';
import {
	readFoundationCaps,
	readFacing,
	readPortKey,
	readPortIndex,
	type Occupancy
} from '../../domain/module-body';
import { cellLoads, pairKey, type StructuralSystem, type StructureSite } from './systems';

const bodyJoint = (module: string) => `body/${module}`;

function stackDatum({ datumZ, basementLevel }: StructureSite['site']['lattice']) {
	return basementLevel === undefined
		? /* Exact arithmetic: origin of the schematic stack without a basement. */ 0
		: datumZ;
}

/** Bearings through floor faces or tree feet, and direct terrain contacts. */
function readBearings(site: StructureSite['site'], occupancy: Occupancy) {
	const rests = new Set<string>();
	const grounded = new Map<string, number>();
	const { levelHeightM, basementLevel } = site.lattice;
	const baseZ = stackDatum(site.lattice);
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
		if (address.groundJoints.some((joint) => terrain.has(joint))) {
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
	layout({ site, occupancy, bodies }) {
		const { rests, grounded } = readBearings(site, occupancy);
		const baseZ = stackDatum(site.lattice);
		const joints = bodies.flatMap(({ id, patches }): StructuralJoint[] => {
			const [x, y] = readLoopCenter(patches.flatMap(({ loop }) => loop));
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
			...rests.map(([upper, lower]) => bearing(bodyJoint(upper), bodyJoint(lower)))
		];
		return {
			joints,
			members,
			cellJoints: new Map([...occupancy].map(([cell, module]) => [cell, [bodyJoint(module)]]))
		};
	},
	resolve(layout, connections, { site, bodies }) {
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
		const rests = members.flatMap(({ from, to }) =>
			to.startsWith('body/') ? [[from, to] as const] : []
		);
		const ranks = readRanks(
			layout.joints.map(({ id }) => id),
			rests,
			grounded
		);
		const baseZ = stackDatum(site.lattice);
		const joints = layout.joints.map((joint) => {
			if (joint.support !== 'free') return joint;
			const [x, y] = joint.position;
			const z = baseZ + ((ranks.get(joint.id) ?? 0) + 1) * site.lattice.levelHeightM;
			return { ...joint, position: [x, y, z] as Vec3 };
		});
		const directed = members.filter(
			({ from, to }) => !to.startsWith('body/') || (ranks.get(from) ?? 0) > (ranks.get(to) ?? 0)
		);
		const graph = createMemberGraph({ joints, members: uniqueMembers(directed) });
		return { graph, loads: cellLoads(layout) };
	}
};

/** A bearing member from the upper joint down to the lower one. */
function bearing(from: string, to: string, id = pairKey(from, to)): StructuralMember {
	return { id, from, to, role: 'column', section: 'heavy' };
}

function uniqueMembers(members: readonly StructuralMember[]) {
	return [...new Map(members.map((member) => [pairKey(member.from, member.to), member])).values()];
}
