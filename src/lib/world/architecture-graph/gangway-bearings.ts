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
import type { FittedConnection } from '../../domain/module-connection';
import type { BodyModelGeometry } from './body-model';

const datum = /* Exact arithmetic: flat site datum in metres. */ 0;
const one = /* Exact arithmetic: unit direction. */ 1;
const half = /* Exact arithmetic: midpoint weight. */ 0.5;
/** A bearing under each gangway end: a seat from the facade toward the other end, as wide as the
 * deck plus a margin, whose top carries the deck's underside (FORM-5). */
function readEndBearings(connections: readonly FittedConnection[]): Part[] {
	return connections.flatMap(({ spec, fit }) =>
		spec.kind === 'gangway'
			? [
					readEndBearing(spec.id, 'from', fit.from, fit.to),
					readEndBearing(spec.id, 'to', fit.to, fit.from)
				]
			: []
	);
}

function readEndBearing(
	id: string,
	end: string,
	loop: readonly Vec3[],
	other: readonly Vec3[]
): Part {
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
	const tip = sum(foot, scaled(along, defaults.frameStudyEndBearingDepthM));
	const polygon = [
		sum(foot, scaled(halfWidth, -one)),
		sum(foot, halfWidth),
		sum(tip, halfWidth),
		sum(tip, scaled(halfWidth, -one))
	].map(([x, y]): Vec2 => [x, y]);
	return {
		id: encodeKey([id, 'bearing', end]),
		slot: 'foundation',
		shape: {
			kind: 'prism',
			polygon,
			base: underside - defaults.frameStudyEndBearingHeightM,
			top: underside
		}
	};
}

/** Publishes frame-study gangway seats after connection fitting. */
export const gangwayBearingsOp = {
	id: 'gangway-end-bearings' as const,
	version: '1',
	ports: { inputs: ['geometry', 'connections'], outputs: ['geometry'] },
	portSpecs: {
		inputs: [
			{ name: 'geometry', kind: 'body-geometry' },
			{ name: 'connections', kind: 'connections' }
		],
		outputs: [{ name: 'geometry', kind: 'body-geometry' }]
	},
	run({ geometry, connections }) {
		const raised = connections.filter(
			({ fit }) =>
				Math.min(...fit.from.map((point) => point[2])) > datum + defaults.frameStudyStoreyM * half
		);
		return { ok: true, value: { ...geometry, gangwayEndBearings: readEndBearings(raised) } };
	}
} satisfies Op<
	Readonly<{ geometry: BodyModelGeometry; connections: readonly FittedConnection[] }>,
	BodyModelGeometry,
	undefined
>;
