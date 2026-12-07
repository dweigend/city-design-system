import { defaults } from '../../config/town-review';
import type { Vec2, Vec3 } from '../../lib/core/geometry';
import { required } from '../../lib/core/invariant';
import { columnRoof, createCityLattice } from '../../lib/domain/city-volume';
import type { ParcelBlock } from '../../lib/domain/parcels';
import { createFocusResolver, type DisplayLevel } from '../../lib/scene/focus';
import {
	houseLevels,
	projectHouseUseBands,
	projectConnectedHouse,
	projectOccupiedHouseSilhouette,
	urbanFrameTriangleBudget
} from '../../lib/scene/house-projection';
import {
	projectMovement,
	projectBuildingLinks,
	projectTransitLine,
	type MovementDrawing
} from '../../lib/scene/paths-projection';
import { createBuildQueue, type BuildJob } from '../../lib/scene/sandbox-interaction';
import { projectStructure } from '../../lib/scene/structure-projection';
import { readDrawableTriangleCount, type Drawable } from '../../lib/scene/surface';
import type { CityMovementKind } from '../../lib/world/city-movement';
import {
	readConnectedBuildings,
	readVerticalCity,
	readVisibleVerticalLinks
} from '../../lib/world/vertical-city';
import { riverCityRecipe } from '../../lib/world/city-site';
import { createCityStructure } from '../../lib/world/city-structure';
import { createTownStock } from './stock';

const choices = {
	town: { label: 'Everything', subject: [] },
	plan: { label: 'Ground plan', subject: ['ground', 'parks'] },
	houses: { label: 'House functions', subject: ['houses'] },
	paths: { label: 'Paths and rail', subject: ['walkways', 'transit'] },
	structure: { label: 'Structure', subject: ['structure'] }
} as const;

const policy = {
	ground: { town: 'full', plan: 'full', houses: 'full', paths: 'full', structure: 'full' },
	parks: {
		town: 'full',
		plan: 'full',
		houses: 'full',
		paths: 'silhouette',
		structure: 'silhouette'
	},
	houses: {
		town: 'full',
		plan: 'hidden',
		houses: 'full',
		paths: 'silhouette',
		structure: 'silhouette'
	},
	walkways: { town: 'full', plan: 'hidden', houses: 'hidden', paths: 'full', structure: 'hidden' },
	transit: { town: 'full', plan: 'hidden', houses: 'hidden', paths: 'full', structure: 'hidden' },
	structure: {
		town: 'hidden',
		plan: 'hidden',
		houses: 'hidden',
		paths: 'hidden',
		structure: 'full'
	}
} as const;

/** The review view's focus: which subsystems of the whole town carry the picture. */
export const townFocus = createFocusResolver(choices, policy);

/** A focus choice of the review view. */
export type TownFocus = (typeof townFocus.choices)[number];

/** How much of the town a frame shows: all of it, the three study blocks, or one block. */
export const townFrames = ['whole', 'quarter', 'block'] as const;

/** A framing preset of the review view. */
export type TownFrame = (typeof townFrames)[number];

type Subsystem = keyof typeof policy;

const movementDrawing: Record<CityMovementKind | 'interior' | 'skywalk', MovementDrawing> = {
	lane: 'ground',
	bridge: 'bridge',
	'bridge-approach': 'trace',
	stair: 'stairs',
	'station-dock': 'deck',
	interior: 'interior',
	skywalk: 'ground'
};

type TownParts = readonly (readonly [Subsystem, readonly Drawable[]])[];
type Drawing = Readonly<{ drawables: readonly Drawable[]; triangles: number }>;

function styleParts(parts: TownParts, focus: TownFocus) {
	return parts.flatMap(([part, drawables]) => {
		const level = townFocus.readFocusLevel(focus, part);
		return drawables.map((drawable) => style(drawable, level));
	});
}

/** Prepares the Town's plan, study blocks and parks for first paint. The frame queue builds
 * the remaining parcels, then matches connections and projects the visible details. */
