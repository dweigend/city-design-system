import { architectureConnections, type ConnectionLayout } from '../architecture-connections';
import { randomHouse } from '../../../config/architecture-growth';
import type { Random } from '../../core/random';
import { readClusters } from '../../domain/address-space';
import { readFoundationCaps, type Occupancy } from '../../domain/module-body';
import type { ConnectionSpec } from '../../domain/module-connection';
import type { ArchitectureSite } from '../architecture-site';
import { readUnsupportedModules } from '../architecture-structure';
import {
	createOccupiedSite,
	growAlongAxisOp,
	type GrowthParameters,
	type OccupancyEdits
} from '../architecture-graph';
import { resolveStudyStructure } from './study-execution';

type System = 'stack' | 'frame';

function readStructure(
	occupied: ReturnType<typeof createOccupiedSite>,
	{ placed, connections }: ConnectionLayout,
	system: System
) {
	const { structureSite: site, occupancy } = occupied;
	const { gravity, ...structure } = resolveStudyStructure(site, connections, system);
	return {
		...structure,
		system,
		placed,
		connections,
		occupancy,
		bodies: site.bodies,
		gravity
	};
}

function placeConnection(
	site: ReturnType<typeof createOccupiedSite>['connectionSite'],
	random: Random
) {
	if (random.number() >= randomHouse.placementChance) return;
	const { connections } = architectureConnections.connect(
		{ site, placed: [] },
		{ suggestions: true }
	);
	const passages = connections.filter(({ fit }) => fit.role === 'passage');
	const [chosen] = random.sample(passages.length ? passages : connections);
	if (!chosen) return { placed: [], connections };
	return architectureConnections.connect(
		{ site, placed: [], ends: chosen.spec.ends },
		{ suggestions: false }
	);
}

function readGrowth(
	site: ArchitectureSite,
	base: Occupancy,
	growth: GrowthParameters,
	edits?: OccupancyEdits
) {
	const grown = growAlongAxisOp.run({ site, occupancy: base, edits }, growth);
	if (!grown.ok) throw new RangeError(grown.message);
	return grown.value;
}

/** Validates the occupied bodies and evaluates the preferred bearing system and connections. */
export function readHouse(
	site: ArchitectureSite,
	state: Readonly<{ occupancy: Occupancy; counter: number }>,
	growth: GrowthParameters,
	view: Readonly<{ system: System; suggestions: boolean }>,
	random: Random
) {
	let base = state.occupancy;
	let edits: OccupancyEdits = new Map();
	const fill = readGrowth(site, base, growth);
	let occupied = createOccupiedSite({ site, occupancy: fill });

	// A rigid body must reach the ground through occupied material or its bearings.
	// In particular, a disconnected dock plate cannot stand on an otherwise empty frame.
	const stack = readStructure(occupied, { placed: [], connections: [] }, 'stack');
	const loose = readUnsupportedModules(stack.layout, stack.occupancy, stack.gravity);
	if (loose.size) {
		const supported = new Map([...fill].filter(([, owner]) => !loose.has(owner)));
		if (growth.steps)
			edits = new Map([...fill].flatMap(([cell]) => (supported.has(cell) ? [] : [[cell, null]])));
		else base = supported;
		occupied = createOccupiedSite({ site, occupancy: readGrowth(site, base, growth, edits) });
	}
	if (!occupied.occupancy.size) return;
	if (
		occupied.structureSite.bodies.some(
			({ cells }) => readClusters(site.space, () => true, cells).length !== 1
		)
	)
		return;
	const attempt = placeConnection(occupied.connectionSite, random);
	const placed: readonly ConnectionSpec[] = attempt?.placed ?? [];
	const connections =
		attempt && !placed.length && view.suggestions && !attempt.connections.length
			? attempt
			: architectureConnections.connect({ site: occupied.connectionSite, placed }, view);
	// Tree caps transfer load at points. The frame makes that load path visible (FORM-8).
	const pointBearing = [...readFoundationCaps(occupied.structureSite.site)].some(
		([upper, lower]) =>
			occupied.occupancy.has(upper) && lower.some((cell) => occupied.occupancy.has(cell))
	);
	const system = pointBearing ? 'frame' : view.system;
	const preferred =
		!loose.size &&
		system === 'stack' &&
		!connections.connections.length &&
		!connections.placed.length
			? stack
			: readStructure(occupied, connections, system);
	const supported = (result: typeof preferred) =>
		result.foundations.length && result.gravity.unsupported.length === 0;
	if (supported(preferred)) return { base, edits, growth, run: preferred, counter: state.counter };
	if (pointBearing) return;
	const run = readStructure(occupied, connections, system === 'stack' ? 'frame' : 'stack');
	if (supported(run)) return { base, edits, growth, run, counter: state.counter };
}
