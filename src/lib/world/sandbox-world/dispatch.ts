import { cityPlanVariants, type CityPlanVariant } from '../city-site';
import { readSandboxSave, SandboxDataError } from '../../domain/sandbox-document';

/** Address generator revisions supported by the sandbox save dispatcher. */
export type CityPlanRevision = 'city-plan/1' | 'city-plan/2' | 'city-plan/3';

/** Selects the address generator from the historical world ID tuple. */
export function readSandboxPlanSave(json: string) {
	const { world, version } = readSandboxSave(json);
	let tuple: unknown;
	try {
		tuple = JSON.parse(world.id);
	} catch (cause) {
		throw new SandboxDataError('Invalid city world ID', { cause });
	}
	if (!Array.isArray(tuple)) throw new SandboxDataError('Invalid city world ID');
	const [revision, seed, variant, cellSize, origin, bearing, terrain] = tuple;
	if (revision !== 'city-plan/1' && revision !== 'city-plan/2' && revision !== 'city-plan/3')
		throw new SandboxDataError('Unsupported city plan revision');
	if (
		!Number.isSafeInteger(seed) ||
		seed < 0 ||
		typeof cellSize !== 'number' ||
		!Number.isFinite(cellSize) ||
		cellSize <= 0 ||
		!Array.isArray(origin) ||
		origin.length !== 2 ||
		!origin.every(Number.isFinite) ||
		!Number.isFinite(bearing) ||
		!Array.isArray(terrain) ||
		terrain.length !== 2 ||
		(terrain[0] !== 'valley' && terrain[0] !== 'custom') ||
		(world.seed !== undefined && seed !== world.seed) ||
		!cityPlanVariants.some((candidate) => candidate === variant) ||
		(revision === 'city-plan/1' && variant === 'voronoi') ||
		(revision === 'city-plan/2' && variant !== 'voronoi') ||
		(revision === 'city-plan/3' && world.planScope === undefined)
	)
		throw new SandboxDataError('Ambiguous city plan metadata');
	return {
		revision: revision as CityPlanRevision,
		variant: variant as CityPlanVariant,
		seed: seed as number,
		world,
		version
	};
}

type SaveWorld = ReturnType<typeof readSandboxPlanSave>['world'];

/** Constructs and replays the selected generator in isolation. Publish the result after it returns. */
export function readDispatchedSandbox<Document>(
	json: string,
	construct: (save: ReturnType<typeof readSandboxPlanSave>) => {
		world: SaveWorld;
		restore: (json: string) => Document;
	}
) {
	const save = readSandboxPlanSave(json);
	const snapshot = construct(save);
	// The frozen pre-sculpture /3 save uses the same addressed geometry. Its fingerprint
	// predates the current topology hash, as verified by the historical geometry fixture.
	const historicalTopology =
		save.version === 'sandbox/3' &&
		save.revision === 'city-plan/1' &&
		save.world.topologyRevision === '2992ab70a4f9fad2' &&
		snapshot.world.topologyRevision === 'd3105d77feae7d2f';
	if (
		snapshot.world.id !== save.world.id ||
		(save.world.planScope !== undefined && snapshot.world.planScope !== save.world.planScope) ||
		(!historicalTopology && snapshot.world.topologyRevision !== save.world.topologyRevision) ||
		snapshot.world.terrainRevision !== save.world.terrainRevision
	)
		throw new SandboxDataError('This document belongs to a different world snapshot');
	return { snapshot, document: snapshot.restore(json) };
}
