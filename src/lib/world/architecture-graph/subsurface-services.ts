import { bounds, type Vec3 } from '../../core/geometry';
import {
	readBodyPatchTriangles,
	readInfrastructurePorts,
	readPortKey,
	readPortRef
} from '../../domain/module-body';
import type { UtilitySpec } from '../../domain/subsurface';
import type { StructureSite } from '../architecture-structure';

export type RoofService = Readonly<{ module: string; inlet: string }>;
export type SurveyUtility =
	| UtilitySpec
	| (Omit<Extract<UtilitySpec, { kind: 'riser' }>, 'start'> & Readonly<{ start: RoofService }>);

function readInlet(
	structure: StructureSite | undefined,
	source: RoofService,
	service: UtilitySpec['service']
): Vec3 {
	if (!structure) throw new RangeError('Roof service requires an occupied site');
	const body = structure.bodies.find(({ id }) => id === source.module);
	const port =
		body && readInfrastructurePorts(body).find(({ service }) => service.id === source.inlet);
	if (!port || port.service.service !== service || port.service.direction === 'in')
		throw new RangeError(`Roof service cannot read outlet ${source.module}/${source.inlet}`);
	const socket = port.aperture;
	const key = readPortKey(readPortRef(socket));
	if (
		socket.role.facing !== 'roof' ||
		structure.cutPorts?.some(
			({ source, status }) => readPortKey(source) === key && status === 'rejected'
		)
	)
		throw new RangeError(`Roof service needs a surviving roof socket: ${key}`);
	return socket.frame.origin;
}

export function readSurveyUtilities(
	utilities: readonly SurveyUtility[] | undefined,
	structure: StructureSite | undefined
): UtilitySpec[] {
	return (utilities ?? []).map((utility) => {
		if (utility.kind !== 'riser' || Array.isArray(utility.start)) return utility as UtilitySpec;
		return {
			...utility,
			start: readInlet(structure, utility.start as RoofService, utility.service)
		};
	});
}

export function readSurveyOverhead({ bodies }: StructureSite) {
	return bodies.flatMap(({ id, patches }) => {
		const triangles = patches.flatMap(readBodyPatchTriangles);
		const extent = bounds(triangles.flat());
		return extent ? [{ id, bounds: extent, triangles }] : [];
	});
}
