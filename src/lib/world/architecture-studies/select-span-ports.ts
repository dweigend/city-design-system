import type { Op } from '../../core/dataflow';
import { readPortRef, type ModuleBody } from '../../domain/module-body';
import type { SpanParameters } from '../../domain/module-connection';
import { readSpanCandidate } from '../architecture-connections';
import type { BodyState } from '../architecture-graph';
import type { SelectedStudySpan, StudySpan } from './study-recipe';

function readEnds(bodies: readonly ModuleBody[], mode: SpanParameters['mode'], maxSpanM: number) {
	const portTowards = (id: string, direction: number) =>
		bodies
			.find((body) => body.id === id)
			?.ports.filter(({ role }) => role.facing === 'side')
			.toSorted((a, b) => direction * (b.frame.normal[0] - a.frame.normal[0]))[0];
	const eastward = /* Exact arithmetic: positive X. */ 1;
	const west = portTowards('west', eastward);
	const east = portTowards('east', -eastward);
	if (!west || !east) throw new RangeError('Study requires two opposing sockets');
	// Try the AIR-style search on the two intended wings. Keep their authored pair when it
	// fails so the graph can publish the clearance reason alongside the blocked ensemble.
	const sidePorts = bodies
		.filter(({ id }) => id === 'west' || id === 'east')
		.flatMap(({ ports }) => ports.filter(({ role }) => role.facing === 'side'));
	const search = readSpanCandidate(
		sidePorts,
		mode,
		bodies.map(({ id, patches }) => ({
			body: id,
			facesM: patches.map(({ inset }) => inset)
		})),
		maxSpanM
	);
	return search ?? ({ mode, maxSpanM, ends: [readPortRef(west), readPortRef(east)] } as const);
}

type Parameters = { version: 'body-model/1' };
export const selectSpanPortsOp = {
	id: 'select-span-ports' as const,
	version: '2',
	ports: { inputs: ['state', 'spanSettings'], outputs: ['span'] },
	portSpecs: {
		inputs: [
			{ name: 'state', kind: 'body-state' },
			{ name: 'spanSettings', kind: 'study-span' }
		],
		outputs: [{ name: 'span', kind: 'span-parameters' }]
	},
	run({ state, spanSettings }, params) {
		if (params?.version !== 'body-model/1')
			return {
				ok: false,
				code: 'invalid-parameters',
				message: 'Expected versioned span selection parameters'
			};
		const { mode, maxSpanM } = spanSettings;
		if (mode === 'off')
			return {
				ok: false,
				code: 'invalid-parameters',
				message: 'Omit span selection and placement when the mode is off'
			};
		try {
			return { ok: true, value: readEnds(state.bodies, mode, maxSpanM) };
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			return { ok: false, code: 'span-selection', message: error.message };
		}
	}
} satisfies Op<
	Readonly<{ state: BodyState; spanSettings: StudySpan }>,
	SelectedStudySpan,
	Parameters
>;
