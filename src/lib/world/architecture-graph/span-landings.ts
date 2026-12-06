import { crossProduct, scaled, sum, type Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import {
	clipBodyLanding,
	readCutHost,
	worldBodyFrame,
	type SinkMaterial
} from '../../domain/module-body';
import { readSpanEnd, spanStock, type PortPair } from '../../domain/module-connection';
import type { BodyModelGeometry } from './body-model';
import type { BodyState } from './body-placement';

const up: Vec3 = /* Exact arithmetic: world vertical basis. */ [0, 0, 1];
const half = /* Exact arithmetic: half width. */ 0.5;
type Landings = Readonly<{
	materials: readonly SinkMaterial[];
	openings: BodyModelGeometry['openings'];
	bodies: BodyState['bodies'];
	cutPorts: BodyModelGeometry['cutPorts'];
}>;

export function readSpanLandings(
	state: BodyState,
	id: string,
	author: string,
	ports: PortPair,
	contacts: readonly [Vec3, Vec3],
	along: Vec3
): Landings {
	const side = crossProduct(up, along);
	const reach = scaled(side, spanStock.widthM * half);
	const rise = scaled(up, spanStock.headroomM);
	const materials = new Map(state.sinkMaterials?.map((material) => [material.id, material]));
	const hosts = new Set<string>();
	const openings = ports.map((port, index) => {
		const { owner, socket } = port;
		const body = state.bodies.find(({ id }) => id === owner);
		if (!body) throw new RangeError(`Missing landing body ${owner}`);
		const contact = contacts[index];
		const corners = [
			sum(contact, scaled(reach, /* Exact arithmetic: the opposite half-width. */ -1)),
			sum(contact, reach)
		];
		const rimM = [...corners, ...corners.toReversed().map((corner) => sum(corner, rise))].map(
			(corner) => readSpanEnd(corner, along, port)
		);
		const openingId = encodeKey([id, 'landing', owner, socket]);
		const frame = state.frames?.get(state.placementFrames?.get(owner) ?? '') ?? worldBodyFrame;
		hosts.add(owner);
		materials.set(
			owner,
			clipBodyLanding(body, frame, socket, openingId, rimM, materials.get(owner))
		);
		return {
			id: openingId,
			host: { body: owner, face: socket },
			kind: 'door' as const,
			rimM,
			bayAxisM: [contact, sum(contact, rise)] as const,
			group: id
		};
	});
	const surroundings = [...materials.values()];
	const cutPorts: BodyModelGeometry['cutPorts'][number][] = [];
	const bodies = state.bodies.map((body) => {
		const material = materials.get(body.id);
		if (!hosts.has(body.id) || !material) return body;
		const resolved = readCutHost(body, material, surroundings, author);
		cutPorts.push(...resolved.records);
		return resolved.body;
	});
	return { openings, materials: surroundings, bodies, cutPorts };
}
