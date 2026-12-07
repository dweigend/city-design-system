import type { Op } from '../../core/dataflow';
import { moduleOccupancy, readModuleBodies, type Occupancy } from '../../domain/module-body';
import type { ArchitectureSite } from '../architecture-site';
import type { DockBearing } from '../architecture-structure';
import { readAxisCells, readAxisColumn } from './axis-fill';
import {
	directions,
	hasTerrainBearing,
	readCorePorts,
	readAttachment,
	validDock,
	validCoreParams,
	type CoreAttachment,
	type CoreDockPort
} from './dock-mask';

export type { DockDirection, CoreAttachment, CoreDockPort } from './dock-mask';

/** Core body and attachments on an existing addressed vertical column. */
export type CoreDockParameters = Readonly<{
	id: string;
	column?: string;
	storeys: number;
	docks: readonly CoreAttachment[];
}>;

type CoreInput = Readonly<{ site: ArchitectureSite; occupancy: Occupancy }>;
type CoreResult = Readonly<{
	occupancy: Occupancy;
	ports: readonly CoreDockPort[];
	docks: readonly DockBearing[];
	belowGrade: Occupancy;
}>;
const invalid = (message: string) => ({
	ok: false as const,
	code: 'invalid-dock' as const,
	message
});

function hasCoreMask(
	cells: readonly string[] | undefined,
	count: number,
	occupancy: Occupancy
): cells is readonly string[] {
	return Boolean(cells && cells.length === count && !cells.some((cell) => occupancy.has(cell)));
}

function readCoreMask({ site, occupancy }: CoreInput, params: CoreDockParameters) {
	if (!params) return invalid('Expected core parameters');
	const column = readAxisColumn(site, params.column);
	if (!column || !validCoreParams(params, column.levels))
		return invalid(
			'Expected a box column with a core ID, positive in-range storeys and a dock list'
		);
	const owners = new Set(occupancy.values());
	const startLevel = site.lattice.basementLevel ?? 0;
	const cells = readAxisCells(site, column.planCellId, startLevel, params.storeys);
	if (!hasCoreMask(cells, params.storeys - startLevel, occupancy) || owners.has(params.id))
		return invalid('Core overlaps existing occupancy or reuses a body ID');
	if (!hasTerrainBearing(site, cells)) return invalid('The vertical core needs a terrain bearing');
	const moduleSite = { ...site, rights: site.rights ?? [] };
	if (!moduleOccupancy.hasBuildingRights(moduleSite, cells))
		return invalid('Missing building rights for the vertical core');
	const coreCells = cells.map((cell) => [cell, params.id] as const);
	const [body] = readModuleBodies(moduleSite, new Map(coreCells));
	const ports = readCorePorts(site, body);

	const filled = new Map([...occupancy, ...coreCells]);
	owners.add(params.id);
	return { ok: true as const, filled, ports, owners, startLevel };
}

function readCoreDock(input: CoreInput, params: CoreDockParameters) {
	const core = readCoreMask(input, params);
	if (!core.ok) return core;
	const { filled, ports, owners, startLevel } = core;
	if (ports.length !== (params.storeys - startLevel) * directions.length)
		return invalid('Expected four axis-aligned side ports on each core level');
	const { site } = input;
	const used = new Set<CoreDockPort>();
	const docks: DockBearing[] = [];
	for (const dock of params.docks) {
		if (!validDock(dock, startLevel, owners))
			return invalid('Expected unique dock IDs and in-range dock masks');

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
	const belowGrade = new Map(
		[...filled].filter(([id]) => !input.occupancy.has(id) && (site.space.cell(id)?.depth ?? 0) > 0)
	);
	return { ok: true as const, value: { occupancy: filled, ports, docks, belowGrade } };
}

/** Builds a grounded axis along a box column with named level/direction sockets (FORM-5, FORM-8).
 * An elevated or underground mask sharing a chosen side face can dock. The detached result uses existing cell and socket identities and no draws. */
export const coreDockOp = Object.freeze({
	id: 'core-dock' as const,
	version: '3',
	ports: { inputs: ['site', 'occupancy'], outputs: ['occupancy', 'ports', 'docks', 'belowGrade'] },
	portSpecs: {
		inputs: [
			{ name: 'site', kind: 'site' },
			{ name: 'occupancy', kind: 'occupancy' }
		],
		outputs: [
			{ name: 'occupancy', kind: 'occupancy' },
			{ name: 'ports', kind: 'core-ports' },
			{ name: 'docks', kind: 'dock-bearings' },
			{ name: 'belowGrade', kind: 'occupancy' }
		]
	},
	run: readCoreDock
} satisfies Op<CoreInput, CoreResult, CoreDockParameters, 'invalid-dock'>);
