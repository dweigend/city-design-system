import { readTectonicPilot } from './tectonic-pilot';
import { readTectonicPresence } from './tectonic-presence';
import { readTectonicLandings, type TectonicEvidenceRun as Run } from './tectonic-landings';
import { required } from '../../core/invariant';
import { readModuleBodies, type ModuleBody } from '../../domain/module-body';
import {
	buildTestHouse,
	buildThreeScale,
	type TestHouseId,
	type TestHouseParameters
} from '../architecture-studies';
import { readStudyBearings, readSupportJoints } from './study-bearings';
import type { AcceptanceInput, AcceptanceSolid } from './types';

function bodyMaterial(body: ModuleBody, run: Run): AcceptanceSolid[] {
	const { id, physical, cells, patches } = body;
	if (physical) return physical.pieces.map((facesM) => ({ body: id, facesM }));
	if (cells.length <= 1) return [{ body: id, facesM: patches.map(({ inset }) => inset) }];
	return cells.map((id) => ({
		body: body.id,
		facesM: required(run.site.space.cell(id), id).faces.map(({ loop }) => loop)
	}));
}

function readSolids(run: Run) {
	const { geometry, bodies } = run;
	const cut = geometry.sinkSolids ?? [];
	const physical = new Set(bodies.filter(({ physical }) => physical).map(({ id }) => id));
	const boxCuts = cut.filter(({ body }) => !physical.has(body));
	const cutIds = new Set(boxCuts.map(({ body }) => body));
	return [
		...boxCuts,
		...bodies.filter(({ id }) => !cutIds.has(id)).flatMap((body) => bodyMaterial(body, run)),
		...(geometry.shellSolids ?? []),
		...(geometry.spanSolids ?? [])
	];
}

function resolveJoints(run: Run) {
	const { geometry, bearing, bodies, occupancy } = run;
	const attachments: (readonly [string, readonly string[]])[] = bodies
		.filter(({ physical }) => physical?.free)
		.map(({ id }) => [id, [`body/${id}`]]);
	const physical = new Map(
		(geometry.physicalBearings ?? []).map(({ id, seat }) => [id, seat.module])
	);
	const legSeats = new Map<string, string[]>();
	for (const link of geometry.links.filter(({ role }) => role === 'support')) {
		const attached = physical.get(link.id);
		attachments.push(attached ? [link.id, [`body/${attached}`]] : readSupportJoints(link));
		const [seat] = link.ends;
		if (link.id.startsWith(`${seat.module}/leg/`)) {
			const seats = legSeats.get(seat.module) ?? [];
			seats.push(`${link.id}/seat`);
			legSeats.set(seat.module, seats);
		}
	}
	for (const [body, joints] of legSeats) attachments.push([body, joints]);
	for (const { id, bearings } of geometry.spanBearings ?? [])
		attachments.push([id, bearings.map(({ joint }) => joint)]);
	return readStudyBearings(bearing, bodies, occupancy, attachments);
}

function readEvidence(run: Run, recipe: string, id?: TestHouseId): AcceptanceInput {
	const { geometry, gravity, site, occupancy } = run;
	const rejected = geometry.spanRejections?.[0];
	if (rejected) throw new RangeError(rejected.reason);
	const nominal = readModuleBodies({ ...site, rights: site.rights ?? [] }, occupancy);
	const { stairs, ...landings } = readTectonicLandings(run);
	const pilot =
		id && 'pipelineDoc' in run ? readTectonicPilot(id, run, landings.geometry, stairs) : {};
	const freeNumbers = /* Exact arithmetic: catalogue recipe dimensions come from configuration. */ 0;
	return {
		...landings,
		...pilot,
		...(id && { freeNumbers }),
		revision: { recipe, config: 'tectonic-studies/1' },
		hostBoundaries: nominal.flatMap(({ id, patches }) =>
			patches.map(({ id: face, inset }) => ({ face: { body: id, face }, outerM: inset }))
		),
		gravity,
		bear: resolveJoints(run),
		solids: readSolids(run),
		operations: readTectonicPresence('pipelineDoc' in run ? run.pipelineDoc : run.doc, geometry)
	};
}

export function readTestHouseEvidence(
	seed: number,
	{ id, ...params }: TestHouseParameters & { id: TestHouseId }
) {
	return readEvidence(buildTestHouse(seed, { id, ...params }), `tectonic-house/${id}/1`, id);
}

export function readThreeScaleEvidence(
	seed: number,
	params: Parameters<typeof buildThreeScale>[1]
) {
	return readEvidence(buildThreeScale(seed, params), `three-scale/${params.scale}/1`);
}
