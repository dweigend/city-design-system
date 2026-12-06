import type { Vec2, Vec3 } from '../../lib/core/geometry';
import {
	readInfrastructurePorts,
	readWaterStorage,
	type ModuleInfrastructurePort
} from '../../lib/domain/module-body';
import type { SupplyBranch, SupplyHouse, SupplyKind } from './network-types';

export type Limb = Omit<SupplyBranch, 'id'>;
export type Laying = Readonly<{
	shift: Vec2;
	liftM: number;
	hasRiser: (house: SupplyHouse) => boolean;
}>;

export function length(points: readonly Vec3[]) {
	let total = 0;
	for (let i = 1; i < points.length; i++)
		total += Math.hypot(
			points[i][0] - points[i - 1][0],
			points[i][1] - points[i - 1][1],
			points[i][2] - points[i - 1][2]
		);
	return total;
}

/** Stub from the door to its lane node and, under a supplying roof, the riser above it. */
export function houseLimbs(
	house: SupplyHouse,
	node: Vec3,
	toStoreM: number,
	laying: Laying,
	door: Vec3,
	sources?: readonly Vec3[]
) {
	const stub = [door, node];
	const stubM = length(stub);
	// A door that stands on its node needs no stub; a zero-length conduit cannot carry a pulse.
	const hasStub = stubM > laying.liftM;
	const limbs: Limb[] = hasStub
		? [{ role: 'stub', points: stub, lengthM: stubM, outletM: toStoreM }]
		: [];
	const foot = hasStub ? door : node;
	const roof: Vec3 = [foot[0], foot[1], house.roofZ];
	const inherited = laying.hasRiser(house) && roof[2] > door[2] ? [roof] : [];
	for (const source of sources ?? inherited) {
		const riser = [source, foot];
		const lengthM = length(riser);
		if (!lengthM) continue;
		limbs.push({
			role: 'riser',
			points: riser,
			lengthM,
			outletM: toStoreM + (hasStub ? stubM : 0)
		});
	}
	return limbs;
}

export function readWaterSources(
	ports: readonly ModuleInfrastructurePort[] | undefined,
	place: (point: Vec3) => Vec3
) {
	return (
		ports && [
			...new Map(
				ports.map(
					({ aperture }) =>
						[
							JSON.stringify([aperture.owner, aperture.socket]),
							place(aperture.frame.origin)
						] as const
				)
			).values()
		]
	);
}

export function readHouseWater(kind: SupplyKind, { modules }: SupplyHouse) {
	if (kind !== 'water') return;
	const declared = modules?.filter(({ passport }) => {
		const network = passport?.infrastructure;
		return (
			network?.ports.some(({ service }) => service === 'water') ||
			network?.storage?.some(({ unit }) => unit === 'm³')
		);
	});
	if (!declared?.length) return;
	return {
		stores: declared.flatMap(readWaterStorage),
		ports: declared
			.flatMap(readInfrastructurePorts)
			.filter(({ service }) => service.service === 'water')
	};
}
