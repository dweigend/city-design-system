import { measurePointSegmentDistance, measurePolygon } from '../../core/geometry';
import type { AddressedParcel, ParcelPlan, ParcelPortal, PlanPolygon } from '../../domain/parcels';
import type { qualifyDimensionedPlan } from './dimensioned-plan';

type QualifiedPlan = Extract<ReturnType<typeof qualifyDimensionedPlan>, { status: 'planned' }>;

export function publishDimensionedParcels(
	result: QualifiedPlan,
	carrier: ParcelPlan
): ParcelPlan & { addresses: NonNullable<ParcelPlan['addresses']> } {
	const partitions = Map.groupBy(result.partitions, ({ sourceBlockId }) => sourceBlockId);
	const openGround = Map.groupBy(result.reservations, ({ blockId }) => blockId);
	const laneReservations = new Map(
		result.laneReservations.map((record) => [record.blockId, record])
	);
	const parcels: AddressedParcel[] = [];
	const portals: ParcelPortal[] = [];
	const blocks = carrier.blocks.map((block) => {
		const rows = partitions.get(block.id) ?? [];
		const lotPolygons: PlanPolygon[] = [];
		const court = rows.flatMap(({ remainder }) =>
			remainder.map(({ outline }): PlanPolygon => [outline])
		);
		const open = (openGround.get(block.id) ?? []).map(({ boundary }) => boundary);
		const areaOf = (ground: readonly PlanPolygon[]) =>
			ground.reduce(
				(sum, polygon) => sum + polygon.reduce((sum, ring) => sum + measurePolygon(ring).area, 0),
				0
			);
		const reserved = laneReservations.get(block.id);
		if (!reserved) throw RangeError('Missing dimensioned reservation for block ' + block.id);
		for (const { lots, storeys } of rows) {
			for (const lot of lots) {
				const { id, outline, intervals, frontage, areaM2 } = lot;
				if (!frontage) throw RangeError('Missing addressed urban frontage for lot ' + id);
				const index = intervals.findIndex(
					({ source, points }) =>
						source?.id === frontage.portal.intervalId &&
						measurePointSegmentDistance(frontage.portal.position, ...points) <=
							carrier.linearToleranceM
				);
				const edge = intervals[index];
				if (!edge || edge.source?.kind !== 'lane')
					throw RangeError('Invalid frontage for lot ' + id);
				const corners = outline.map((position) => ({
					id: JSON.stringify([id, position]),
					position
				}));
				const portal = {
					id: frontage.portal.id,
					parcelId: id,
					laneId: edge.source.logicalLaneId,
					side: [corners[index].id, corners[(index + 1) % corners.length].id] as const,
					points: edge.points,
					frontageM: lot.widthM,
					approach: frontage.approach
				};
				portals.push(portal);
				parcels.push({
					id,
					blockId: block.id,
					splitPath: [lotPolygons.length],
					plannedKind: block.plannedKind,
					corners,
					outline,
					areaM2,
					portalId: portal.id,
					publicUse: false,
					dimensioned: { frontage, intervals, plannedStoreys: storeys }
				});
				lotPolygons.push([outline]);
			}
		}
		return {
			...block,
			laneGround: reserved.ground,
			laneAreaM2: reserved.areaM2,
			netGround: reserved.netGround,
			parcelableGround: lotPolygons,
			courtFit: court.length ? ('fit' as const) : ('not-planned' as const),
			publicGround: { court, passage: [], open },
			accounting: {
				parcelAreaM2: areaOf(lotPolygons),
				passageAreaM2: 0,
				courtAreaM2: areaOf(court),
				openAreaM2: areaOf(open)
			}
		};
	});
	return {
		...carrier,
		blocks,
		parcels,
		portals,
		addresses: { revision: result.revision, scope: result.scope }
	};
}
