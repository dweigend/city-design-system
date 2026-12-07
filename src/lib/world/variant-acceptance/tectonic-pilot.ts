import { defaults } from '../../../config/tectonic-studies';
import { required } from '../../core/invariant';
import { encodeKey } from '../../core/ref';
import { readBasinDimensions } from '../../domain/module-body';
import { frontRank, portalRibs, westRank, type TestHouseId } from '../architecture-studies';
import type { BodyModelNode } from '../architecture-graph';
import type { TectonicEvidenceRun } from './tectonic-landings';
import type { AcceptanceInput, PilotRelations } from './types';

const xAxis = /* Exact arithmetic: X coordinate index. */ 0;
const zero = /* Exact arithmetic: No displacement on this axis. */ 0;
const half = /* Exact arithmetic: midpoint factor. */ 0.5;
type Geometry = AcceptanceInput['geometry'];
type HouseRun = Extract<TectonicEvidenceRun, { pipelineDoc: unknown }>;

function readOpeningId(geometry: Geometry, operation: string) {
	return required(
		geometry.openings.find(({ group }) => group === operation),
		operation
	).id;
}

function readHallPilot(run: HouseRun, geometry: Geometry) {
	const tower = westRank.map((id) => readOpeningId(geometry, id));
	const front = frontRank.map((id) => readOpeningId(geometry, id));
	const hall = required(
		(run.pipelineDoc.nodes as readonly BodyModelNode[]).find(
			(node): node is Extract<BodyModelNode, { op: 'body-free' }> =>
				node.id === 'studio-hall' && node.op === 'body-free'
		),
		'authored studio bay'
	);
	const pilotRelations: PilotRelations = {
		glazing: [
			{
				id: readOpeningId(geometry, 'studio-glazing-bay'),
				axis: xAxis,
				centerM: hall.params.originM[0] + hall.params.sizeM[0] * half,
				jambM: defaults.pilotJambM
			}
		],
		ranks: [{ a: tower, b: front, pitchM: defaults.pilotPortholePitchM }],
		slots: [
			{
				sill: readOpeningId(geometry, 'tower-slot'),
				crown: required(tower.at(-1), 'upper west porthole'),
				slit: readOpeningId(geometry, 'hall-slit'),
				axis: xAxis,
				jambM: defaults.pilotJambM
			}
		]
	};
	return {
		pilotRelations,
		repeatingGroups: [
			{ id: 'west-porthole-rank', openings: tower },
			{ id: 'front-porthole-rank', openings: front }
		],
		repeatingBodies: [
			{
				id: 'canopy-ribs',
				bodies: portalRibs,
				stepM: [zero, defaults.moduleM * half, zero] as const
			}
		]
	};
}

function readBasinPilot(run: HouseRun, geometry: Geometry): PilotRelations {
	const [opening] = geometry.openings;
	const body = required(
		run.bodies.find(({ id }) => id === opening.host.body),
		'roof basin'
	);
	const { depthM } = readBasinDimensions(required(body.passport, body.id), opening.group);
	const datumM = run.addressSpace.sizing.datumZ + run.storeyM;
	const cut = encodeKey([opening.group, body.id, 'top']);
	return {
		trays: [
			{
				opening: opening.id,
				floor: { body: body.id, face: encodeKey([cut, 'cut-face', String(opening.rimM.length)]) },
				crest: { body: body.id, face: 'top' },
				datumM,
				floorM: datumM - depthM,
				rimM: defaults.basinLiningM
			}
		]
	};
}

export function readTectonicPilot(
	id: TestHouseId,
	run: HouseRun,
	geometry: Geometry,
	stairs: PilotRelations['stairs']
): Partial<AcceptanceInput> {
	switch (id) {
		case 'th-18':
			return readHallPilot(run, geometry);
		case 'th-15':
			return {
				pilotRelations: {
					jambs: [
						{
							door: readOpeningId(geometry, 'calibrated-inner-entry'),
							loggia: readOpeningId(geometry, 'inner-loggia'),
							axis: xAxis,
							offsetM: defaults.pilotJambM
						}
					]
				}
			};
		case 'th-14':
		case 'th-24':
		case 'th-26':
			return {
				pilotRelations: {
					stairs: required(stairs?.length ? stairs : undefined, 'ground-to-threshold stair')
				}
			};
		case 'th-23':
			return { pilotRelations: readBasinPilot(run, geometry) };
		case 'th-10':
			return {
				dimensionStock: ['replaceable-unit-west-pier', 'replaceable-unit-east-pier'].map(
					(body) => ({
						body,
						axis: xAxis,
						spanM: defaults.moduleM
					})
				)
			};
		default:
			return {};
	}
}