export function createTownReview(seed?: number, citySize?: number) {
	const { town, parkPlan, readSheet, frames, stock, ground, chosen } = createTownStock(
		citySize,
		seed,
		true
	);
	const reserved = parkPlan.reservedPlantings.map(parkPlan.draw);
	const initial = readSheet(frames.quarter);
	const columns = [...town.columns.values()];
	const { site, layout, terrain } = town;
	const recipe = site.recipe ?? riverCityRecipe;
	const silhouettes = (sheet: ReturnType<typeof readSheet>) =>
		sheet.houses.map(({ id, building }) => ({
			id,
			building,
			drawing: { drawables: projectOccupiedHouseSilhouette(building, terrain.toLocal) }
		}));
	const useBands = new WeakMap<ReturnType<typeof silhouettes>[number], readonly Drawable[]>();
	function readUseBands(entry: ReturnType<typeof silhouettes>[number]) {
		const { id, building } = entry;
		const cached = useBands.get(entry);
		if (cached) return cached;
		const { parcel, datumIndex, space, build } = building;
		const program = town.readProgram(parcel.id, datumIndex);
		const bands = projectHouseUseBands(
			build,
			space,
			({ datumIndex }) => program(datumIndex),
			terrain.toLocal,
			id
		);
		useBands.set(entry, bands);
		return bands;
	}
	const outline = (blocks: readonly ParcelBlock[]) => {
		const blockHeights: number[] = [];
		for (const block of blocks) {
			for (const [x, y] of block.outline) blockHeights.push(site.sampleGround(x, y).height);
			for (const cellId of block.memberCellIds) {
				const column = town.columns.get(cellId);
				if (column) blockHeights.push(columnRoof(column, layout.datumZ, recipe.levelHeightM));
			}
		}
		const low = Math.min(...blockHeights);
		const top = Math.max(...blockHeights);
		return blocks.flatMap(({ outline: ring }) =>
			ring.flatMap(([x, y]: Vec2): Vec3[] => [town.toLocal([x, y, low]), town.toLocal([x, y, top])])
		);
	};
	const subjects: Record<TownFrame, readonly Vec3[]> = {
		whole: outline(chosen),
		quarter: outline(frames.quarter),
		block: outline([frames.block])
	};

	function readStructure() {
		const lattice = createCityLattice(columns, layout.datumZ, 'braced', recipe);
		const { graph } = createCityStructure(lattice, layout.datumZ, recipe.levelHeightM);
		return projectStructure(graph, { view: 'primary', supports: false, toLocal: town.toLocal });
	}

	function parts(
		blocks: ReturnType<typeof silhouettes>,
		details: ReadonlyMap<string, Drawing>,
		green: readonly Drawing[],
		paths: readonly Drawable[] = [],
		transit: readonly Drawable[] = []
	): TownParts {
		return [
			['ground', ground],
			['houses', blocks.flatMap(({ id, drawing }) => (details.get(id) ?? drawing).drawables)],
			['parks', green.flatMap(({ drawables }) => drawables)],
			['walkways', paths],
			['transit', transit]
		];
	}
	function withFunctions(parts: TownParts, blocks: ReturnType<typeof silhouettes>): TownParts {
		return parts.map(([part, drawables]) => [
			part,
			part === 'houses' ? blocks.flatMap(readUseBands) : drawables
		]);
	}
	const initialBlocks = silhouettes(initial);
	const silhouette = parts(initialBlocks, new Map(), reserved);
	const figures = {
		houses: initial.houses.length,
		unbuildable: initial.unbuildable.length,
		railKm: 0,
		stations: 0
	};
	const completed = new Map<string, Drawing>();
	const built = new Set(frames.quarter.map(({ id }) => id));
	const pending = town.holdings.blocks.filter(({ id }) => !built.has(id));
	let stockBlock = 0;
	type Job = Pick<BuildJob<Drawing>, 'id' | 'run'>;
	let detailJobs: ReturnType<typeof prepareDetails> | undefined;
	let cancelPass: (() => void) | undefined;

	function prepareDetails() {
		const sheet = readSheet();
		const blocks = silhouettes(sheet);
		const gardens = parkPlan.readGardens(sheet.unbuildable);
		const gardenJobs = gardens.map((garden) => ({
			id: JSON.stringify(['garden', garden.garden.id]),
			run: () => parkPlan.draw(garden)
		}));
		const visibleBuildings = new Set(sheet.houses.map(({ id }) => id));
		const snapshot = readVerticalCity(site, layout, columns, stock.readBuildings());
		const selection = readVisibleVerticalLinks(
			snapshot,
			visibleBuildings,
			defaults.detailedHouseCap
		);
		const connected: Job[] = selection.stock.map((entry) => {
			const id = entry.building.space.id;
			return {
				id,
				run() {
					const shell = required(
						readConnectedBuildings([entry], selection.spans, selection.openings).get(id),
						'connected house shell'
					);
					const drawables = projectConnectedHouse(id, shell, town.placement);
					return { drawables, triangles: readDrawableTriangleCount(drawables) };
				}
			};
		});
		const regular: Job[] = sheet
			.readDetails(
				defaults.detailedHouseCap - connected.length,
				new Map(connected.map(({ id }) => [id, true]))
			)
			.map(({ id, build }) => ({ id, run: build }));
		return {
			blocks,
			gardenJobs,
			houses: sheet.houses.length,
			unbuildable: sheet.unbuildable.length,
			connected,
			regular,
			links: projectBuildingLinks(selection.spans, terrain),
			paths: projectMovement(snapshot.movement, movementDrawing, terrain).drawables,
			transit: projectTransitLine(snapshot.rail, terrain).drawables,
			structure: readStructure(),
			rail: snapshot.rail
		};
	}

	function settle(detail: ReturnType<typeof prepareDetails>) {
		const read = ({ id }: { id: string }) => required(completed.get(id), 'completed town drawing');
		const { blocks, gardenJobs } = detail;
		const green = [...reserved, ...gardenJobs.map(read)];
		const details = new Map<string, Drawing>();
		const base = parts(blocks, details, green, detail.paths, detail.transit);
		const count = (parts: TownParts) =>
			readDrawableTriangleCount(parts.flatMap(([, drawables]) => drawables));
		const trianglesByHouse = new Map(
			blocks.map(({ id, drawing }) => [id, readDrawableTriangleCount(drawing.drawables)])
		);
		const extra = (job: Job) =>
			readDrawableTriangleCount(read(job).drawables) - (trianglesByHouse.get(job.id) ?? 0);
		let available = urbanFrameTriangleBudget - count(base);
		const structureContext = readDrawableTriangleCount(styleParts(base, 'structure'));
		const structureCost = readDrawableTriangleCount(detail.structure);
		const structureFits = structureContext + structureCost <= urbanFrameTriangleBudget;
		const structure = structureFits
			? detail.structure
			: detail.structure.map((member) => ({ ...member, fillVisible: false }));
		let structureAvailable =
			urbanFrameTriangleBudget - structureContext - (structureFits ? structureCost : 0);
		const shellCost = detail.connected.reduce((sum, job) => sum + extra(job), 0);
		const linkCost = shellCost + readDrawableTriangleCount(detail.links);
		const links = linkCost <= available && shellCost <= structureAvailable ? detail.links : [];
		if (links.length) {
			for (const job of detail.connected) details.set(job.id, read(job));
			available -= linkCost;
			structureAvailable -= shellCost;
		}
		for (const job of detail.regular) {
			const cost = extra(job);
			if (cost > available || cost > structureAvailable) continue;
			details.set(job.id, read(job));
			available -= cost;
			structureAvailable -= cost;
		}
		const settled = parts(blocks, details, green, [...detail.paths, ...links], detail.transit);
		return {
			figures: {
				houses: detail.houses,
				unbuildable: detail.unbuildable,
				railKm: (detail.rail?.lengthM ?? 0) / 1000,
				stations: detail.rail?.stations.length ?? 0,
				detailedHouses: details.size,
				frameTriangles: urbanFrameTriangleBudget - Math.min(available, structureAvailable),
				triangles: [...details.values()].reduce((sum, { triangles }) => sum + triangles, 0),
				claddingTriangles: detail.regular.reduce(
					(sum, { id }) => sum + (details.get(id)?.triangles ?? 0),
					0
				),
				parks: {
					parks: reserved.filter(({ kind }) => kind === 'parks').length,
					shore: reserved.filter(({ kind }) => kind === 'shore').length,
					gardens: gardenJobs.length,
					greenBlocks: parkPlan.greenBlocks,
					drawables: green.reduce((sum, { drawables }) => sum + drawables.length, 0),
					triangles: green.reduce((sum, { triangles }) => sum + triangles, 0)
				}
			},
			draw(focus: TownFocus): readonly Drawable[] {
				const all: TownParts =
					focus === 'structure' ? [...settled, ['structure', structure]] : settled;
				return styleParts(focus === 'houses' ? withFunctions(all, blocks) : all, focus);
			}
		};
	}

	return {
		subjects,
		figures: { ...figures, triangles: 0, claddingTriangles: 0 },
		draw: (focus: TownFocus): readonly Drawable[] =>
			styleParts(focus === 'houses' ? withFunctions(silhouette, initialBlocks) : silhouette, focus),
		/** Creates work for one rendered request. Interrupted requests can reuse finished products
		 * for this review seed. Publish all finished geometry together so stage batches stay stable
		 * during the upgrade and subsequent non-structure focus changes are geometry-free. */
		createDetailPass(now: () => number) {
			cancelPass?.();
			const queue = createBuildQueue<Drawing>(now);
			let rendered = false;
			let open = true;
			let jobs: readonly Job[] | undefined;
			function cancel() {
				open = false;
				for (const { id } of jobs ?? []) queue.cancel(id);
			}
			cancelPass = cancel;
			return {
				confirmSilhouette() {
					rendered = true;
				},
				advance() {
					if (!rendered || !open) return;
					if (!detailJobs) {
						const block = pending[stockBlock];
						if (block) {
							stock.readBlock(block);
							stockBlock++;
							return;
						}
						detailJobs = prepareDetails();
						return;
					}
					if (!jobs) {
						jobs = [...detailJobs.regular, ...detailJobs.connected, ...detailJobs.gardenJobs];
						for (const job of jobs)
							if (!completed.has(job.id)) queue.submit({ ...job, key: job.id });
					}
					for (const id of queue.advance())
						completed.set(id, required(queue.read(id), 'built town drawing'));
					if (queue.readWaiting()) return;
					cancel();
					return settle(detailJobs);
				},
				cancel
			};
		}
	};
}

/** Hidden parts stay built and invisible. Context houses take their display level's mass look:
 * a silhouette is a plain neutral box (COLOR-6), opaque so the stage keeps it in its batches. */
function style(part: Drawable, level: DisplayLevel): Drawable {
	if (level === 'hidden') return { ...part, visible: false };
	if (level === 'full') return { ...part, visible: true };
	const { surfaces, fillAlpha } = houseLevels[level];
	return {
		...part,
		...surfaces.mass,
		fillAlpha,
		visible: true,
		hatch: undefined,
		grain: undefined,
		occlude: undefined,
		preserveColor: undefined,
		opacity: undefined
	};
}
