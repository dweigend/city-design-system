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
