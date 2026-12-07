import { defaults } from '../../../config/structure';
import { runGravity, type JointLoad } from './gravity';
import { createMemberGraph, readMemberSection } from './graph';

const tieId = 'bottom-tie';
const section = 'heavy';

// Fixed 6–8–10 geometry for the symmetric, pin-jointed example.
const halfSpanM = 6;
const riseM = 8;
const crown = 'crown';
const graph = createMemberGraph({
	joints: [
		{ id: 'west', position: [-halfSpanM, 0, 0], support: 'pinned' },
		{ id: 'east', position: [halfSpanM, 0, 0], support: 'pinned' },
		{ id: crown, position: [0, 0, riseM], support: 'free' }
	],
	members: [
		{ id: 'west-rafter', from: 'west', to: crown, role: 'brace', section },
		{ id: 'east-rafter', from: 'east', to: crown, role: 'brace', section },
		{ id: tieId, from: 'west', to: 'east', role: 'beam', section }
	]
});
const loads: readonly JointLoad[] = Object.freeze([Object.freeze({ joint: crown, forceKN: 1600 })]);
const { areaM2 } = readMemberSection(graph, section);

/** A symmetric pin-jointed truss with a central downward load and a horizontal tie. */
export function buildTiedTrussExample() {
	return {
		graph,
		loads,
		tieId,
		/** Balances the equal and opposite horizontal rafter thrusts with the bottom tie. */
		analyze(loads: readonly JointLoad[]) {
			const result = runGravity(graph, loads);
			const crownLoad = loads.find(({ joint }) => joint === crown)?.forceKN ?? 0;
			const tieKN = (crownLoad / 2 / riseM) * halfSpanM;
			return {
				...result,
				members: result.members.map((member) =>
					member.id === tieId && tieKN > 0
						? {
								...member,
								axialKN: tieKN,
								utilization: tieKN / (areaM2 * defaults.nominalStressKPa)
							}
						: member
				)
			};
		}
	};
}
