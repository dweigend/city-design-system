import { spanStudyDefaults as defaults } from '../../../config/module-study';
import { bounds, type Vec2 } from '../../../lib/core/geometry';
import { Random } from '../../../lib/core/random';
import { readLoopCenter } from '../../../lib/domain/address-space';
import {
	bodyPlacementDefaults,
	buildBodyFrame,
	fitModuleBody,
	readModuleBodies,
	readPortRef,
	worldBodyFrame,
	type BodyFrameParameters,
	type BodyPlacementParameters,
	type ModuleBody,
	type Occupancy
} from '../../../lib/domain/module-body';
import { spanReach, spanStock, type SpanParameters } from '../../../lib/domain/module-connection';
import type { GravityResult } from '../../../lib/domain/structure';
import { TerrainGrid } from '../../../lib/domain/terrain-grid';
import {
	addressSpaceOp,
	createArchitecturePipelineDoc,
	readArchitectureGraph,
	type AddressSpaceParameters,
	type BearResult,
	type BodyModelGeometry
} from '../../../lib/world/architecture-graph';
import { readSpanCandidate } from '../../../lib/world/architecture-connections';
import type { PlanInput } from '../../../lib/world/architecture-site';
import type { AcceptanceInput } from '../../../lib/world/variant-acceptance';

export const spanModes = ['off', 'deck', 'tube', 'stair'] as const;
/** The study opens on a visible deck, so its operation shows at first sight (#267). */
export const defaultSpanMode = 'deck' satisfies (typeof spanModes)[number];
export type SpanStudyParams = Readonly<{
	mode?: (typeof spanModes)[number];
	maxSpanM?: number;
	blocked?: boolean;
}>;

const cellM = defaults.spanStudyCellM;
const datum = /* Exact arithmetic: origin of the level site. */ 0;
const half = /* Exact arithmetic: midpoint weight. */ 0.5;
const siteId = 'span-site';
// Grid addresses. The extra wing may occupy either of two vacant bays.
const left = [1, 2] as const;
const right = [2, 2] as const;
const blocker = [1, 1] as const;
const wingBays = [
	[1, 3],
	[2, 3]
] as const;
const farEdge = [3, 3] as const;
const width = (farEdge[0] + 1) * cellM;
const outline: readonly Vec2[] = [
	[datum, datum],
	[width, datum],
	[width, width],
	[datum, width]
];
const addressSpace: AddressSpaceParameters = {
	lattice: 'box',
	sizing: { datumZ: datum, levelHeightM: cellM }
};

function planAt(seed: number): PlanInput {
	const grid = TerrainGrid.create({
		variant: 'square',
		seed,
		parameters: { cellSize: cellM },
		site: { origin: [datum, datum], bearing: datum, outline },
		heightAt: () => datum
	});
	return {
		kind: 'carrier',
		grid,
		levels: /* Exact arithmetic: one addressed storey. */ 1,
		parcelsByPlanCell: new Map(grid.cells.map(({ id }) => [id, [siteId]]))
	};
}

function drawRange(
	random: ReturnType<typeof Random.create>,
	field: string,
	[min, max]: readonly number[]
) {
	return random.derive(field).number({ min, max });
}

function readLayout(seed: number, params: SpanStudyParams) {
	const { mode = defaultSpanMode, blocked = false } = params;
	const stream = Random.create({ seed }).derive(siteId);
	const wing = stream.derive('extra wing').number() < defaults.spanStudyOptionalBodyChance;
	const records = new Map([
		[left.join(), 'west'],
		[right.join(), 'east']
	]);
	if (wing) records.set(stream.derive('wing bay').sample(wingBays)[0].join(), 'wing');
	if (blocked) records.set(blocker.join(), 'blocker');
	const plan = planAt(seed);
	const addressed = addressSpaceOp.run(plan, addressSpace);
	if (!addressed.ok) throw new RangeError(addressed.message);
	const site = { ...addressed.value, rights: [[siteId]] };
	const occupancy: Occupancy = new Map(
		site.space.cells.flatMap((cell) => {
			const [x, y] = readLoopCenter(cell.faces.flatMap(({ loop }) => loop));
			const id = records.get([Math.floor(x / cellM), Math.floor(y / cellM)].join());
			return id ? [[cell.id, id]] : [];
		})
	);
	const height = drawRange(stream, 'main height', defaults.spanStudyHeightRange);
	const placed = readModuleBodies(site, occupancy).map((body) => {
		const id = body.id;
		const draw = stream.derive(id);
		const yawRad = drawRange(draw, 'yaw', defaults.spanStudyYawRange);
		const side = id === 'west' ? -1 : 1;
		const fill =
			id === 'blocker'
				? defaults.spanStudyBlockFill
				: ([
						drawRange(draw, 'x fill', defaults.spanStudyFillRange),
						drawRange(draw, 'y fill', defaults.spanStudyFillRange),
						id === 'east' && mode === 'stair'
							? height - defaults.spanStudyStairRiseM / (cellM * half)
							: height
					] as const);
		const placement: BodyPlacementParameters = {
			...bodyPlacementDefaults,
			body: id,
			frame: id,
			fill
		};
		const local = fitModuleBody(body, { ...placement, frame: 'world' });
		const extent = bounds(local.patches.flatMap(({ inset }) => inset));
		if (!extent) throw new RangeError(`Missing study body ${id}`);
		const pivotM = readLoopCenter([extent.min, extent.max]);
		const halfSizeX = half * (extent.max[0] - extent.min[0]);
		const dx =
			id === 'blocker'
				? cellM * half
				: id === 'wing'
					? datum
					: side * (halfSizeX + half * (defaults.spanStudyGapM - cellM));
		const dy = id === 'blocker' ? cellM : drawRange(draw, 'y shift', defaults.spanStudyShiftRangeM);
		const frame: BodyFrameParameters = {
			frame: id,
			parent: 'world',
			pivotM,
			offsetM: [dx, dy, datum - extent.min[2]],
			yawRad
		};
		return {
			frame,
			placement,
			body: fitModuleBody(body, placement, buildBodyFrame(frame, worldBodyFrame))
		};
	});
	return { plan, occupancy, placed };
}

