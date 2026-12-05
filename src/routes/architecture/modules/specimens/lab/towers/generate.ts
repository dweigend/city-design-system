import { bounds, type Vec2, type Vec3 } from '../../../../../../lib/core/geometry';
import { Random } from '../../../../../../lib/core/random';
import { encodeKey } from '../../../../../../lib/core/ref';
import { readLoopCenter } from '../../../../../../lib/domain/address-space';
import {
	bodyFrameRanges,
	bodyPlacementDefaults,
	buildBodyFrame,
	fitModuleBody,
	readModuleBodies,
	worldBodyFrame,
	type BodyFaceRef,
	type BodyFrameParameters,
	type BodyInsertParameters,
	type BodyPlacementParameters,
	type ModuleBody,
	type Occupancy,
	type ResolvedBodyFrame
} from '../../../../../../lib/domain/module-body';
import { spanReach, type SpanParameters } from '../../../../../../lib/domain/module-connection';
import type { GravityResult } from '../../../../../../lib/domain/structure';
import { TerrainGrid } from '../../../../../../lib/domain/terrain-grid';
import {
	addressSpaceOp,
	createArchitecturePipelineDoc,
	readArchitectureGraph,
	type AddressSpaceParameters,
	type BearResult,
	type BodyModelGeometry
} from '../../../../../../lib/world/architecture-graph';
import { readSpanCandidate } from '../../../../../../lib/world/architecture-connections';
import type { PlanInput } from '../../../../../../lib/world/architecture-site';
import type { AcceptanceInput, PresenceOperation } from '../../../../../../lib/world/variant-acceptance';
import { towerConfig as config } from './config';

/** Generator parameters; absent fields take `towerConfig.defaults` or a seeded draw. */
export type TowerParams = Readonly<{
	storeys?: number;
	twistMaxDeg?: number;
	setbackTiers?: readonly [number, number, number];
	insertDensity?: number;
	twin?: boolean;
}>;

type Side = '+x' | '-x' | '+y' | '-y';
type Band = 'base' | 'shaft' | 'crown';
type Segment = Readonly<{
	id: string;
	band: Band;
	levels: readonly [number, number];
	fill: number;
	yawRad: number;
}>;
type Tower = Readonly<{
	id: string;
	origin: readonly [number, number];
	storeys: number;
	segments: readonly Segment[];
}>;

const datum = /* Exact arithmetic: flat site datum. */ 0;
const half = /* Exact arithmetic: midpoint weight. */ 0.5;
const radians = /* Exact arithmetic: radians per degree. */ Math.PI / 180;
const siteId = 'tower-plot';
const version = 'towers/1';
const sides: readonly Side[] = ['+x', '-x', '+y', '-y'];
const sideVector: Readonly<Record<Side, Vec2>> = {
	'+x': [1, 0],
	'-x': [-1, 0],
	'+y': [0, 1],
	'-y': [0, -1]
};

function drawInt(random: Random, field: string, { min, max }: { min: number; max: number }) {
	return random.derive(field).number({ min, max: max + 1, integer: true });
}

