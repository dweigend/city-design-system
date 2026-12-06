import type { Op } from '../../core/dataflow';
import { readClusters } from '../../domain/address-space';
import {
	moduleOccupancy,
	readModuleBodies,
	readPortRef,
	type ModulePort,
	type Occupancy
} from '../../domain/module-body';
import type { ArchitectureSite } from '../architecture-site';
import type { DockBearing } from '../architecture-structure';
import { readAxisCells, readAxisColumn } from './axis-fill';

const directions = ['-x', '+x', '-y', '+y'] as const;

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

/** Core body and attachments on an existing addressed vertical column. */
export type CoreDockParameters = Readonly<{
	id: string;
	column?: string;
	storeys: number;
	docks: readonly CoreAttachment[];
}>;

/** The stable level/direction address and its actual module socket. */
export type CoreDockPort = Readonly<{ level: number; direction: DockDirection; port: ModulePort }>;

type CoreInput = Readonly<{ site: ArchitectureSite; occupancy: Occupancy }>;
type CoreResult = Readonly<{
	occupancy: Occupancy;
	ports: readonly CoreDockPort[];
	docks: readonly DockBearing[];
}>;
const invalid = (message: string) => ({
	ok: false as const,
	code: 'invalid-dock' as const,
	message
});

function readCorePorts(site: ArchitectureSite, body: ReturnType<typeof readModuleBodies>[number]) {
	const sides = new Map<number, Map<DockDirection, ModulePort>>();
	for (const port of body.ports) {
		const level = site.space.cell(port.role.cell ?? '')?.level;
		if (level === undefined || port.role.facing !== 'side') continue;
		const [x, y] = port.frame.normal;
		// Axis-aligned faces have an exact zero perpendicular component in the box carrier.
		const direction = y === 0 ? (x < 0 ? '-x' : '+x') : x === 0 ? (y < 0 ? '-y' : '+y') : undefined;
		if (!direction) continue;
		const row = sides.get(level) ?? new Map<DockDirection, ModulePort>();
		row.set(direction, port);
		sides.set(level, row);
	}
	return [...sides.keys()]
		.sort((a, b) => a - b)
		.flatMap((level) =>
			directions.flatMap((direction) => {
				const port = sides.get(level)?.get(direction);
				return port ? [{ level, direction, port }] : [];
			})
		);
}

function readAttachment(
	site: ArchitectureSite,
	filled: Occupancy,
	dock: CoreAttachment,
	core: ModulePort
) {
	const cells = new Set<string>();
	for (const column of dock.columns) {
		const span = readAxisCells(site, column, dock.level, dock.level + dock.storeys);
		if (!span) return;
		for (const cell of span) cells.add(cell);
	}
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

function readCoreDock({ site, occupancy }: CoreInput, params: CoreDockParameters) {
	if (!params) return invalid('Expected core parameters');
	const column = readAxisColumn(site, params.column);
	if (
		!column ||
		typeof params.id !== 'string' ||
		!params.id.trim() ||
		!Number.isSafeInteger(params.storeys) ||
		params.storeys <= 0 ||
		params.storeys > column.levels ||
		!Array.isArray(params.docks)
	)
		return invalid(
			'Expected a box column with a core ID, positive in-range storeys and a dock list'
		);
	const owners = new Set(occupancy.values());
	const cells = readAxisCells(
		site,
		column.planCellId,
		/* Exact arithmetic: the ground storey is level zero. */ 0,
		params.storeys
	);
	if (
		!cells ||
		cells.length !== params.storeys ||
		owners.has(params.id) ||
		cells.some((cell) => occupancy.has(cell))
	)
		return invalid('Core overlaps existing occupancy or reuses a body ID');
	const ground = new Set(
		site.lattice.nodes.flatMap(({ id, groundContact }) => (groundContact ? [id] : []))
	);
	if (!cells.some((id) => site.space.cell(id)?.groundJoints.some((joint) => ground.has(joint))))
		return invalid('The vertical core needs a terrain bearing');
	const moduleSite = { ...site, rights: site.rights ?? [] };
	if (!moduleOccupancy.hasBuildingRights(moduleSite, cells))
		return invalid('Missing building rights for the vertical core');
	const [body] = readModuleBodies(moduleSite, new Map(cells.map((cell) => [cell, params.id])));
	const ports = readCorePorts(site, body);
	if (ports.length !== params.storeys * directions.length)
		return invalid('Expected four axis-aligned side ports on each core level');
	const filled = new Map(occupancy);
	for (const cell of cells) filled.set(cell, params.id);
	owners.add(params.id);
	const used = new Set<CoreDockPort>();
	const docks: DockBearing[] = [];
	for (const dock of params.docks as readonly CoreAttachment[]) {
		if (
			typeof dock?.id !== 'string' ||
			!dock.id.trim() ||
			owners.has(dock.id) ||
			!Number.isSafeInteger(dock.level) ||
			dock.level <= 0 ||
			!Number.isSafeInteger(dock.storeys) ||
			dock.storeys <= 0 ||
			!Number.isSafeInteger(dock.level + dock.storeys) ||
			!Array.isArray(dock.columns) ||
			!dock.columns.length
		)
			return invalid('Expected unique dock IDs and positive elevated dock masks');
		const socket = ports.find(
			({ level, direction }) => level === dock.level && direction === dock.direction
		);
		if (!socket || used.has(socket)) return invalid(`Missing or reused core port for ${dock.id}`);
		const attached = readAttachment(site, filled, dock, socket.port);
		if (!attached)
			return invalid(
				`Dock ${dock.id} needs a connected, permitted and unoccupied mask across its core port`
			);
		for (const [cell, owner] of attached.occupancy) filled.set(cell, owner);
		docks.push(attached.bearing);
		used.add(socket);
		owners.add(dock.id);
	}
	return { ok: true as const, value: { occupancy: filled, ports, docks } };
}

/** Builds a grounded axis along a box column with named level/direction sockets (FORM-5, FORM-8).
 * Only an elevated mask sharing the chosen side face can dock. Slabs reserve one level; boxes
 * may use several. The detached result uses existing cell and socket identities and no draws. */
export const coreDockOp = Object.freeze({
	id: 'core-dock' as const,
	version: '2',
	ports: { inputs: ['site', 'occupancy'], outputs: ['occupancy', 'ports', 'docks'] },
	portSpecs: {
		inputs: [
			{ name: 'site', kind: 'site' },
			{ name: 'occupancy', kind: 'occupancy' }
		],
		outputs: [
			{ name: 'occupancy', kind: 'occupancy' },
			{ name: 'ports', kind: 'core-ports' },
			{ name: 'docks', kind: 'dock-bearings' }
		]
	},
	run: readCoreDock
} satisfies Op<CoreInput, CoreResult, CoreDockParameters, 'invalid-dock'>);