function readEnds(bodies: readonly ModuleBody[], mode: SpanParameters['mode'], maxSpanM: number) {
	const portTowards = (id: string, direction: number) =>
		bodies
			.find((body) => body.id === id)
			?.ports.filter(({ role }) => role.facing === 'side')
			.toSorted((a, b) => direction * (b.frame.normal[0] - a.frame.normal[0]))[0];
	const west = portTowards('west', 1);
	const east = portTowards('east', -1);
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

export function readSpanStudy(seed: number, params: SpanStudyParams = {}) {
	const { mode = defaultSpanMode, maxSpanM = spanReach.default, blocked = false } = params;
	const { plan, occupancy, placed } = readLayout(seed, params);
	const bodies = placed.map(({ body }) => body);
	const frames = placed.map(({ frame }) => frame);
	const doc = createArchitecturePipelineDoc({
		addressSpace,
		bodyFrames: frames,
		bodyPlacements: placed.map(({ placement }) => placement),
		bodySpans: mode === 'off' ? [] : [readEnds(bodies, mode, maxSpanM)],
		suggestions: false,
		system: 'stack'
	});
	const revision = {
		recipe: JSON.stringify(['span-study/1', seed, mode, maxSpanM, blocked]),
		config: JSON.stringify([defaults, spanReach, spanStock])
	};
	const result = readArchitectureGraph(doc, {
		seed,
		inputs: {
			plan: { value: plan, revision: String(seed) },
			occupancy: { value: occupancy, revision: revision.recipe },
			placed: { value: [], revision: 'empty' }
		}
	});
	if (!result.ok) throw new RangeError(result.message);
	const { outputs, nodes } = result.value;
	return {
		doc,
		bodies: outputs.bodies as readonly ModuleBody[],
		geometry: outputs.geometry as BodyModelGeometry,
		bearing: nodes.bear as BearResult,
		gravity: outputs.gravity as GravityResult,
		occupancy,
		frames,
		revision,
		mode,
		maxSpanM
	};
}

/** Generates the measured seeded span ensemble, including the deliberate blocking case. */
export function generate(seed: number, params: SpanStudyParams): AcceptanceInput {
	const { geometry, bearing, gravity, bodies, occupancy, frames, revision, mode } = readSpanStudy(
		seed,
		params
	);
	const spans = geometry.spanBearings ?? [];
	const rejection = geometry.spanRejections?.[0]?.reason;
	if (
		mode !== 'off' &&
		(params.blocked
			? spans.length || !rejection?.startsWith('Span clearance blocked by blocker')
			: spans.length !== 1)
	)
		throw new RangeError(rejection ?? 'Expected span result is missing');
	const supports = geometry.links.filter(({ role }) => role === 'support');
	const cut = geometry.sinkSolids ?? [];
	const cutBodies = new Set(cut.map(({ body }) => body));
	const landingDatums = geometry.openings.map(({ rimM }) =>
		Math.min(...rimM.map((point) => point[2]))
	);
	return {
		geometry,
		revision,
		gravity,
		storeysM: [datum, ...new Set(landingDatums)].reduce<Record<number, number>>((levels, z, i) => {
			levels[i] = z;
			return levels;
		}, {}),
		hostBoundaries: bodies.flatMap(({ id, patches }) =>
			patches.map(({ id: face, inset }) => ({ face: { body: id, face }, outerM: inset }))
		),
		frames: frames.map((frame) => ({ ...frame, version: 'body-model/1' })),
		solids: [
			...cut,
			...bodies
				.filter(({ id }) => !cutBodies.has(id))
				.map(({ id, patches }) => ({ body: id, facesM: patches.map(({ inset }) => inset) })),
			...(geometry.spanSolids ?? [])
		],
		operations: spans.map(({ id, axis, bearings }) => ({
			id,
			kind: 'span',
			body: id,
			axis,
			bearings
		})),
		walkablePorts: geometry.openings.map(({ id, host }) => ({
			port: { module: host.body, socket: host.face },
			target: { door: id }
		})),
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
				...spans.map(({ id, bearings }) => [id, bearings.map(({ joint }) => joint)] as const),
				...supports.map(({ id }) => [id, [`${id}/seat`, `${id}/foot`]] as const)
			]),
			foundationJoints: bearing.graph.joints
				.filter(({ support }) => support !== 'free')
				.map(({ id }) => id)
		}
	};
}
