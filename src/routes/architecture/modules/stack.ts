import type { Vec3 } from '../../../lib/core/geometry';
import {
	createMemberGraph,
	type StructuralJoint,
	type StructuralMember
} from '../../../lib/domain/structure';
import { defaults } from '../../../config/module-study';
import { readLoopCentre, type CellRef } from './address';
import { readFacing, refKey, toRef } from './modules';
import type { Occupancy } from './occupancy';
import type { Site } from './site';
import { cellLoads, pairKey, type StructuralSystem } from './systems';

const bodyJoint = (module: string) => `body/${module}`;

/** Whether a floor face lies on the foundation level of its parcel: every corner at the parcel
 * base, so it stands on the plinth rather than hanging over the edge of the lattice. */
function onFoundation(site: Site, cell: CellRef, loop: readonly Vec3[]) {
	const parcel = site.parcels.find(({ id }) => id === site.parcelOf(cell));
	const base = parcel?.baseZ ?? 0;
	return loop.every(([, , z]) => Math.abs(z - base) <= defaults.levelToleranceM);
}

/** The body each body rests on through its floor faces, and the bodies on the foundation. */
function readBearings(site: Site, occupancy: Occupancy) {
	const rests = new Set<string>();
	const grounded = new Set<string>();
	for (const [cell, module] of occupancy)
		for (const { across, loop, normal } of site.space.boundary(cell)) {
			if (readFacing(normal) !== 'floor') continue;
			const below = across === null ? undefined : occupancy.get(across);
			if (across === null && onFoundation(site, cell, loop)) grounded.add(module);
			else if (below !== undefined && below !== module) rests.add(JSON.stringify([module, below]));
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
			const [x, y] = readLoopCentre(patches.flatMap(({ loop }) => loop));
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
