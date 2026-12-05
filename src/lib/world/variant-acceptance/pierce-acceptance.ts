import type { AcceptanceInput, PresenceOperation } from './types';
import { readPierceStudy, readStudyInsertId, type PierceStudyParams } from '../architecture-graph';
import { shellStudyBody as shellId } from '../architecture-graph';

const datum = /* Exact arithmetic: origin of the level site. */ 0;

/** Supplies the core, its shell, the guests and their pocket, cut and leg evidence to variant
 * acceptance: one shell, one sink per guest inside and one pierce per guest through the shell. */
export function generate(seed: number, params: PierceStudyParams): AcceptanceInput {
	const study = readPierceStudy(seed, params);
	const {
		geometry,
		bearing,
		gravity,
		bodies,
		occupancy,
		frame,
		revision,
		shell,
		layout,
		selection
	} = study;
	const legs = geometry.links.filter(({ role }) => role === 'support');
	const cut = geometry.sinkSolids ?? [];
	const measured = new Set(cut.map(({ body }) => body));
	const operations: PresenceOperation[] = [
		{ id: shellId, kind: 'shell', body: shellId, core: shell.core },
		...(layout.inserts ?? []).map((insert) => ({
			...insert,
			id: readStudyInsertId(insert.guest),
			kind: 'insert-intent' as const,
			shell: shellId
		})),
		...(selection === 'rule' || selection === 'off' || params.marked !== undefined
			? [
					{
						id: 'pierce-selection',
						kind: 'pierce-policy' as const,
						required: selection === 'rule' || (selection === 'marked' && !!params.marked?.length),
						guests: selection === 'marked' ? params.marked : undefined
					}
				]
			: [])
	];
	return {
		geometry,
		revision,
		gravity,
		storeysM: { 0: datum },
		frames: [{ ...frame, version: 'body-model/1' }],
		solids: [
			...cut,
			...bodies
				.filter(({ id }) => !measured.has(id))
				.map(({ id, patches }) => ({ body: id, facesM: patches.map(({ inset }) => inset) })),
			...(geometry.shellSolids ?? []),
			...(geometry.spanSolids ?? [])
		],
		operations,
		bear: {
			graph: bearing.graph,
			bodyJoints: Object.fromEntries<readonly string[]>([
				...bodies.map(
					({ id }) =>
						[
							id,
							[
								...new Set(
									[...occupancy].flatMap(([cell, body]) =>
										body === id ? (bearing.layout.cellJoints.get(cell) ?? []) : []
									)
								)
							]
						] as const
				),
				[shellId, legs.map(({ id }) => `${id}/seat`)] as const,
				...legs.map(({ id }) => [id, [`${id}/seat`, `${id}/foot`]] as const)
			]),
			foundationJoints: bearing.graph.joints
				.filter(({ support }) => support !== 'free')
				.map(({ id }) => id)
		}
	};
}