/** Splits the storeys into base, shaft segments and crown, with fill tiers and a twist field. */
function readTower(random: Random, id: string, origin: Tower['origin'], params: TowerParams, base: number): Tower {
	const tiers = params.setbackTiers ?? config.defaults.setbackTiers;
	const requestedTwist = (params.twistMaxDeg ?? config.defaults.twistMaxDeg) * radians;
	const storeys = params.storeys ?? drawInt(random, 'storeys', config.storeys);
	const crown = drawInt(random, 'crown storeys', config.crownStoreys);
	const exponent = random.derive('twist exponent').number(config.twistExponent);
	const segments: Segment[] = [{ id: encodeKey([id, 'base']), band: 'base', levels: [0, base - 1], fill: tiers[0], yawRad: 0 }];
	const crownStart = storeys - crown;
	let level = base;
	while (level < crownStart) {
		const length = drawInt(random.derive(String(level)), 'segment storeys', config.segmentStoreys);
		const top = Math.min(crownStart, level + length) - 1;
		segments.push({ id: encodeKey([id, 'shaft', String(level)]), band: 'shaft', levels: [level, top], fill: tiers[1], yawRad: 0 });
		level = top + 1;
	}
	segments.push({ id: encodeKey([id, 'crown']), band: 'crown', levels: [crownStart, storeys - 1], fill: tiers[2], yawRad: 0 });
	// Twist field over the storeys above the base; the crown takes the full twist. Each frame
	// step stays within the frame yaw range (GRID-10), so short towers twist less.
	const steps = segments.filter(({ band }) => band !== 'base').length - 1;
	const reach = (bodyFrameRanges.yawDeg.max * radians * Math.max(1, steps)) / Math.max(1, exponent);
	const twistMax = Math.min(requestedTwist, reach);
	const twisted = segments.map((segment, index) => {
		if (segment.band === 'base') return segment;
		const t = (segment.levels[0] - base) / Math.max(1, crownStart - base);
		const yawRad = Math.pow(Math.min(1, t), exponent) * twistMax;
		const taper = segment.band === 'shaft' ? 1 - config.shaftTaper * (index / segments.length) : 1;
		const containment = config.twistContainment / (Math.abs(Math.cos(yawRad)) + Math.abs(Math.sin(yawRad)));
		return { ...segment, yawRad, fill: Math.min(segment.fill * taper, containment) };
	});
	return { id, origin, storeys, segments: twisted };
}

function readPlan(seed: number, lengthCells: number, widthCells: number, levels: number): PlanInput {
	const outline: Vec2[] = [
		[datum, datum],
		[lengthCells * config.cellM, datum],
		[lengthCells * config.cellM, widthCells * config.cellM],
		[datum, widthCells * config.cellM]
	];
	const grid = TerrainGrid.create({
		variant: 'square',
		seed,
		parameters: { cellSize: config.cellM },
		site: { origin: [datum, datum], bearing: datum, outline },
		heightAt: () => datum
	});
	return {
		kind: 'carrier',
		grid,
		levels,
		parcelsByPlanCell: new Map(grid.cells.map(({ id }) => [id, [siteId]]))
	};
}

/** Plan cell of a tower-local index; out-of-footprint indices address the margin ring. */
const cellKey = (tower: Tower, i: number, j: number, level: number) =>
	[tower.origin[0] + i, tower.origin[1] + j, level].join();

function towerCentre(tower: Tower): Vec3 {
	const side = config.footprintCells * config.cellM;
	return [tower.origin[0] * config.cellM + side * half, tower.origin[1] * config.cellM + side * half, datum];
}

/** A terrace cell on the podium roof beside the middle of a shaft side, and the podium cell below
 * whose roof receives the sunk box. The podium carries the guest. */
function terraceCells(tower: Tower, side: Side, level: number) {
	const n = config.footprintCells;
	const mid = Math.floor(n / 2);
	const [dx, dy] = sideVector[side];
	const i = dx > 0 ? n - 1 : dx < 0 ? 0 : mid;
	const j = dy > 0 ? n - 1 : dy < 0 ? 0 : mid;
	return { cell: cellKey(tower, i + dx, j + dy, level), back: cellKey(tower, i + dx, j + dy, level - 1) };
}

type Guest = Readonly<{ id: string; cell: string; back: string; host: string; side: Side | 'roof'; level: number }>;

/** Terrace boxes by insert density on the free shaft sides at podium roof level, plus one crown box. */
function readGuests(random: Random, tower: Tower, density: number, blocked: readonly Side[]): Guest[] {
	const guests: Guest[] = [];
	const host = tower.segments.find(({ band }) => band !== 'base')!;
	const level = host.levels[0];
	for (const side of sides) {
		if (blocked.includes(side)) continue;
		if (random.derive(encodeKey([host.id, side])).number() >= density) continue;
		guests.push({ id: encodeKey([host.id, 'terrace', side]), ...terraceCells(tower, side, level), host: 'podium', side: 'roof', level });
	}
	const top = tower.segments.at(-1)!;
	const mid = Math.floor(config.footprintCells / 2);
	guests.push({ id: encodeKey([tower.id, 'crown-box']), cell: cellKey(tower, mid, mid, tower.storeys), back: cellKey(tower, mid, mid, tower.storeys - 1), host: top.id, side: 'roof', level: tower.storeys });
	return guests;
}

