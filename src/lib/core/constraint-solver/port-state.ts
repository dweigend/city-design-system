import type { CompiledGrammar } from './grammar';
import type { PortState } from './port-input';

export function restorePorts(saved: PortState, grammar: CompiledGrammar): PortState {
	const frontier = saved.frontier.map((port) => Object.freeze({ ...port }));
	const frontierById = new Map(frontier.map((port) => [port.id, port]));
	return {
		...saved,
		frontier,
		placements: saved.placements.map(({ from, to, index }) =>
			Object.freeze({
				from: Object.freeze({ ...from }),
				to: grammar.readPort(to).reference,
				index
			})
		),
		eligible: saved.eligible.map(({ candidate, score }) => {
			const from = frontierById.get(candidate.from.id);
			if (!from) throw new TypeError('Expected an eligible port on the saved frontier');
			return {
				candidate: Object.freeze({ from, to: grammar.readPort(candidate.to).reference }),
				score
			};
		})
	};
}
