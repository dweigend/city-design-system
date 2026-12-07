import type { Vec3 } from '../../core/geometry';
import type { Part, PlaceableObject } from '../../core/object';
import type { CellRef } from '../../domain/address-space';
import type { GravityResult } from '../../domain/structure';
import { readModuleBodies, type ModuleBody, type Occupancy } from '../../domain/module-body';
import type { ConnectionSpec, FittedConnection } from '../../domain/module-connection';
import {
	bearOp,
	connectOp,
	createOccupiedSite,
	graphDefaults,
	gravityOp,
	growAlongAxisOp,
	type BearResult,
	type BodyModelGeometry,
	type GrowthParameters,
	type OccupancyEdits
} from '../architecture-graph';
import type { ArchitectureSite } from '../architecture-site';
import type { StructureSite } from '../architecture-structure';

/** The resolved model and load case shared by graph studies and their projections. */
export type StudyResult = Readonly<{
	site: ArchitectureSite;
	occupancy: Occupancy;
	bodies: readonly ModuleBody[];
	placed: readonly ConnectionSpec[];
	connections: readonly FittedConnection[];
	foundations: readonly Part[];
	layout: BearResult['layout'];
	graph: BearResult['graph'];
	loads: BearResult['loads'];
	transfers?: BearResult['transfers'];
	dockContacts?: BearResult['dockContacts'];
	gravity: GravityResult;
	geometry?: BodyModelGeometry;
	stair?: PlaceableObject;
	route?: readonly Vec3[];
	loadGraph?: BearResult['graph'];
	graphNodes?: Readonly<Record<string, unknown>>;
}>;

type StudySettings = Readonly<{ system: string; suggestions: boolean }>;

const bodySnapshots = new WeakMap<readonly ModuleBody[], readonly ModuleBody[]>();

function freezeBodyData(value: unknown) {
	if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return;
	Object.freeze(value);
	for (const child of Object.values(value)) freezeBodyData(child);
}

function readBodySnapshot(bodies: readonly ModuleBody[]) {
	const prior = bodySnapshots.get(bodies);
	if (prior) return prior;
	// Body patches can borrow arrays from the address space. Freeze a detached copy once.
	const snapshot = structuredClone(bodies);
	freezeBodyData(snapshot);
	bodySnapshots.set(bodies, snapshot);
	return snapshot;
}

/** Runs canonical growth and shares its occupied bodies with the projection. The caller can
 * supply bodies from the same site when growth, edits and basements leave occupancy intact. */
export function readCanonicalOccupied(
	site: ArchitectureSite,
	occupancy: Occupancy,
	edits: OccupancyEdits,
	steps: number,
	presetBodies?: readonly ModuleBody[],
	growth: Omit<GrowthParameters, 'steps'> = { branchStoreys: graphDefaults.growthBranchStoreys }
) {
	const grown = growAlongAxisOp.run({ site, occupancy, edits }, { ...growth, steps });
	return grown.ok
		? { site, ...createOccupiedSite({ site, occupancy: grown.value }, presetBodies) }
		: undefined;
}

/** Resolves the canonical bearing and gravity stages over already fitted connections. */
export function resolveStudyStructure(
	site: StructureSite,
	connections: readonly FittedConnection[],
	system: string
) {
	const bearing = bearOp.run({ site, connections }, { system });
	if (!bearing.ok) throw new RangeError(bearing.message);
	return { ...bearing.value, gravity: gravityOp.run(bearing.value).value };
}

/** Resolves the canonical pipeline after addressing and occupancy, reusing prepared bodies.
 * Returns detached occupancy, placements and foundations with a shared immutable body snapshot. */
export function readOccupiedStudy(
	{ site, structureSite }: Readonly<{ site: ArchitectureSite; structureSite: StructureSite }>,
	placed: readonly ConnectionSpec[],
	{ system, suggestions }: StudySettings
): StudyResult & Readonly<{ occupancy: Map<CellRef, string> }> {
	const bodies = readBodySnapshot(structureSite.bodies);
	const occupied = { ...structureSite, bodies };
	const fitted = connectOp.run(
		{ site: occupied, placed: structuredClone(placed) },
		{ suggestions }
	);
	if (!fitted.ok) throw new RangeError(fitted.message);
	const structure = resolveStudyStructure(occupied, fitted.value.connections, system);
	return {
		...structure,
		...fitted.value,
		site,
		occupancy: new Map(occupied.occupancy),
		foundations: structuredClone(structure.foundations),
		bodies
	};
}

/** Evaluates an already addressed, already founded specimen through the canonical downstream stages. */
export function readAddressedStudy(
	site: ArchitectureSite,
	{ occupancy, placed }: Readonly<{ occupancy: Occupancy; placed: readonly ConnectionSpec[] }>,
	view: StudySettings
): StudyResult {
	const moduleSite = { ...site, rights: site.rights ?? [] };
	const bodies = readModuleBodies(moduleSite, occupancy);
	return readOccupiedStudy(
		{ site, structureSite: { site: moduleSite, occupancy, bodies } },
		placed,
		view
	);
}
