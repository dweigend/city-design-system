/** Module: Adapts city lattices to structural graphs and gravity loads. */
import { defaults } from '../../../config/city-structure';
import { defineParams } from '../../core/params';
import { required } from '../../core/invariant';
import { levelHeight, type CityLattice, type LatticePoint } from '../../domain/city-volume';
import { createMemberGraph } from '../../domain/structure';
import { tributaryForces } from './loads';
import { isPrimaryEdge, shellEdges } from './shell';

/** Density and shell selection settings, including units and reasons. */
export { settings as cityStructureSettings } from '../../../config/city-structure';

const [min, nominal, max, step] = defaults.loadIntensityPercent;
/** Scales the demo gravity case as a share of nominal, with bounded steps in percent. */
export const structureLoadParams = defineParams({
	intensity: { label: 'Load intensity (%)', unit: '%', min, max, default: nominal, step }
});

/** Reads beam, column or brace from the edge rank, ground contacts and endpoint direction. */
export function readLatticeMemberRole(
	{ rank }: CityLattice['edges'][number],
	start: LatticePoint,
	end: LatticePoint
): 'beam' | 'column' | 'brace' {
	const a = start.position;
	const b = end.position;
	const rise = Math.abs(b[2] - a[2]);
	if (
		rank === 'chord' ||
		(start.groundContact === true && end.groundContact === true) ||
		rise === 0
	)
		return 'beam';
	const run = Math.hypot(b[0] - a[0], b[1] - a[1]);
	return run <= defaults.uprightRunPerRise * rise ? 'column' : 'brace';
}

/** Adapts each lattice joint and edge once, keeping their IDs. Ground contacts are pinned.
 * Exposed solid edges carry the primary frame. Loads in kN come from the same lattice solids.
 * Returns a detached frozen graph and load list. Invalid graph geometry throws RangeError. */
export function createCityStructure(
	lattice: CityLattice,
	datumZ: number,
	levelHeightM = levelHeight
) {
	if (!Number.isFinite(datumZ)) throw new RangeError('Expected a finite structural datum');
	const nodes = new Map(lattice.nodes.map((node) => [node.id, node]));
	const shell = shellEdges(lattice, nodes);
	const graph = createMemberGraph({
		joints: lattice.nodes.map(({ id, position, groundContact }) => ({
			id,
			position,
			support: groundContact ? 'pinned' : 'free'
		})),
		members: lattice.edges.map((edge) => {
			const { id, from, to } = edge;
			const a = required(nodes.get(from), 'member joint');
			const b = required(nodes.get(to), 'member joint');
			const role = readLatticeMemberRole(edge, a, b);
			const primary = isPrimaryEdge(shell.get(id), role, a.position[2], datumZ, levelHeightM);
			return { id, from, to, role, primary, section: primary ? 'heavy' : 'light' };
		})
	});
	return Object.freeze({ graph, loads: Object.freeze(tributaryForces(lattice, nodes)) });
}

/** Selects a connected study area from the supplied city columns. */
export { readStructureQuarter } from './quarter';
