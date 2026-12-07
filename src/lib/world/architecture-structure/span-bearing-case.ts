import type { Vec3 } from '../../core/geometry';
import { spanStock } from '../../domain/module-connection';
import {
	createMemberGraph,
	runGravity,
	type StructuralJoint,
	type StructuralMember
} from '../../domain/structure';
import type { BearingLayout, StructuralLoadCase, StructureSite } from './systems';

type SpanBearings = NonNullable<StructureSite['spanBearings']>;

function readLowerReceiver(
	site: StructureSite,
	layout: BearingLayout,
	base: StructuralLoadCase,
	bearings: SpanBearings,
	lower: string,
	bottom: Vec3
) {
	const body = new Set(
		[...site.occupancy].flatMap(([cell, owner]) =>
			owner === lower ? (layout.cellJoints.get(cell) ?? []) : []
		)
	);
	const underlying = new Set(
		base.graph.members.flatMap(({ from, to }) =>
			body.has(from) ? [to] : body.has(to) ? [from] : []
		)
	);
	const continued = bearings.find(
		({ upper, contacts: [seat] }) => upper === lower && seat[2] < bottom[2] - spanStock.toleranceM
	);
	const eligible = base.graph.joints.find(
		({ id, position, support }) =>
			position[2] < bottom[2] - spanStock.toleranceM &&
			(body.has(id) || (support !== 'free' && underlying.has(id)))
	);
	return eligible?.id ?? (continued && `${continued.id}/seat`);
}

export function readSpanLoadCase(
	site: StructureSite,
	layout: BearingLayout,
	base: StructuralLoadCase
) {
	const bearings = (site.spanBearings ?? []).filter(({ hosts }) => hosts === undefined);
	if (!bearings.length) return base;
	const joints = [...base.graph.joints];
	const members = [...base.graph.members];
	const loads = [...base.loads];
	for (const {
		id,
		contacts: [top, bottom],
		lower,
		upper
	} of bearings) {
		const seat = `${id}/seat`;
		const foot = `${id}/foot`;
		const support: StructuralJoint['support'] = lower ? 'free' : 'pinned';
		joints.push(
			{ id: seat, position: top, support: 'free' },
			{ id: foot, position: bottom, support }
		);
		const column = (id: string, from: string, to: string): StructuralMember => ({
			id,
			from,
			to,
			role: 'column',
			section: 'heavy'
		});
		members.push(column(id, seat, foot));
		if (upper) {
			const anchors = new Set(
				[...site.occupancy].flatMap(([cell, owner]) =>
					owner === upper ? (layout.cellJoints.get(cell) ?? []) : []
				)
			);
			const anchor = base.graph.joints.find(
				({ id, position }) => anchors.has(id) && position[2] > top[2] + spanStock.toleranceM
			);
			if (!anchor) return `Support ${id} has no load joint above its seat`;
			members.push(column(`${id}/seat-transfer`, anchor.id, seat));
		} else loads.push({ joint: seat, forceKN: spanStock.supportLoadKN });
		if (lower) {
			const receiver = readLowerReceiver(site, layout, base, bearings, lower, bottom);
			if (!receiver)
				return `Support ${id} lands on ${lower}, which has no founded bearing below the contact`;
			members.push(column(`${id}/transfer`, foot, receiver));
		}
	}
	const graph = createMemberGraph({ ...base.graph, joints, members });
	const gravity = runGravity(graph, loads, base.transfers);
	if (bearings.some(({ id }) => gravity.unsupported.includes(`${id}/seat`)))
		return 'Span has a support without a gravity path';
	return { ...base, graph, loads };
}
