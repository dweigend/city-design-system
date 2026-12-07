import { readFittedGroundContact, readBodyRests } from './bearing-contacts';
import { readRanks } from './stack-ranks';
import { readDockTransfers, readElevatedDocks, bearing } from './stack-docks';
import type { Vec3 } from '../../core/geometry';
import {
	createMemberGraph,
	type StructuralJoint,
	type StructuralMember
} from '../../domain/structure';
import { readLoopCenter, type AddressCell } from '../../domain/address-space';
import {
	isAlteredBody,
	readBodyPatches,
	readFoundationCaps,
	readFacing,
	readPortKey,
	readPortIndex
} from '../../domain/module-body';
import {
	bodyLoadJointId,
	cellLoads,
	pairKey,
	type StructuralSystem,
	type StructureSite
} from './systems';

function stackDatum({ datumZ, basementLevel }: StructureSite['site']['lattice']) {
	return basementLevel === undefined
		? /* Exact arithmetic: origin of the schematic stack without a basement. */ 0
		: datumZ;
}

function hasGroundSeat(
	address: AddressCell,
	site: StructureSite['site'],
	occupancy: StructureSite['occupancy'],
	terrain: ReadonlySet<string>
) {
	const { basementLevel } = site.lattice;
	const foundedBelow =
		basementLevel !== undefined &&
		address.level > basementLevel &&
		address.faces.some(
			({ across, normal }) =>
				across !== null &&
				readFacing(normal) === 'floor' &&
				occupancy.has(across) &&
				site.space.cell(across)?.level === basementLevel
		);
	return !foundedBelow && address.groundJoints.some((joint) => terrain.has(joint));
}

function readFittedBodies({ site, bodies }: StructureSite) {
	return new Map(
		bodies
			.filter(isAlteredBody)
			.map(
				({ id, cells, patches }) =>
					[id, { patches, nominal: readBodyPatches(site, cells) }] as const
			)
	);
}

function readStackGrounding(input: StructureSite, baseZ: number) {
	const { site, occupancy } = input;
	const { levelHeightM, basementLevel } = site.lattice;
	const terrain = new Set(
		site.lattice.nodes.flatMap(({ id, groundContact }) => (groundContact ? [id] : []))
	);
	const fitted = readFittedBodies(input);
	return (address: AddressCell, id: string) => {
		const body = fitted.get(id);
		if (!hasGroundSeat(address, site, occupancy, terrain)) return;
		if (body && !readFittedGroundContact(body.patches, body.nominal, address.id)) return;
		return address.level === basementLevel ? baseZ - address.depth * levelHeightM : baseZ;
	};
}

/** Bearings through floor faces or tree feet, and direct terrain contacts. */
function readBearings(input: StructureSite, baseZ: number) {
	const { site, occupancy } = input;
	const groundZ = readStackGrounding(input, baseZ);
	const rests = new Set<string>();
	const grounded = new Map<string, number>();
	const caps = readFoundationCaps(site);
	const restOn = (module: string, cell: string) => {
		const below = occupancy.get(cell);
		if (below !== undefined && below !== module) rests.add(JSON.stringify([module, below]));
	};
	for (const [cell, module] of occupancy) {
		const address = site.space.cell(cell);
		if (!address) continue;
		const bearingZ = groundZ(address, module);
		if (bearingZ !== undefined)
			grounded.set(module, Math.min(grounded.get(module) ?? baseZ, bearingZ));
		for (const { across, normal } of address.faces)
			if (across !== null && readFacing(normal) === 'floor') restOn(module, across);
		for (const cap of caps.get(cell) ?? []) restOn(module, cap);
	}
	return { rests: [...rests].map((pair) => JSON.parse(pair) as [string, string]), grounded };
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
		const docked = new Set(readElevatedDocks(docks, baseZ).map(({ id }) => id));
		const occupiedBodies = bodies.filter(({ physical }) => !physical?.free);
		const joints = occupiedBodies.flatMap((entry): StructuralJoint[] => {
			const { id, patches } = entry;
			const placed = isAlteredBody(entry);
			const [x, y] = readLoopCenter(patches.flatMap(({ loop, inset }) => (placed ? inset : loop)));
			const body = {
				id: bodyLoadJointId(id),
				position: [x, y, baseZ] as Vec3,
				support: 'free' as const
			};
			const bearingZ = grounded.get(id);
			if (bearingZ === undefined) return [body];
			return [body, { id: `ground/${id}`, position: [x, y, bearingZ], support: 'pinned' }];
		});
		const members = [
			...[...grounded.keys()].map((id) => bearing(bodyLoadJointId(id), `ground/${id}`)),
			...readBodyRests(occupiedBodies, rests, grounded)
				.filter(([upper, lower]) => !docked.has(upper) && !docked.has(lower))
				.map(([upper, lower]) => bearing(bodyLoadJointId(upper), bodyLoadJointId(lower)))
		];
		return {
			joints,
			members,
			cellJoints: new Map([...occupancy].map(([cell, module]) => [cell, [bodyLoadJointId(module)]]))
		};
	},
	resolve(layout, connections, { site, bodies, docks, spanBearings }) {
		const ports = readPortIndex(bodies);
		const links = connections.flatMap(({ spec, fit }) => {
			if (fit.role !== 'load') return [];
			const [a, b] = spec.ends.map((end) => ports.get(readPortKey(end)));
			if (!a || !b) return [];
			const [upper, lower] = a.role.facing === 'floor' ? [a, b] : [b, a];
			return [
				bearing(bodyLoadJointId(upper.owner), bodyLoadJointId(lower.owner), `link/${spec.id}`)
			];
		});
		const members = [...layout.members, ...links];
		const grounded = new Set(
			members.flatMap(({ from, to }) => (to.startsWith('ground/') ? [from] : []))
		);
		const rests = [
			...members.flatMap(({ from, to }) => (to.startsWith('body/') ? [[from, to] as const] : [])),
			...(spanBearings ?? []).flatMap(({ upper, lower }) =>
				upper && lower ? [[bodyLoadJointId(upper), bodyLoadJointId(lower)] as const] : []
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
		const elevated = readElevatedDocks(docks, baseZ);
		const dockCase = readDockTransfers(joints, elevated);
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

function uniqueMembers(members: readonly StructuralMember[]) {
	return [...new Map(members.map((member) => [pairKey(member.from, member.to), member])).values()];
}
