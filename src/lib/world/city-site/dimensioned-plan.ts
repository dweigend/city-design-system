import {
	institutionalParcelSettings,
	parcelPrograms,
	parcelSubdivisionPolicy as policy
} from '../../../config/parcels';
import { distance, measurePolygon } from '../../core/geometry';
import { columnRoof, type CityColumn } from '../../domain/city-volume';
import {
	subdivideBlock,
	type ParcelDimensions,
	type PlanPolygon,
	type SubdivisionResult
} from '../../domain/parcels';
import type { prepareCityParcels } from './parcel-policy';
import type { CityVerticalRecipe } from './recipe';

const planRevision = 'city-plan/3' as const;

/** Resolves the dimension tier from an unchanging count in the planned common vertical stack. */
export function readCityParcelTier(
	plannedStoreys: number,
	institutional = false
): ParcelDimensions {
	if (!Number.isSafeInteger(plannedStoreys) || plannedStoreys < 0)
		throw new RangeError('Planned parcel storeys must be a nonnegative integer');
	const scale = institutional
		? 1
		: Math.min(
				policy.maximumTierScale,
				Math.max(1, Math.ceil(plannedStoreys / policy.storeysPerScaleStep))
			);
	const limits = institutional ? institutionalParcelSettings : policy;
	return {
		widthM: [limits.widthMinM * scale, limits.widthMaxM * scale],
		depthM: [limits.depthMinM * scale, limits.depthMaxM * scale],
		areaM2: [limits.areaMinM2 * scale ** 2, limits.areaMaxM2 * scale ** 2],
		aspectMax: policy.aspectMax,
		doorWidthM: policy.doorWidthM,
		setbackM: policy.setbackM
	};
}

type LegacyPlan = ReturnType<typeof prepareCityParcels>['parcels'];
type PublicGround = Readonly<{
	id: string;
	blockId: string;
	kind: 'square' | 'open-reserve' | 'pocket-park';
	program: string;
	boundary: PlanPolygon;
	netAreaM2: number;
	maxContactM: number;
	maxDepthM: number;
}>;

function commonStoreys(
	members: readonly CityColumn[],
	datumZ: number,
	vertical: CityVerticalRecipe
) {
	const { levelHeightM, storeysPerLevel } = vertical;
	const roofs = members.map((column) =>
		Math.round((columnRoof(column, datumZ, levelHeightM) - datumZ) / levelHeightM)
	);
	const base = Math.max(...members.map(({ levels }, i) => roofs[i] - levels));
	return Math.max(0, Math.min(...roofs) - base) * storeysPerLevel;
}