function hostFace(bodies: readonly ModuleBody[], cells: ReadonlyMap<string, string>, guest: Guest): BodyFaceRef {
	const body = bodies.find(({ id }) => id === guest.host);
	const want: Vec3 = guest.side === 'roof' ? [0, 0, 1] : [...sideVector[guest.side], 0];
	const back = cells.get(guest.back);
	const patch = (body?.patches ?? []).find(
		({ normal, cell }) => cell === back && normal[0] * want[0] + normal[1] * want[1] + normal[2] * want[2] > 1 - 1e-6
	);
	if (!patch) throw new RangeError(`Missing ${guest.side} face on ${guest.host}`);
	return { body: guest.host, face: patch.id };
}

/** Resolves a seeded tower or twin pair through address, frame, placement, insert, span and bear. */
export function generateTower(seed: number, params: TowerParams = {}) {
	const random = Random.create({ seed }).derive(version);
	const twin = params.twin ?? config.defaults.twin;
	const n = config.footprintCells;
	const m = config.marginCells;
	const base = drawInt(random, 'base storeys', config.baseStoreys);
	const towers = [readTower(random.derive('a'), 'a', [m, m], params, base)];
	if (twin) towers.push(readTower(random.derive('b'), 'b', [m + n + config.twinGapCells, m], params, base));
	const lengthCells = twin ? 2 * n + 2 * m + config.twinGapCells : n + 2 * m;
	const widthCells = n + 2 * m;
	const levels = Math.max(...towers.map(({ storeys }) => storeys)) + 1;
	const plan = readPlan(seed, lengthCells, widthCells, levels);
	const addressSpace: AddressSpaceParameters = {
		lattice: 'box',
		sizing: { datumZ: datum, levelHeightM: config.storeyM, maxLevels: levels }
	};
	const addressed = addressSpaceOp.run(plan, addressSpace);
	if (!addressed.ok) throw new RangeError(addressed.message);
	const site = { ...addressed.value, rights: [[siteId]] };

	const density = params.insertDensity ?? config.defaults.insertDensity;
	const guests = towers.flatMap((tower, index) =>
		readGuests(random.derive(tower.id), tower, density, twin ? [index === 0 ? '+x' : '-x'] : [])
	);
	const owner = new Map<string, string>();
	// One podium carries the base band of every tower and the terraces around the shafts.
	for (let x = 0; x < lengthCells; x++)
		for (let y = 0; y < widthCells; y++)
			for (let level = 0; level < base; level++) owner.set([x, y, level].join(), 'podium');
	for (const tower of towers)
		for (const segment of tower.segments.filter(({ band }) => band !== 'base'))
			for (let i = 0; i < n; i++)
				for (let j = 0; j < n; j++)
					for (let level = segment.levels[0]; level <= segment.levels[1]; level++)
						owner.set(cellKey(tower, i, j, level), segment.id);
	for (const guest of guests) owner.set(guest.cell, guest.id);
	const cellLevels = new Map<string, number>();
	const cellIds = new Map<string, string>();
	const occupancy: Occupancy = new Map(
		site.space.cells.flatMap((cell) => {
			cellLevels.set(cell.id, cell.level);
			const [x, y] = readLoopCenter(cell.faces.flatMap(({ loop }) => loop));
			const key = [Math.floor(x / config.cellM), Math.floor(y / config.cellM), cell.level].join();
			cellIds.set(key, cell.id);
			const id = owner.get(key);
			return id ? [[cell.id, id] as const] : [];
		})
	);
	const nominal = readModuleBodies(site, occupancy);

	// Twist: one chained frame per twisted segment, parent = the segment below, pivot = tower axis.
	const frames: BodyFrameParameters[] = [];
	const resolved = new Map<string, ResolvedBodyFrame>([[worldBodyFrame.frame, worldBodyFrame]]);
	const placements: BodyPlacementParameters[] = [];
	for (const tower of towers) {
		let parent: string = worldBodyFrame.frame;
		let parentYaw = 0;
		for (const segment of tower.segments) {
			const step = segment.yawRad - parentYaw;
			if (Math.abs(step) > 1e-9) {
				const frame: BodyFrameParameters = {
					frame: encodeKey([segment.id, 'frame']),
					parent,
					pivotM: towerCentre(tower),
					offsetM: [datum, datum, datum],
					yawRad: step
				};
				frames.push(frame);
				resolved.set(frame.frame, buildBodyFrame(frame, resolved.get(parent)!));
				parent = frame.frame;
				parentYaw = segment.yawRad;
			}
			const fill = segment.fill;
			if (segment.band === 'base') continue;
			if (parent !== worldBodyFrame.frame || fill < 1)
				placements.push({ ...bodyPlacementDefaults, body: segment.id, frame: parent, fill: [fill, fill, 1] });
		}
	}
	for (const guest of guests) {
		const [x, y, z] = guest.host === 'podium' ? config.terrace.fill : config.crown.fill;
		// The guest's local +X leads into the host; roof guests keep their cell axes.
		placements.push({ ...bodyPlacementDefaults, body: guest.id, fill: [x, y, z] });
	}
	const placedBodies = nominal.map((body) => {
		const placement = placements.find((p) => p.body === body.id);
		return placement ? fitModuleBody(body, placement, resolved.get(placement.frame)!) : body;
	});

	const inserts: BodyInsertParameters[] = guests.map((guest) => {
		const { depthM, clearanceM } = guest.host === 'podium' ? config.terrace : config.crown;
		return { guest: guest.id, mode: 'sink', depthM, clearanceM, hosts: [hostFace(nominal, cellIds, guest)] };
	});

	// Sky bridges: real side ports facing each other on bridge storeys, fitted by the span search.
	const spans: SpanParameters[] = [];
	if (twin) {
		const lower = Math.min(...towers.map(({ storeys }) => storeys));
		const count = drawInt(random, 'bridge count', config.bridge);
		const [from, to] = config.bridge.window;
		const solids = placedBodies.map(({ id, patches }) => ({ body: id, facesM: patches.map(({ inset }) => inset) }));
		for (let k = 0; k < count; k++) {
			const t = count === 1 ? half : k / (count - 1);
			const level = Math.round(lower * (from + (to - from) * t));
			const ports = placedBodies
				.filter(({ id }) => !guests.some((g) => g.id === id))
				.flatMap(({ ports }) => ports)
				.filter(({ role }) => role.facing === 'side' && cellLevels.get(role.cell) === level);
			const span = readSpanCandidate(ports, config.bridge.mode, solids, spanReach.max);
			if (span) spans.push(span);
		}
		if (!spans.length) throw new RangeError('No sky bridge fits between the twin towers');
	}

	const doc = createArchitecturePipelineDoc({
		addressSpace,
		bodyFrames: frames,
		bodyPlacements: placements,
		bodyInserts: inserts,
		bodySpans: spans,
		suggestions: false,
		system: 'stack'
	});
	const revision = {
		recipe: JSON.stringify([version, seed, params, towers.map(({ storeys }) => storeys), guests.length, spans.length]),
		config: JSON.stringify(config)
	};
	const result = readArchitectureGraph(doc, {
		seed,
		inputs: {
			plan: { value: plan, revision: revision.recipe },
			occupancy: { value: occupancy, revision: revision.recipe },
			placed: { value: [], revision: 'empty' }
		}
	});
	if (!result.ok) throw new RangeError(result.message);
	const { outputs, nodes } = result.value;
	return {
		towers,
		guests,
		frames,
		placements,
		nominal,
		resolved,
		occupancy,
		revision,
		levels,
		bodies: outputs.bodies as readonly ModuleBody[],
		geometry: outputs.geometry as BodyModelGeometry,
		bearing: nodes.bear as BearResult,
		gravity: outputs.gravity as GravityResult
	};
}

