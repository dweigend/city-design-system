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
	const [revision, seed, variant, cellSize, origin, bearing, terrain, selection] =
		tuple as unknown[];
	if (revision !== 'city-plan/1' && revision !== 'city-plan/2' && revision !== 'city-plan/3')
		throw new SandboxDataError('Unsupported city plan revision');
	if (
		typeof seed !== 'number' ||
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
	let dimensioned:
		{ sizeM: number; height?: number; complexity?: number; programmed: boolean } | undefined;
	if (revision === 'city-plan/3') {
		const sizeM: unknown = Array.isArray(selection) ? (selection as unknown[])[1] : undefined;
		if (
			!Array.isArray(selection) ||
			selection.length !== 2 ||
			selection[0] !== 'dimensioned' ||
			typeof sizeM !== 'number' ||
			!Number.isFinite(sizeM) ||
			sizeM <= 0
		)
			throw new SandboxDataError('Invalid dimensioned city selection');
		let scope: unknown;
		try {
			scope = JSON.parse(world.planScope as string);
		} catch (cause) {
			throw new SandboxDataError('Invalid dimensioned plan scope', { cause });
		}
		if (
			!Array.isArray(scope) ||
			scope[0] !== revision ||
			scope[2] !== seed ||
			(scope[7] !== null && !Array.isArray(scope[7]))
		)
			throw new SandboxDataError('Invalid dimensioned plan scope');
		const profile: { height?: number; complexity?: number } = {};
		const entries = (scope as unknown[])[7] as unknown[] | null;
		for (const item of entries ?? []) {
			if (!Array.isArray(item)) throw new SandboxDataError('Invalid dimensioned plan profile');
			const [key, value] = item as unknown[];
			if (
				(key !== 'height' && key !== 'complexity') ||
				typeof value !== 'number' ||
				!Number.isFinite(value) ||
				Object.hasOwn(profile, key)
			)
				throw new SandboxDataError('Invalid dimensioned plan profile');
			profile[key] = value;
		}
		dimensioned = { sizeM, ...profile, programmed: tuple.length > 8 };
	}
	return {
		revision,
		variant: variant as CityPlanVariant,
		seed,
		world,
		version,
		dimensioned
	};
}

type SaveWorld = ReturnType<typeof readSandboxPlanSave>['world'];
type RestorableWorld = { world: SaveWorld; restore: (json: string) => unknown };

/** Constructs and replays the selected generator in isolation. Publish the result after it returns. */
export function readDispatchedSandbox<Snapshot extends RestorableWorld>(
	json: string,
	construct: (save: ReturnType<typeof readSandboxPlanSave>) => Snapshot
): { snapshot: Snapshot; document: ReturnType<Snapshot['restore']> } {
	const save = readSandboxPlanSave(json);
	const snapshot = construct(save);
	// The frozen pre-sculpture /3 save uses the same addressed geometry. Its fingerprint
	// predates the current topology hash, as verified by the historical geometry fixture.
	const historicalTopology =
		save.version === 'sandbox/3' &&
		save.revision === 'city-plan/1' &&
		save.world.topologyRevision === '2992ab70a4f9fad2' &&
		snapshot.world.topologyRevision === 'baa92bce668dc708';
	if (
		snapshot.world.id !== save.world.id ||
		(save.world.planScope !== undefined && snapshot.world.planScope !== save.world.planScope) ||
		(!historicalTopology && snapshot.world.topologyRevision !== save.world.topologyRevision) ||
		snapshot.world.terrainRevision !== save.world.terrainRevision
	)
		throw new SandboxDataError('This document belongs to a different world snapshot');
	return { snapshot, document: snapshot.restore(json) as ReturnType<Snapshot['restore']> };
}
