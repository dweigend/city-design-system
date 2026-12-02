import { encodeKey } from '../../core/ref';
import { distance, isSimpleRing, measurePolygon, type Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { readFaceUnionBoundary } from '../../core/topology';
import { planEdgeId } from '../terrain-grid';
import { realizeHoldings } from './holdings';
import { frontageContacts, frontageFrame, reserveLanes } from './reserve';
import type { LaneInput, ParcelPlanInput } from './types';
import { frameFor } from './subdivision-frame';
import type { BoundaryInterval, SubdivisionPolicy } from './subdivision-types';

export function prepareBlocks(input: ParcelPlanInput, lanes: ReadonlyMap<string, LaneInput>) {
	const vertices = new Map(
		input.grid.vertices.map(({ id, position: [x, y] }) => [id, Object.freeze([x, y] as const)])
	);
	const point = (id: string): Vec2 => required(vertices.get(id), 'block corner');
	const cells = new Map(
		input.grid.cells.map(({ id, vertexIds }) => {
			const outline = vertexIds.map(point);
			if (!isSimpleRing(outline)) throw new RangeError('Block ' + id + ' must form a simple ring');
			return [id, measurePolygon(outline).area >= 0 ? vertexIds : [...vertexIds].reverse()];
		})
	);
	const byCell = new Map<string, BlockSeed>();

	const canJoin = (from: string, to: string) =>
		!lanes.get(planEdgeId(from, to))?.protectedFromMerge;

	function prepare(members: readonly string[], plannedKind: string) {
		const faces = members.map((id) => ({ id, vertexIds: required(cells.get(id), 'block member') }));
		const nodeIds = readFaceUnionBoundary(faces, canJoin);
		if (!nodeIds) return;
		const outline = Object.freeze(nodeIds.map(point));
		if (members.length > 1 && !isSimpleRing(outline)) return;
		const frontage = nodeIds.flatMap((from, sideIndex) => {
			const to = nodeIds[(sideIndex + 1) % nodeIds.length];
			const lane = lanes.get(planEdgeId(from, to));
			return lane ? [frontageFrame(lane, point(from), point(to), sideIndex)] : [];
		});
		return {
			id: encodeKey(members),
			memberCellIds: Object.freeze(members),
			plannedKind,
			nodeIds,
			outline,
			laneIds: Object.freeze(frontage.map(({ laneId }) => laneId)),
			frontage
		};
	}

	type BlockSeed = NonNullable<ReturnType<typeof prepare>>;
	const mergedUnits: BlockSeed[] = [];
	const reserves = new Map<string, ReturnType<typeof createBlock>>();
	for (const { memberCellIds, plannedKind } of input.merges ?? []) {
		const members = [...memberCellIds].sort();
		if (members[0] === members[1] || members.some((id) => byCell.has(id))) continue;
		const block = prepare(members, plannedKind);
		if (!block) continue;
		const reserve = reserveLanes(block.outline, block.frontage, input.tolerance.linearToleranceM);
		const [net] = reserve.netGround;
		const { minimumFrontageM } = required(input.holdingRules[plannedKind], 'holding rule');
		if (reserve.netGround.length !== 1 || net.length !== 1) continue;
		if (
			!frontageContacts(net[0], block.frontage, input.tolerance.linearToleranceM).some(
				({ lengthM }) => lengthM >= minimumFrontageM
			)
		)
			continue;
		for (const id of members) byCell.set(id, block);
		mergedUnits.push(block);
		reserves.set(block.id, createBlock(block, reserve));
	}

	for (const id of [...cells.keys()].sort()) {
		if (byCell.has(id)) continue;
		const kind = required(input.plannedKinds[id], 'planned holding kind');
		byCell.set(id, required(prepare([id], kind), 'simple block boundary'));
	}

	function createBlock(
		{ id, memberCellIds, plannedKind, nodeIds, outline, laneIds, frontage }: BlockSeed,
		reserve: ReturnType<typeof reserveLanes>
	) {
		const reserved = { id, memberCellIds, plannedKind, nodeIds, outline, laneIds, ...reserve };
		const rule = required(input.holdingRules[plannedKind], 'holding rule');
		const { block, parcels, portals } = realizeHoldings(reserved, frontage, rule, input.tolerance);
		return { block: Object.freeze({ ...reserved, ...block }), parcels, portals };
	}

	function realize(block: BlockSeed) {
		const cached = reserves.get(block.id);
		if (cached) return cached;
		const value = createBlock(
			block,
			reserveLanes(block.outline, block.frontage, input.tolerance.linearToleranceM)
		);
		reserves.set(block.id, value);
		return value;
	}

	function readSubdivisionBlocks(
		ids: readonly string[],
		{ laneToleranceM, quantumM, maxBlockExtentM }: SubdivisionPolicy
	) {
		const selected = new Set(ids);
		const blocks = new Map(
			ids.map((id) => {
				const block = required(byCell.get(id), 'selected block member');
				return [block.id, block] as const;
			})
		);
		return [...blocks.keys()].sort().map((id) => {
			const block = required(blocks.get(id), 'selected block');
			if (!block.memberCellIds.every((member) => selected.has(member)))
				throw new RangeError('A merged holding must be selected whole');
			const frame = frameFor(block.outline, quantumM, maxBlockExtentM);
			const { netGround, laneGround, grossAreaM2, laneAreaM2 } = reserveLanes(
				block.outline,
				block.frontage,
				laneToleranceM,
				{ frame, quantumM }
			);
			return {
				id,
				memberCellIds: block.memberCellIds,
				plannedKind: block.plannedKind,
				gross: block.outline,
				laneGround,
				grossAreaM2,
				laneAreaM2,
				components: netGround.map((boundary) => {
					const [outer] = boundary;
					const intervals = frontageContacts(outer, block.frontage, laneToleranceM).flatMap(
						({ laneId, edgeIndex, lengthM }): BoundaryInterval[] => {
							const from = outer[edgeIndex];
							const to = outer[(edgeIndex + 1) % outer.length];
							if (distance(from, to) - lengthM > laneToleranceM) return [];
							const side = required(
								block.frontage.find((row) => row.laneId === laneId),
								'lane front'
							);
							const [a] = side.frame.read(from);
							const [b] = side.frame.read(to);
							if (a >= b) return [];
							return [
								{
									id: JSON.stringify([laneId, block.id, edgeIndex]),
									kind: 'lane',
									from,
									to,
									logicalLaneId: laneId,
									side: JSON.stringify([block.id, side.sideIndex]),
									chainageM: [a, b],
									centerline: [side.frame.pointAt(a, 0), side.frame.pointAt(b, 0)]
								}
							];
						}
					);
					return { boundary, intervals };
				})
			};
		});
	}

	return { byCell, mergedUnits, point, realize, readSubdivisionBlocks };
}
