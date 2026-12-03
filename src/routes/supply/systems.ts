import { defaults } from '../../config/supply-loop';
import type { Vec2, Vec3 } from '../../lib/core/geometry';
import { createFlowRun, createPulseTrain } from '../../lib/domain/flow-run';
import type { FlowTrackSpec } from '../../lib/domain/motion-score';
import { readCityMovement } from '../../lib/world/city-movement';
import type { BaseCity } from '../_base-city/base-city';
import {
	readStoreSites,
	readSupplySystem,
	type StoreSite,
	type SupplyBranch,
	type SupplyHouse,
	type SupplyKind,
	type SupplySystem
} from './network';
import { isPlanted } from './parts';

/** Which systems the picture carries. */
export type SupplyLayer = 'all' | SupplyKind;

/** The cycle tracks that open each direction of a system: toward the store and away from it. */
const gates = {
	water: { inbound: 'runoff', outbound: 'demand' },
	power: { inbound: 'sun', outbound: 'night' }
} as const;

/** One pulse train per direction, shared by every conduit. */
export const train = {
	forward: createPulseTrain({
		spacingM: defaults.supplyPulseSpacingM,
		lengthM: defaults.supplyPulseLengthM
	}),
	backward: createPulseTrain({
		spacingM: defaults.supplyPulseSpacingM,
		lengthM: defaults.supplyPulseLengthM,
		direction: 'backward'
	})
};

/** Two trains on one run: toward the store while the system collects, away while it serves.
 * The offsets place every head on one train measured from the store, so a pulse passes from
 * conduit to conduit without a jump. */
export function conduit(base: BaseCity, kind: SupplyKind, branch: SupplyBranch) {
	const run = createFlowRun({
		id: branch.id,
		points: branch.points.map(base.toLocal),
		segmentLengthM:
			branch.role === 'riser' ? defaults.supplyRiserSegmentM : defaults.supplyLaneSegmentM
	});
	const spacing = defaults.supplyPulseSpacingM;
	const shared = { kind: 'flow', run, laps: defaults.supplyPulseLaps } as const;
	const tracks: FlowTrackSpec[] = [
		{
			...shared,
			id: `${branch.id}/in`,
			train: train.forward,
			offset: (branch.outletM + run.lengthM) / spacing,
			gain: gates[kind].inbound
		},
		{
			...shared,
			id: `${branch.id}/out`,
			train: train.backward,
			offset: -branch.outletM / spacing,
			gain: gates[kind].outbound
		}
	];
	return { run, tracks };
}

type Systems = Readonly<{ systems: readonly SupplySystem[]; landmarks: readonly Vec3[] }>;

/** Two corners that bound a store: the ground it may cover and the height of the tallest. */
function storeBounds(base: BaseCity, { ground }: StoreSite): Vec3[] {
	const [x, y, z] = base.toLocal(ground);
	const reach = defaults.supplyStoreOffsetM;
	const height = Math.max(defaults.supplyCisternSizeM[2], defaults.supplyBatterySizeM[2]);
	return [
		[x - reach, y - reach, z],
		[x + reach, y + reach, z + height]
	];
}

/** Reads the lane network of the base city and lays the chosen systems over it. */
export function readSystems(base: BaseCity, layer: SupplyLayer): Systems {
	const movement = readCityMovement(base.site, base.layout, base.columns);
	const sites = readStoreSites(
		movement.network,
		base.houses.flatMap(({ roofs }) => roofs.flatMap(({ footprint }) => footprint)),
		base.site.sampleGround,
		{ offsetM: defaults.supplyStoreOffsetM, clearM: defaults.supplyStoreClearM }
	);
	if (!sites) return { systems: [], landmarks: [] };
	const houses = base.houses.map(({ index, portalId, door, front }): SupplyHouse => ({
		index,
		nodeId: movement.portalNodeIds.get(portalId),
		door,
		roofZ: front.topZ
	}));
	const { bearing } = base.site.frame;
	const diagonal = bearing + Math.PI / 4;
	const side = (sign: number): Vec2 => [
		sign * defaults.supplySystemOffsetM * Math.cos(diagonal),
		sign * defaults.supplySystemOffsetM * Math.sin(diagonal)
	];
	const kinds = (['water', 'power'] as const).filter((kind) => layer === 'all' || layer === kind);
	return {
		// Both stores stay in the frame whichever system is shown, so a layer keeps the camera.
		landmarks: [...storeBounds(base, sites.water), ...storeBounds(base, sites.power)],
		systems: kinds.map((kind) =>
			readSupplySystem(kind, movement.network, houses, sites[kind], {
				shift: side(kind === 'water' ? -1 : 1),
				liftM: defaults.supplyConduitLiftM,
				// Planted roofs give their water to the main, solar roofs their power.
				hasRiser: ({ index }) => isPlanted(index) === (kind === 'water')
			})
		)
	};
}
