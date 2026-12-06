import { readPortKey } from '../../domain/module-body';
import { failed, near, type Measurements } from './context';
import type { AcceptanceInput } from './types';

function measureLinkDatums({ geometry, landingLinks, storeysM }: AcceptanceInput) {
	const links = new Map(geometry.links.map((link) => [link.id, link]));
	return (landingLinks ?? []).flatMap(({ link, port, level }) => {
		const actual = links.get(link);
		const key = readPortKey(port);
		const index = actual?.ends.findIndex((end) => readPortKey(end) === key) ?? -1;
		const elevationM = actual?.contactsM[index]?.[2];
		return elevationM !== undefined && near(elevationM, storeysM[level])
			? []
			: [failed('L1', [link, key], 'Landing misses its addressed storey elevation')];
	});
}

export function measureDatums({ input, openings, bodyFaces }: Measurements) {
	const elevations = Object.values(input.storeysM).filter(Number.isFinite);
	return [
		...measureLinkDatums(input),
		...(input.landings ?? []).flatMap(({ door, port, level }) => {
			const opening = openings.find(({ id }) => id === door);
			if (
				opening?.kind !== 'door' ||
				opening.host.body !== port.module ||
				opening.host.face !== port.socket
			)
				return [failed('L1', [door], 'Expected landing has no door on its declared socket')];
			return input.geometry.datums.some(
				(datum) => datum.body === port.module && datum.level === level
			)
				? []
				: [failed('L1', [door], 'Expected landing has no published datum')];
		}),
		...input.geometry.datums.flatMap(({ body, level, elevationM }) => {
			const intended = input.storeysM[level];
			const offset = Math.abs(elevationM - intended);
			return bodyFaces.has(body) &&
				Number.isFinite(intended) &&
				near(offset, /* Exact arithmetic: Zero datum offset represents exact alignment. */ 0)
				? []
				: [failed('L1', [body, String(level)], 'Elevation misses its storey datum', offset)];
		}),
		...openings.flatMap(({ id, kind, rimM }) => {
			if (kind !== 'door') return [];
			const height = Math.min(...rimM.map((point) => point[2]));
			const intended = input.landings?.find(({ door }) => door === id)?.elevationM;
			if (input.landings && intended === undefined)
				return [failed('L1', [id], 'Door has no declared landing')];
			const offset =
				intended === undefined
					? Math.min(...elevations.map((datum) => Math.abs(height - datum)))
					: Math.abs(height - intended);
			return near(
				offset,
				/* Exact arithmetic: Zero threshold offset represents exact alignment. */ 0
			)
				? []
				: [failed('L1', [id], 'Door threshold misses its storey datum', offset)];
		})
	];
}
