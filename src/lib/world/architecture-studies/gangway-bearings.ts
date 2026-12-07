import {
	defaults as studyDefaults,
	frameStudyDefaults as defaults
} from '../../../config/module-study';
import type { Op } from '../../core/dataflow';
import {
	displacement,
	length as measureLength,
	scaled,
	sum,
	unitVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import type { Part } from '../../core/object';
import { encodeKey } from '../../core/ref';
import { readLoopCenter } from '../../domain/address-space';
import { readSpanLoft, type FittedConnection } from '../../domain/module-connection';
import type { StructureSite } from '../architecture-structure';
import { readSolidOverlap } from '../architecture-graph';
import type { BodyModelGeometry } from '../architecture-graph';

const datum = /* Exact arithmetic: flat site datum in metres. */ 0;
const one = /* Exact arithmetic: unit direction. */ 1;
const half = /* Exact arithmetic: midpoint weight. */ 0.5;
/** Whether the raised deck is carried by end seats instead of the study podium. */
export function readGangwayRaised({ spec, fit }: FittedConnection) {
	return (
		spec.kind === 'gangway' &&
		Math.min(...fit.from.map((point) => point[2])) > datum + defaults.frameStudyStoreyM * half
	);
}

function readEndBearing(
	id: string,
	end: string,
	loop: readonly Vec3[],
	other: readonly Vec3[],
	lower: string
) {
	const underside = Math.min(...loop.map((point) => point[2]));
	const [first, last] = loop.filter((point) => point[2] === underside);
	const center = readLoopCenter(loop);
	const target = readLoopCenter(other);
	const along = unitVector([target[0] - center[0], target[1] - center[1], datum]);
	const across = displacement(first, last);
	const halfWidth = scaled(
		unitVector(across),
		measureLength(across) * defaults.frameStudyEndBearingWidthRatio * half
	);
	const foot = sum(
		[center[0], center[1], underside],
		scaled(along, -studyDefaults.connectorEmbedM)
	);
	const reach = Math.min(
		defaults.frameStudyEndBearingDepthM,
		measureLength([target[0] - center[0], target[1] - center[1], datum]) * half +
			studyDefaults.connectorEmbedM
	);
	const tip = sum(foot, scaled(along, reach));
	const polygon = [
		sum(foot, scaled(halfWidth, -one)),
		sum(foot, halfWidth),
		sum(tip, halfWidth),
		sum(tip, scaled(halfWidth, -one))
	].map(([x, y]): Vec2 => [x, y]);
	const part = {
		id: encodeKey([id, 'bearing', end]),
		slot: 'foundation',
		shape: {
			kind: 'prism',
			polygon,
			base: underside - defaults.frameStudyEndBearingHeightM,
			top: underside
		}
	} satisfies Part;
	const low = polygon.map(([x, y]): Vec3 => [x, y, part.shape.base]);
	const high = polygon.map(([x, y]): Vec3 => [x, y, part.shape.top]);
	const top = sum(
		[center[0], center[1], underside],
		scaled(along, (reach - studyDefaults.connectorEmbedM) * half)
	);
	const bottom: Vec3 = [foot[0], foot[1], part.shape.base];
	return {
		part,
		material: readSpanLoft(low, high),
		bearing: { id: part.id, lower, contacts: [top, bottom] as const }
	};
}

/** Publishes frame-study gangway seats after connection fitting. */
/** Additional measured end seats emitted by the frame study. */
export type FrameStudyGeometry = BodyModelGeometry &
	Readonly<{ gangwayEndBearings: readonly Part[] }>;

export const gangwayBearingsOp = {
	id: 'gangway-end-bearings' as const,
	version: '2',
	ports: { inputs: ['geometry', 'connections', 'site'], outputs: ['geometry', 'site'] },
	portSpecs: {
		inputs: [
			{ name: 'geometry', kind: 'body-geometry' },
			{ name: 'connections', kind: 'connections' },
			{ name: 'site', kind: 'structure-site' }
		],
		outputs: [
			{ name: 'geometry', kind: 'body-geometry' },
			{ name: 'site', kind: 'structure-site' }
		]
	},
	run({ geometry, connections, site }) {
		const seats = connections
			.filter(readGangwayRaised)
			.flatMap(({ spec, fit }) => [
				readEndBearing(spec.id, 'from', fit.from, fit.to, spec.ends[0].module),
				readEndBearing(spec.id, 'to', fit.to, fit.from, spec.ends[1].module)
			]);
		for (const { material, bearing } of seats) {
			const host = site.bodies.find(({ id }) => id === bearing.lower);
			if (
				!host ||
				!readSolidOverlap(
					material,
					host.patches.map(({ inset }) => inset)
				)
			)
				return {
					ok: false,
					code: 'invalid-gangway-bearing',
					message: `Gangway seat ${bearing.id} misses ${bearing.lower}`
				};
		}
		return {
			ok: true,
			value: {
				geometry: { ...geometry, gangwayEndBearings: seats.map(({ part }) => part) },
				site: {
					...site,
					spanBearings: [...(site.spanBearings ?? []), ...seats.map(({ bearing }) => bearing)]
				}
			}
		};
	}
} satisfies Op<
	Readonly<{
		geometry: BodyModelGeometry;
		connections: readonly FittedConnection[];
		site: StructureSite;
	}>,
	Readonly<{ geometry: FrameStudyGeometry; site: StructureSite }>,
	undefined
>;

/** Reads the structural end seats when the graph publishes them. */
export function readFrameSeats(geometry?: BodyModelGeometry): readonly Part[] {
	return geometry && 'gangwayEndBearings' in geometry
		? (geometry as FrameStudyGeometry).gangwayEndBearings
		: [];
}