/** Acceptance input: post-cut solids, frames, placements, sinks and spans with their bearings. */
export function generate(seed: number, params: TowerParams): AcceptanceInput {
	const t = generateTower(seed, params);
	const { geometry, bearing, gravity, bodies, occupancy, revision, frames } = t;
	const cut = geometry.sinkSolids ?? [];
	const cutBodies = new Set(cut.map(({ body }) => body));
	const spans = geometry.spanBearings ?? [];
	const supports = geometry.links.filter(({ role }) => role === 'support');
	const extent = (body: ModuleBody | undefined) => bounds((body?.patches ?? []).flatMap(({ inset }) => inset))!;
	const placementOps: PresenceOperation[] = t.placements
		.filter(({ body }) => !t.guests.some(({ id }) => id === body))
		.map((placement) => {
			const body = t.nominal.find(({ id }) => id === placement.body)!;
			const frame = t.resolved.get(placement.frame)!;
			return {
				id: encodeKey([placement.body, 'placement']),
				kind: 'placement',
				body: placement.body,
				slotBoundsM: bounds(body.patches.flatMap(({ loop }) => loop))!,
				fullBodyBoundsM: extent(fitModuleBody(body, { ...placement, fill: bodyPlacementDefaults.fill }, frame)),
				fill: placement.fill,
				setbackM: placement.setbackM
			};
		});
	const jointsOf = (id: string) => [
		...new Set([...occupancy].flatMap(([cell, body]) => (body === id ? (bearing.layout.cellJoints.get(cell) ?? []) : [])))
	];
	return {
		geometry,
		revision,
		gravity,
		storeysM: Object.fromEntries(Array.from({ length: t.levels + 1 }, (_, level) => [level, level * config.storeyM])),
		hostBoundaries: t.nominal.flatMap(({ id, patches }) =>
			patches.map(({ id: face, inset }) => ({ face: { body: id, face }, outerM: inset }))
		),
		frames: frames.map((frame) => ({ ...frame, version: 'body-model/1' })),
		solids: [
			...cut,
			...bodies.filter(({ id }) => !cutBodies.has(id)).map(({ id, patches }) => ({ body: id, facesM: patches.map(({ inset }) => inset) })),
			...(geometry.spanSolids ?? [])
		],
		operations: [
			...frames.map(({ frame }) => ({ id: frame, kind: 'frame' as const, frame })),
			...placementOps,
			...(geometry.sinks ?? []).map((sink) => ({ kind: 'sink' as const, ...sink })),
			...spans.map(({ id, axis, bearings }) => ({ id, kind: 'span' as const, body: id, axis, bearings }))
		],
		bear: {
			graph: bearing.graph,
			bodyJoints: Object.fromEntries<readonly string[]>([
				...bodies.map(({ id }) => [id, jointsOf(id)] as const),
				...spans.map(({ id, bearings }) => [id, bearings.map(({ joint }) => joint)] as const),
				...supports.map(({ id }) => [id, [`${id}/seat`, `${id}/foot`]] as const)
			]),
			foundationJoints: bearing.graph.joints.filter(({ support }) => support !== 'free').map(({ id }) => id)
		}
	};
}

/** The four acceptance parameter changes of the tower package. */
export const towerParamChanges = [
	{ label: 'twist 0', params: { twistMaxDeg: 0 } },
	{ label: 'twist max', params: { twistMaxDeg: 90 } },
	{ label: 'twin + sky bridge', params: { twin: true } },
	{ label: 'steep setback', params: { setbackTiers: [1, 0.72, 0.42] } }
] as const satisfies readonly { label: string; params: TowerParams }[];
