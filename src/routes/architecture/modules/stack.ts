import type { Vec3 } from '../../../lib/core/geometry';
import {
	createMemberGraph,
	type StructuralJoint,
	type StructuralMember
} from '../../../lib/domain/structure';
import { defaults } from '../../../config/module-study';
import { readLoopCenter } from '../../../lib/domain/address-space';
import { readFoundationCaps } from './foundation';
import { readFacing, refKey, toRef } from './modules';
import type { Occupancy } from './occupancy';
import type { Site } from './study-site';
import { cellLoads, pairKey, type StructuralSystem } from './systems';

const bodyJoint = (module: string) => `body/${module}`;

/** Bearings through floor faces or tree feet, and direct terrain contacts. */
function readBearings(site: Site, occupancy: Occupancy) {
	const rests = new Set<string>();
	const grounded = new Set<string>();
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
		if (address.groundJoints.some((joint) => terrain.has(joint))) grounded.add(module);
		for (const { across, normal } of address.faces)
			if (across !== null && readFacing(normal) === 'floor') restOn(module, across);
		for (const cap of caps.get(cell) ?? []) restOn(module, cap);
	}
	return { rests: [...rests].map((pair) => JSON.parse(pair) as [string, string]), grounded };
}

/** Depth of every body in the chain of bodies it rests on; a cycle counts from where it closes. */
function readRanks(bodies: readonly string[], rests: readonly (readonly [string, string])[]) {
	const below = Map.groupBy(rests, ([upper]) => upper);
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
		const joints = bodies.flatMap(({ id, patches }): StructuralJoint[] => {
			const [x, y] = readLoopCenter(patches.flatMap(({ loop }) => loop));
			const body = { id: bodyJoint(id), position: [x, y, 0] as Vec3, support: 'free' as const };
			if (!grounded.has(id)) return [body];
			return [body, { id: `ground/${id}`, position: [x, y, 0], support: 'pinned' }];
		});
		const members = [
			...[...grounded].map((id) => bearing(bodyJoint(id), `ground/${id}`)),
			...rests.map(([upper, lower]) => bearing(bodyJoint(upper), bodyJoint(lower)))
		];
		return {
			joints,
			members,
			cellJoints: new Map([...occupancy].map(([cell, module]) => [cell, [bodyJoint(module)]]))
		};
	},
	resolve(layout, connections, { bodies }) {
		const ports = new Map(
			bodies.flatMap(({ ports: own }) => own.map((port) => [refKey(toRef(port)), port]))
		);
		const links = connections.flatMap(({ spec, fit }) => {
			if (fit.function !== 'load') return [];
			const [a, b] = spec.ends.map((end) => ports.get(refKey(end)));
			if (!a || !b) return [];
			const [upper, lower] = a.role.facing === 'floor' ? [a, b] : [b, a];
			return [bearing(bodyJoint(upper.owner), bodyJoint(lower.owner), `link/${spec.id}`)];
		});
		const members = [...layout.members, ...links];
		const rests = members.flatMap(({ from, to }) =>
			to.startsWith('body/') ? [[from, to] as const] : []
		);
		const ranks = readRanks(
			layout.joints.map(({ id }) => id),
			rests
		);
		const joints = layout.joints.map((joint) => {
			if (joint.support !== 'free') return joint;
			const [x, y] = joint.position;
			const z = ((ranks.get(joint.id) ?? 0) + 1) * defaults.studyStoreyHeightM;
			return { ...joint, position: [x, y, z] as Vec3 };
		});
		const graph = createMemberGraph({ joints, members: uniqueMembers(members) });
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
