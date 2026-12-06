import type { ModuleBody, ModulePort } from './body';
import type { InfrastructurePort } from './site';

export type ModuleInfrastructurePort = Readonly<{
	service: InfrastructurePort;
	aperture: ModulePort;
}>;

/** Resolves the infrastructure interfaces whose physical sockets still exist. */
export function readInfrastructurePorts(body: ModuleBody): readonly ModuleInfrastructurePort[] {
	const sockets = new Map(body.ports.map((port) => [port.socket, port]));
	return (
		body.passport?.infrastructure?.ports.flatMap((service) => {
			const aperture = sockets.get(service.socket);
			return aperture ? [{ service, aperture }] : [];
		}) ?? []
	);
}

export type WaterStorage = Readonly<{
	body: string;
	id: string;
	capacityM3: number;
	inlets: readonly ModuleInfrastructurePort[];
	outlets: readonly ModuleInfrastructurePort[];
}>;

/** Reads water storage connected to live apertures. Sources and sinks share bidirectional ports. */
export function readWaterStorage(body: ModuleBody): readonly WaterStorage[] {
	const ports = readInfrastructurePorts(body).filter(({ service }) => service.service === 'water');
	return (body.passport?.infrastructure?.storage ?? []).filter(isWaterStore).flatMap((storage) => {
		const attached = ports.filter(({ service }) => storage.ports.includes(service.id));
		if (!attached.length) return [];
		return [
			{
				body: body.id,
				id: storage.id,
				capacityM3: storage.capacity,
				inlets: attached.filter(({ service }) => service.direction !== 'out'),
				outlets: attached.filter(({ service }) => service.direction !== 'in')
			}
		];
	});
}

type Storage = NonNullable<NonNullable<ModuleBody['passport']>['infrastructure']>['storage'];
type Store = NonNullable<Storage>[number];

const positive = (value: number | undefined): value is number =>
	typeof value === 'number' && Number.isFinite(value) && value > 0;

const isWaterStore = ({ kind, unit, capacity }: Store) =>
	kind !== 'battery' && unit === 'm³' && positive(capacity);

/** Resolves a square basin from its gross volume, water depth and declared water service IDs. */
export function readBasinDimensions(
	passport: NonNullable<ModuleBody['passport']>,
	storageId: string
) {
	const service = passport.infrastructure;
	const store = service?.storage?.find(({ id }) => id === storageId);
	if (!store || !isWaterStore(store) || store.kind !== 'basin' || !positive(store.depthM))
		throw new RangeError(`Invalid basin dimensions for ${storageId}`);
	if (
		!store.ports.length ||
		!store.ports.every((id) =>
			service?.ports.some((port) => port.id === id && port.service === 'water')
		)
	)
		throw new RangeError(`Basin ${storageId} requires declared water ports`);
	return { widthM: Math.sqrt(store.capacity / store.depthM), depthM: store.depthM };
}