export function qualifyDimensionedPlan(
	scope: string,
	seed: number,
	cellIds: readonly string[],
	plan: LegacyPlan,
	columns: readonly CityColumn[],
	datumZ: number,
	vertical: CityVerticalRecipe,
	parameters: readonly (readonly [string, unknown])[] | undefined
) {
	const plannedById = new Map(columns.map((column) => [column.planCellId, column]));
	// The requested profile belongs to the plan identity. Individual lot IDs need only its revision
	// and scoped block key because references are qualified by that plan identity.
	const planScope = JSON.stringify([
		planRevision,
		scope,
		seed,
		datumZ,
		vertical.levelHeightM,
		vertical.storeysPerLevel,
		vertical.storeyHeightsM ?? null,
		parameters ?? null
	]);
	const blocks = plan.readSubdivisionBlocks(cellIds, policy);
	const failures: Extract<SubdivisionResult, { status: 'rejected' }>[] = [];
	const reservations: PublicGround[] = [];
	const laneReservations: {
		blockId: string;
		ground: readonly PlanPolygon[];
		netGround: readonly PlanPolygon[];
		areaM2: number;
	}[] = [];
	const areaOf = (polygon: PlanPolygon) =>
		polygon.reduce((sum, ring) => sum + measurePolygon(ring).area, 0);
	const partitions: (Extract<SubdivisionResult, { status: 'partition' }> & {
		sourceBlockId: string;
		storeys: number;
		tierStoreys: number;
	})[] = [];
	const coverage = {
		intended: { count: 0, areaM2: 0 },
		qualified: { count: 0, areaM2: 0 },
		retained: { count: 0, areaM2: 0 },
		downgraded: { count: 0, areaM2: 0 },
		reserved: { count: 0, areaM2: 0 }
	};
	for (const {
		id,
		plannedKind,
		memberCellIds,
		gross,
		components,
		grossAreaM2,
		laneAreaM2,
		laneGround
	} of blocks) {
		const disposition = new Set<keyof typeof coverage>();
		const record = (key: keyof typeof coverage, areaM2: number) => {
			disposition.add(key);
			coverage[key].areaM2 += areaM2;
		};
		const netArea = components.reduce((sum, { boundary }) => sum + areaOf(boundary), 0);
		const program = parcelPrograms[plannedKind as keyof typeof parcelPrograms];
		if (program) record('intended', netArea);
		const errorM2 = Math.abs(grossAreaM2 - netArea - laneAreaM2);
		if (errorM2 > policy.areaToleranceM2) {
			failures.push({
				status: 'rejected',
				blockId: id,
				mode: 'obb',
				reason: 'invalid-input',
				constraint: 'conservation',
				attempted: 0,
				candidates: [],
				measures: { grossAreaM2, netAreaM2: netArea, laneAreaM2, errorM2 }
			});
			if (program) coverage.intended.count++;
			continue;
		}
		laneReservations.push({
			blockId: id,
			ground: laneGround,
			areaM2: laneAreaM2,
			netGround: components.map(({ boundary }) => boundary)
		});
		const members = memberCellIds.flatMap((id) => plannedById.get(id) ?? []);
		if (members.length !== memberCellIds.length)
			throw new RangeError('Missing planned column for parcel tier');
		const storeys = commonStoreys(members, datumZ, vertical);
		for (const [component, { boundary, intervals }] of components.entries()) {
			const blockId = JSON.stringify([scope, id, component]);
			const netAreaM2 = areaOf(boundary);
			const maxContactM = Math.max(0, ...intervals.map(({ from, to }) => distance(from, to)));
			const maxDepthM = Math.max(
				0,
				...intervals.map(({ from, to }) => {
					const dx = to[0] - from[0];
					const dy = to[1] - from[1];
					return Math.max(
						...boundary[0].map(
							([x, y]) => (dx * (y - from[1]) - dy * (x - from[0])) / Math.hypot(dx, dy)
						)
					);
				})
			);
			if (!program) {
				reservations.push({
					id: blockId,
					blockId: id,
					kind: 'square',
					program: plannedKind,
					boundary,
					netAreaM2,
					maxContactM,
					maxDepthM
				});
				continue;
			}
			let tierStoreys = storeys;
			let tier = readCityParcelTier(tierStoreys, program.mode === 'single');
			const undersized = () =>
				netAreaM2 < tier.areaM2[0] - policy.areaToleranceM2 ||
				maxContactM < tier.widthM[0] - policy.laneToleranceM ||
				maxDepthM < tier.depthM[0] - policy.laneToleranceM;
			if (undersized() && program.allowDowngrade && tierStoreys > policy.storeysPerScaleStep) {
				tierStoreys = policy.storeysPerScaleStep;
				tier = readCityParcelTier(tierStoreys);
			}
			if (undersized()) {
				record('reserved', netAreaM2);
				reservations.push({
					id: blockId,
					blockId: id,
					kind: maxContactM >= tier.doorWidthM ? 'pocket-park' : 'open-reserve',
					program: plannedKind,
					boundary,
					netAreaM2,
					maxContactM,
					maxDepthM
				});
				continue;
			}
			record('qualified', netAreaM2);
			const request = {
				blockId,
				seed,
				mode: program.mode,
				grossOutline: gross,
				boundary,
				intervals,
				tier,
				policy: program.allowCourt ? { ...policy, courtDepthM: tier.depthM[1] } : policy
			};
			const base = subdivideBlock(request);
			const result =
				base.status === 'rejected' && program.mode !== 'single'
					? subdivideBlock({ ...request, mode: 'skeleton' })
					: base;
			if (result.status === 'partition') {
				partitions.push({ ...result, sourceBlockId: id, storeys, tierStoreys });
				record('retained', result.measures.lotAreaM2);
				if (storeys !== tierStoreys) record('downgraded', result.measures.lotAreaM2);
			} else failures.push(result);
		}
		for (const key of disposition) coverage[key].count++;
	}
	return failures.length
		? {
				status: 'rejected' as const,
				revision: planRevision,
				scope: planScope,
				seed,
				failures,
				coverage
			}
		: {
				status: 'planned' as const,
				revision: planRevision,
				scope: planScope,
				seed,
				coverage,
				partitions,
				reservations,
				laneReservations
			};
}
