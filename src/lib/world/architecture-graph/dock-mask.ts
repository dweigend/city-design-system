import { readClusters } from '../../domain/address-space';
import {
	moduleOccupancy,
	readModuleBodies,
	readPortRef,
	type ModuleBody,
	type ModulePort,
	type Occupancy
} from '../../domain/module-body';
import type { ArchitectureSite } from '../architecture-site';
import { readAxisCells } from './axis-fill';

export const directions = ['-x', '+x', '-y', '+y'] as const;

/** A world-axis direction of a side port on the core's box column. */
export type DockDirection = (typeof directions)[number];

/** An independently addressed cantilever. Its column mask starts across the selected core port. */
export type CoreAttachment = Readonly<{
	id: string;
	level: number;
	direction: DockDirection;
	storeys: number;
	columns: readonly string[];
}>;

/** The stable level/direction address and its actual module socket. */
export type CoreDockPort = Readonly<{ level: number; direction: DockDirection; port: ModulePort }>;

function validDockMask({ level, storeys, columns }: CoreAttachment, lowest: number) {
	return (
		Number.isSafeInteger(level) &&
		level !== 0 &&
		level >= lowest &&
		Number.isSafeInteger(storeys) &&
		storeys > 0 &&
		Number.isSafeInteger(level + storeys) &&
		Array.isArray(columns) &&
		columns.length > 0
	);
}

export function validDock(dock: CoreAttachment, lowest: number, owners: ReadonlySet<string>) {
	return (
		typeof dock?.id === 'string' &&
		dock.id.trim() &&
		!owners.has(dock.id) &&
		validDockMask(dock, lowest)
	);
}

export function validCoreParams(
	{ id, storeys, docks }: { id: string; storeys: number; docks: readonly CoreAttachment[] },
	levels: number
) {
	return (
		typeof id === 'string' &&
		id.trim() &&
		Number.isSafeInteger(storeys) &&
		storeys > 0 &&
		storeys <= levels &&
		Array.isArray(docks)
	);
}

export function hasTerrainBearing(site: ArchitectureSite, cells: readonly string[]) {
	const terrain = new Set(
		site.lattice.nodes.flatMap(({ id, groundContact }) => (groundContact ? [id] : []))
	);
	return cells.some((id) => site.space.cell(id)?.groundJoints.some((joint) => terrain.has(joint)));
}

function readDirection([x, y]: ModulePort['frame']['normal']): DockDirection | undefined {
	// Axis-aligned faces have an exact zero perpendicular component in the box carrier.
	if (y === 0) return x < 0 ? '-x' : '+x';
	if (x === 0) return y < 0 ? '-y' : '+y';
}

export function readCorePorts(site: ArchitectureSite, body: ModuleBody): CoreDockPort[] {
	const ports = body.ports.flatMap((port) => {
		const level = site.space.cell(port.role.cell ?? '')?.level;
		const direction = readDirection(port.frame.normal);
		return level !== undefined && port.role.facing === 'side' && direction
			? [{ level, direction, port }]
			: [];
	});
	const levels = Map.groupBy(ports, ({ level }) => level);
	return [...levels]
		.sort(([a], [b]) => a - b)
		.flatMap(([, ports]) =>
			directions.flatMap(
				(direction) => ports.findLast((port) => port.direction === direction) ?? []
			)
		);
}

function readAttachmentCells(site: ArchitectureSite, dock: CoreAttachment) {
	const cells = new Set<string>();
	for (const column of dock.columns) {
		const span = readAxisCells(site, column, dock.level, dock.level + dock.storeys);
		if (!span) return;
		for (const cell of span) cells.add(cell);
	}
	return cells;
}

export function readAttachment(
	site: ArchitectureSite,
	filled: Occupancy,
	dock: CoreAttachment,
	core: ModulePort
) {
	const cells = readAttachmentCells(site, dock);
	if (!cells) return;
	const across = core.role.across;
	const moduleSite = { ...site, rights: site.rights ?? [] };
	if (
		across === null ||
		!cells.has(across) ||
		[...cells].some((cell) => filled.has(cell)) ||
		readClusters(site.space, () => true, cells).length !== 1 ||
		!moduleOccupancy.hasBuildingRights(moduleSite, cells)
	)
		return;
	const occupancy = new Map([...cells].map((cell) => [cell, dock.id]));
	const [body] = readModuleBodies(moduleSite, occupancy);
	const port = body.ports.find(
		({ role }) => role.cell === across && role.across === core.role.cell
	);
	if (port)
		return {
			occupancy,
			bearing: { id: dock.id, core: readPortRef(core), port: readPortRef(port) }
		};
}
